import fs from 'node:fs';
import path from 'node:path';
import type { RagDocument, RagVectorScorer } from '@/lib/rag-engine';
import {
  computeRagCorpusDigest,
  LOCAL_VECTOR_BIN_PATH,
  LOCAL_VECTOR_META_PATH,
  LOCAL_VECTOR_MODEL_DTYPE,
  LOCAL_VECTOR_MODEL_ID,
  LOCAL_VECTOR_MODEL_POOLING,
  LOCAL_VECTOR_QUERY_PREFIX,
  scoreQueryAgainstMatrix,
  type RagVectorMatrixMeta,
} from '@/lib/rag-vector-shared';

const MAX_QUERY_EMBEDDING_CACHE = 256;

type NodeFeatureExtractor = (
  input: string,
  options: { pooling: 'cls' | 'mean'; normalize: boolean }
) => Promise<{ data: Float32Array }>;

interface LocalMatrixBundle {
  meta: RagVectorMatrixMeta;
  matrix: Float32Array;
}

declare global {
  var __medikagamiNodeVectorExtractor: Promise<NodeFeatureExtractor> | undefined;
  var __medikagamiNodeVectorMatrix: LocalMatrixBundle | undefined;
  var __medikagamiNodeQueryVecCache: Map<string, Float32Array> | undefined;
}

function getQueryVecCache(): Map<string, Float32Array> {
  if (!globalThis.__medikagamiNodeQueryVecCache) {
    globalThis.__medikagamiNodeQueryVecCache = new Map<string, Float32Array>();
  }
  return globalThis.__medikagamiNodeQueryVecCache;
}

function getCachedQueryVec(key: string): Float32Array | undefined {
  const cache = getQueryVecCache();
  const vec = cache.get(key);
  if (!vec) return undefined;
  cache.delete(key);
  cache.set(key, vec);
  return vec;
}

function setCachedQueryVec(key: string, vec: Float32Array): void {
  const cache = getQueryVecCache();
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, vec);
  while (cache.size > MAX_QUERY_EMBEDDING_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function isLocalNodeVectorEnabled(): boolean {
  const raw = (process.env.LOCAL_RAG_VECTOR_ENABLED || '').trim().toLowerCase();
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') {
    return false;
  }
  return true;
}

function getPublicDiskPath(publicUrl: string): string {
  return path.join(process.cwd(), 'public', publicUrl.replace(/^\/+/, ''));
}

function getLocalMatrixBundle(): LocalMatrixBundle | null {
  if (globalThis.__medikagamiNodeVectorMatrix) {
    return globalThis.__medikagamiNodeVectorMatrix;
  }

  const metaPath = getPublicDiskPath(LOCAL_VECTOR_META_PATH);
  const binPath = getPublicDiskPath(LOCAL_VECTOR_BIN_PATH);
  if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) {
    return null;
  }

  const meta = JSON.parse(
    fs.readFileSync(metaPath, 'utf8')
  ) as RagVectorMatrixMeta;
  const raw = fs.readFileSync(binPath);
  const copied = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const matrix = new Float32Array(copied);
  if (matrix.length !== meta.docCount * meta.dims) {
    return null;
  }

  const bundle: LocalMatrixBundle = { meta, matrix };
  globalThis.__medikagamiNodeVectorMatrix = bundle;
  return bundle;
}

function getLocalModelDir(): string {
  return path.join(process.cwd(), 'public', 'models');
}

export function hasLocalNodeVectorAssets(): boolean {
  const modelFile = path.join(
    getLocalModelDir(),
    LOCAL_VECTOR_MODEL_ID,
    'onnx',
    'model_quantized.onnx'
  );
  return (
    fs.existsSync(modelFile) &&
    fs.existsSync(getPublicDiskPath(LOCAL_VECTOR_META_PATH)) &&
    fs.existsSync(getPublicDiskPath(LOCAL_VECTOR_BIN_PATH))
  );
}

async function getNodeExtractor(): Promise<NodeFeatureExtractor> {
  if (!globalThis.__medikagamiNodeVectorExtractor) {
    globalThis.__medikagamiNodeVectorExtractor = (async () => {
      const modelsRoot = getLocalModelDir();
      const { env, pipeline } = await import('@huggingface/transformers');
      env.allowLocalModels = true;
      env.allowRemoteModels = false;
      env.localModelPath = modelsRoot.endsWith(path.sep)
        ? modelsRoot
        : `${modelsRoot}${path.sep}`;

      const pipe = await pipeline('feature-extraction', LOCAL_VECTOR_MODEL_ID, {
        dtype: LOCAL_VECTOR_MODEL_DTYPE,
      });
      return pipe as unknown as NodeFeatureExtractor;
    })();
  }

  try {
    return await globalThis.__medikagamiNodeVectorExtractor;
  } catch (err) {
    globalThis.__medikagamiNodeVectorExtractor = undefined;
    throw err;
  }
}

/**
 * 构建服务端本地 Node.js ONNX 语义向量打分器（bge-small-zh-v1.5 q8）
 * - 客户端 0 MB 下载、0 外部 API 依赖、0 额外费用
 * - 334 条文档向量常驻内存（~668 KB），运行时仅对单条 query 编码（含 256 条 LRU 缓存）
 */
export function createLocalNodeVectorScorer(): RagVectorScorer | null {
  if (!isLocalNodeVectorEnabled() || !hasLocalNodeVectorAssets()) {
    return null;
  }

  return async (query: string, candidates: RagDocument[]) => {
    const cleaned = query.trim().slice(0, 256);
    if (!cleaned || candidates.length === 0) return new Map<string, number>();

    const bundle = getLocalMatrixBundle();
    if (!bundle) return new Map<string, number>();

    // 若知识库已全量传入且指纹一致，仅针对 candidates 中存在且匹配阈值的文档计分
    const allowedIds = new Set(candidates.map((d) => d.id));
    let qVec = getCachedQueryVec(cleaned);
    if (!qVec) {
      const extractor = await getNodeExtractor();
      const out = await extractor(`${LOCAL_VECTOR_QUERY_PREFIX}${cleaned}`, {
        pooling: LOCAL_VECTOR_MODEL_POOLING,
        normalize: true,
      });
      qVec = new Float32Array(out.data);
      setCachedQueryVec(cleaned, qVec);
    }

    return scoreQueryAgainstMatrix(
      qVec,
      bundle.matrix,
      bundle.meta,
      allowedIds
    );
  };
}

/**
 * 供启动自检或测试验证预生成矩阵与当前语料指纹是否一致
 */
export function verifyLocalNodeVectorDigest(docs: readonly RagDocument[]): boolean {
  const bundle = getLocalMatrixBundle();
  if (!bundle) return false;
  return (
    bundle.meta.docCount === docs.length &&
    bundle.meta.corpusDigest === computeRagCorpusDigest(docs)
  );
}
