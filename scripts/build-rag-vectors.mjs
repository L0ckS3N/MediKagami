#!/usr/bin/env node
/**
 * 离线预生成 334 条权威食药知识库的语义向量矩阵（Float32 .bin + .meta.json）
 * 并执行正样本/噪声查询余弦相似度分布评测，辅助校准 minVectorThreshold。
 *
 * 用法：
 *   node scripts/build-rag-vectors.mjs
 */

import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SRC_ROOT = path.join(PROJECT_ROOT, 'src');

function resolveTsPath(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mts`,
    path.join(basePath, 'index.ts'),
    path.join(basePath, 'index.tsx'),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return pathToFileURL(cand).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(SRC_ROOT, specifier.slice(2));
      const resolvedUrl = resolveTsPath(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = path.resolve(parentDir, specifier);
      if (!path.extname(target)) {
        const resolvedUrl = resolveTsPath(target);
        if (resolvedUrl) {
          return { url: resolvedUrl, shortCircuit: true };
        }
      }
    }

    return nextResolve(specifier, context);
  },
});

const CALIBRATION_POSITIVE_QUERIES = [
  '西柚汁能不能和降压药一起吃',
  '感冒药吃两种会伤肝吗',
  '头孢配藿香正气水会怎样',
  '面包糕点里禁用的防腐剂是什么',
  '儿童吃明矾油条有什么风险',
  '吃华法林能吃菠菜和纳豆吗',
  '低钠盐对肾功能不好的人危险吗',
  '喝了左氧氟沙星还能喝牛奶吗',
  '甲减吃优甲乐能喝咖啡吗',
  '花生过敏宝宝误食含花生点心',
];

const CALIBRATION_NOISE_QUERIES = [
  '火星超光速曲率引擎量子材料xyz999',
  '帮我画一只鹈鹕骑自行车',
  '明天北京天气怎么样适合出游吗',
  'Python 快速排序算法怎么写',
  '今天A股创业板涨停股票有哪些',
  '游戏显卡 RTX 5090 首发价格多少',
];

async function main() {
  const { getHybridRagEngine } = await import('@/lib/rag-engine');
  const {
    LOCAL_VECTOR_MODEL_ID,
    LOCAL_VECTOR_MODEL_HF_REPO,
    LOCAL_VECTOR_MODEL_DTYPE,
    LOCAL_VECTOR_MODEL_DIMS,
    LOCAL_VECTOR_MODEL_POOLING,
    LOCAL_VECTOR_QUERY_PREFIX,
    computeRagCorpusDigest,
    formatRagDocForEmbedding,
    scoreQueryAgainstMatrix,
  } = await import('@/lib/rag-vector-shared');
  const { env, pipeline } = await import('@huggingface/transformers');

  const modelsRoot = path.join(PROJECT_ROOT, 'public', 'models');
  const modelDir = path.join(modelsRoot, LOCAL_VECTOR_MODEL_ID);
  if (!fs.existsSync(path.join(modelDir, 'onnx', 'model_quantized.onnx'))) {
    throw new Error(
      `未找到本地模型权重：${path.join(modelDir, 'onnx', 'model_quantized.onnx')}，请先运行 node scripts/download-vector-model.mjs`
    );
  }

  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = modelsRoot.endsWith(path.sep) ? modelsRoot : `${modelsRoot}${path.sep}`;

  console.log(`\n正在加载本地向量模型 ${LOCAL_VECTOR_MODEL_ID} (${LOCAL_VECTOR_MODEL_DTYPE})...`);
  const tLoad = performance.now();
  const extractor = await pipeline('feature-extraction', LOCAL_VECTOR_MODEL_ID, {
    dtype: LOCAL_VECTOR_MODEL_DTYPE,
  });
  console.log(`模型加载完成，耗时 ${(performance.now() - tLoad).toFixed(0)} ms`);

  const rag = getHybridRagEngine();
  const docs = rag.getDocuments();
  const docCount = docs.length;
  const dims = LOCAL_VECTOR_MODEL_DIMS;
  const matrix = new Float32Array(docCount * dims);
  const docIds = docs.map((d) => d.id);

  console.log(`\n开始离线编码 ${docCount} 条权威知识库文档...`);
  const tEnc = performance.now();
  const batchSize = 16;

  for (let offset = 0; offset < docCount; offset += batchSize) {
    const chunk = docs.slice(offset, offset + batchSize);
    const inputs = chunk.map((d) => formatRagDocForEmbedding(d));
    const output = await extractor(inputs, {
      pooling: LOCAL_VECTOR_MODEL_POOLING,
      normalize: true,
    });
    const data = output.data;
    if (output.dims[output.dims.length - 1] !== dims) {
      throw new Error(
        `向量维度不匹配：预期 ${dims}，实际 ${output.dims.join('x')}`
      );
    }
    matrix.set(data, offset * dims);
    if ((offset + chunk.length) % 64 === 0 || offset + chunk.length === docCount) {
      console.log(`  进度：${offset + chunk.length} / ${docCount}`);
    }
  }

  console.log(`编码完成，总耗时 ${((performance.now() - tEnc) / 1000).toFixed(2)} s`);

  const outDir = path.join(PROJECT_ROOT, 'public', 'rag');
  fs.mkdirSync(outDir, { recursive: true });
  const binPath = path.join(outDir, `${LOCAL_VECTOR_MODEL_ID}.f32.bin`);
  const metaPath = path.join(outDir, `${LOCAL_VECTOR_MODEL_ID}.meta.json`);

  const rawBuf = Buffer.from(matrix.buffer, matrix.byteOffset, matrix.byteLength);
  fs.writeFileSync(binPath, rawBuf);

  const meta = {
    modelId: LOCAL_VECTOR_MODEL_ID,
    hfRepo: LOCAL_VECTOR_MODEL_HF_REPO,
    dtype: LOCAL_VECTOR_MODEL_DTYPE,
    dims,
    pooling: LOCAL_VECTOR_MODEL_POOLING,
    queryPrefix: LOCAL_VECTOR_QUERY_PREFIX,
    docCount,
    corpusDigest: computeRagCorpusDigest(docs),
    generatedAt: new Date().toISOString(),
    docIds,
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta), 'utf8');

  const manifestPath = path.join(SRC_ROOT, 'lib', 'rag-vector-manifest.ts');
  const manifestSource = [
    '/**',
    ' * 自动生成的离线向量矩阵版本清单（由 scripts/build-rag-vectors.mjs 同步写入）',
    ' * 浏览器端拉取 /rag/*.meta.json 与 *.f32.bin 时附加 ?v=<digest> 实现安全版本化强缓存与自动刷新。',
    ' */',
    `export const LOCAL_VECTOR_CORPUS_DIGEST = '${meta.corpusDigest}';`,
    `export const LOCAL_VECTOR_DOC_COUNT = ${docCount};`,
    '',
  ].join('\n');
  fs.writeFileSync(manifestPath, manifestSource, 'utf8');

  console.log(`\n✅ 已输出离线向量文件：`);
  console.log(`  - ${binPath} (${(rawBuf.length / 1024).toFixed(1)} KB)`);
  console.log(`  - ${metaPath} (${(fs.statSync(metaPath).size / 1024).toFixed(1)} KB)`);
  console.log(`  - ${manifestPath}`);
  console.log(`  - corpusDigest: ${meta.corpusDigest}`);

  // 阈值校准评测
  const docById = new Map(docs.map((d) => [d.id, d]));
  const embedQuery = async (q) => {
    const out = await extractor(`${LOCAL_VECTOR_QUERY_PREFIX}${q}`, {
      pooling: LOCAL_VECTOR_MODEL_POOLING,
      normalize: true,
    });
    return out.data;
  };

  console.log('\n【阈值校准：正样本语义/口语查询 Top-1】');
  let minPositive = 1;
  for (const q of CALIBRATION_POSITIVE_QUERIES) {
    const qVec = await embedQuery(q);
    const scores = scoreQueryAgainstMatrix(qVec, matrix, meta);
    const ranked = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);
    const [topId, topScore] = ranked[0];
    minPositive = Math.min(minPositive, topScore);
    const doc = docById.get(topId);
    console.log(
      `  ${topScore.toFixed(4)} | ${q} -> [${doc?.code}] ${doc?.title}`
    );
  }

  console.log('\n【阈值校准：低置信噪声/越界查询 Top-1】');
  let maxNoise = -1;
  for (const q of CALIBRATION_NOISE_QUERIES) {
    const qVec = await embedQuery(q);
    const scores = scoreQueryAgainstMatrix(qVec, matrix, meta);
    const ranked = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);
    const [topId, topScore] = ranked[0];
    maxNoise = Math.max(maxNoise, topScore);
    const doc = docById.get(topId);
    console.log(
      `  ${topScore.toFixed(4)} | ${q} -> [${doc?.code}] ${doc?.title}`
    );
  }

  const suggestedThreshold = (minPositive + maxNoise) / 2;
  console.log(
    `\n📊 分离区间：噪声最高=${maxNoise.toFixed(4)} | 正样本最低=${minPositive.toFixed(4)} | 建议阈值参考=${suggestedThreshold.toFixed(3)}\n`
  );
}

main().catch((err) => {
  console.error('\n❌ 离线向量构建失败：', err);
  process.exit(1);
});
