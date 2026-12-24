import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { canAutoDownloadVectorModel } from '@/lib/browser/local-vector-rag';
import { getHybridRagEngine } from '@/lib/rag-engine';
import {
  computeRagCorpusDigest,
  createVectorScorerFromHints,
  extractTopVectorHints,
  LOCAL_VECTOR_BIN_PATH,
  LOCAL_VECTOR_META_PATH,
  LOCAL_VECTOR_MIN_THRESHOLD,
  LOCAL_VECTOR_MODEL_DIMS,
  LOCAL_VECTOR_MODEL_PATH,
  LOCAL_VECTOR_ORT_MJS_PATH,
  LOCAL_VECTOR_ORT_WASM_PATH,
  scoreQueryAgainstMatrix,
  type RagVectorMatrixMeta,
} from '@/lib/rag-vector-shared';
import nextConfig from '../../next.config';

const PUBLIC_ROOT = path.resolve(process.cwd(), 'public');

function toDiskPath(publicUrl: string): string {
  return path.join(PUBLIC_ROOT, publicUrl.replace(/^\/+/, ''));
}

describe('端侧小向量模型（bge-small-zh-v1.5 q8）离线资产与融合校验', () => {
  it('自托管模型权重、ORT WASM 运行时与预生成向量矩阵均就绪', () => {
    const modelFile = toDiskPath(`${LOCAL_VECTOR_MODEL_PATH}onnx/model_quantized.onnx`);
    const ortMjs = toDiskPath(LOCAL_VECTOR_ORT_MJS_PATH);
    const ortWasm = toDiskPath(LOCAL_VECTOR_ORT_WASM_PATH);
    const metaFile = toDiskPath(LOCAL_VECTOR_META_PATH);
    const binFile = toDiskPath(LOCAL_VECTOR_BIN_PATH);

    expect(fs.existsSync(modelFile)).toBe(true);
    expect(fs.statSync(modelFile).size).toBeGreaterThan(20 * 1024 * 1024);
    expect(fs.existsSync(ortMjs)).toBe(true);
    expect(fs.existsSync(ortWasm)).toBe(true);
    expect(fs.statSync(ortWasm).size).toBeGreaterThan(10 * 1024 * 1024);
    expect(fs.existsSync(metaFile)).toBe(true);
    expect(fs.existsSync(binFile)).toBe(true);
  });

  it('预生成向量矩阵与当前 334 条权威知识库指纹完全一致', () => {
    const rag = getHybridRagEngine();
    const docs = rag.getDocuments();
    const meta = JSON.parse(
      fs.readFileSync(toDiskPath(LOCAL_VECTOR_META_PATH), 'utf8')
    ) as RagVectorMatrixMeta;
    const raw = fs.readFileSync(toDiskPath(LOCAL_VECTOR_BIN_PATH));
    const matrix = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);

    expect(meta.docCount).toBe(docs.length);
    expect(meta.dims).toBe(LOCAL_VECTOR_MODEL_DIMS);
    expect(meta.docIds).toHaveLength(docs.length);
    expect(matrix.length).toBe(docs.length * LOCAL_VECTOR_MODEL_DIMS);
    expect(meta.corpusDigest).toBe(computeRagCorpusDigest(docs));
  });

  it('scoreQueryAgainstMatrix + extractTopVectorHints + createVectorScorerFromHints 完整闭环且拦截伪造 ID', async () => {
    const rag = getHybridRagEngine();
    const docs = rag.getDocuments();
    const meta = JSON.parse(
      fs.readFileSync(toDiskPath(LOCAL_VECTOR_META_PATH), 'utf8')
    ) as RagVectorMatrixMeta;
    const raw = fs.readFileSync(toDiskPath(LOCAL_VECTOR_BIN_PATH));
    const matrix = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);

    // 取某条文档自身向量作查询，应以接近 1.0 的余弦相似度命中自身
    const targetIdx = docs.findIndex((d) => d.code.includes('FDI-001'));
    expect(targetIdx).toBeGreaterThanOrEqual(0);
    const targetDoc = docs[targetIdx];
    const selfVec = matrix.slice(
      targetIdx * meta.dims,
      (targetIdx + 1) * meta.dims
    );

    const scores = scoreQueryAgainstMatrix(selfVec, matrix, meta);
    expect(scores.get(targetDoc.id)).toBeGreaterThan(0.99);

    const hints = extractTopVectorHints(scores, {
      topK: 5,
      minThreshold: LOCAL_VECTOR_MIN_THRESHOLD,
    });
    expect(hints[0]?.id).toBe(targetDoc.id);

    // 注入伪造 ID 与异常分值，服务端必须忽略伪造 ID 仅对真实语料打分
    const scorer = createVectorScorerFromHints([
      ...hints,
      { id: 'fake-injected-doc', score: 0.9999 },
      { id: targetDoc.id, score: 5.0 },
    ]);
    expect(scorer).not.toBeNull();

    const hybridRes = await rag.searchHybridAsync('水果饮品与降压药', {
      topK: 3,
      vectorScorer: scorer,
      vectorSource: 'browser-onnx',
      minVectorThreshold: LOCAL_VECTOR_MIN_THRESHOLD,
      candidatePool: 'all',
      timeoutMs: 200,
    });

    expect(hybridRes.vectorUsed).toBe(true);
    expect(hybridRes.vectorSource).toBe('browser-onnx');
    expect(hybridRes.hits.some((h) => h.doc.id === targetDoc.id)).toBe(true);
    expect(hybridRes.hits.some((h) => h.doc.id === 'fake-injected-doc')).toBe(false);
    expect(hybridRes.hits.find((h) => h.doc.id === targetDoc.id)?.vectorScore).toBe(1);
  });

  it('next.config.ts 为 /models 和 /rag 配置 1 年 immutable 强缓存响应头', async () => {
    const headers = await nextConfig.headers?.();
    expect(headers).toBeDefined();
    const modelsRule = headers?.find((h) => h.source === '/models/:path*');
    const ragRule = headers?.find((h) => h.source === '/rag/:path*');

    expect(modelsRule?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('immutable'))).toBe(true);
    expect(ragRule?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('immutable'))).toBe(true);
  });

  it('按需懒加载守卫：省流模式、2G 网络或手动清除缓存后跳过自动下载', () => {
    expect(canAutoDownloadVectorModel({})).toBe(true);
    expect(canAutoDownloadVectorModel({ effectiveType: '4g', saveData: false })).toBe(true);
    expect(canAutoDownloadVectorModel({ saveData: true })).toBe(false);
    expect(canAutoDownloadVectorModel({ effectiveType: '2g' })).toBe(false);
    expect(canAutoDownloadVectorModel({ effectiveType: 'slow-2g' })).toBe(false);
    expect(canAutoDownloadVectorModel({ skipSessionFlag: true })).toBe(false);
  });
});
