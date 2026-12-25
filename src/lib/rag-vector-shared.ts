import type { RagDocument, RagVectorScorer } from './rag-engine';
import {
  LOCAL_VECTOR_CORPUS_DIGEST,
  LOCAL_VECTOR_DOC_COUNT,
} from './rag-vector-manifest';

export { LOCAL_VECTOR_CORPUS_DIGEST, LOCAL_VECTOR_DOC_COUNT };

/**
 * 端侧 / 本地小向量模型共享配置（浏览器 WASM 与 Node 本地推理共用同一套离线预生成语料矩阵）
 */
export const LOCAL_VECTOR_MODEL_ID = 'bge-small-zh-v1.5';
export const LOCAL_VECTOR_MODEL_HF_REPO = 'Xenova/bge-small-zh-v1.5';
export const LOCAL_VECTOR_MODEL_DTYPE = 'q8' as const;
export const LOCAL_VECTOR_MODEL_DIMS = 512;
export const LOCAL_VECTOR_MODEL_POOLING = 'cls' as const;
export const LOCAL_VECTOR_MODEL_APPROX_MB = 24;
export const LOCAL_VECTOR_TOTAL_CACHE_APPROX_MB = 38;

// BGE v1.5 官方中文检索建议给 query 加前缀，document 不加前缀
export const LOCAL_VECTOR_QUERY_PREFIX =
  '为这个句子生成表示以用于检索相关文章：';

// 经 scripts/build-rag-vectors.mjs 实测校准：噪声最高 0.4753 / 正样本最低 0.6567 -> 锁定 0.58
export const LOCAL_VECTOR_MIN_THRESHOLD = 0.58;
export const LOCAL_VECTOR_MAX_HINTS = 16;

export const LOCAL_VECTOR_MODEL_PATH = `/models/${LOCAL_VECTOR_MODEL_ID}/`;
export const LOCAL_VECTOR_ORT_MJS_PATH = '/models/ort/ort-wasm-simd-threaded.mjs';
export const LOCAL_VECTOR_ORT_WASM_PATH = '/models/ort/ort-wasm-simd-threaded.wasm';
export const LOCAL_VECTOR_META_PATH = `/rag/${LOCAL_VECTOR_MODEL_ID}.meta.json`;
export const LOCAL_VECTOR_BIN_PATH = `/rag/${LOCAL_VECTOR_MODEL_ID}.f32.bin`;

export function buildVersionedRagAssetUrl(
  assetPath: string,
  corpusDigest: string = LOCAL_VECTOR_CORPUS_DIGEST
): string {
  const safeDigest = corpusDigest.trim();
  if (!safeDigest) return assetPath;
  const separator = assetPath.includes('?') ? '&' : '?';
  return `${assetPath}${separator}v=${encodeURIComponent(safeDigest)}`;
}

export interface RagVectorMatrixMeta {
  modelId: string;
  hfRepo: string;
  dtype: string;
  dims: number;
  pooling: 'cls' | 'mean';
  queryPrefix: string;
  docCount: number;
  corpusDigest: string;
  generatedAt: string;
  docIds: string[];
}

export interface ClientVectorHint {
  id: string;
  score: number;
}

/**
 * 计算知识库文档集合的稳定指纹（FNV-1a 32-bit），用于检测离线向量与当前语料是否一致
 */
export function computeRagCorpusDigest(docs: readonly RagDocument[]): string {
  let hash = 0x811c9dc5;
  for (const doc of docs) {
    const str = `${doc.id}|${doc.title}|${doc.excerpt}`;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * 将文档拼装为向量编码文本（与离线构建脚本保持 100% 一致）
 */
export function formatRagDocForEmbedding(doc: RagDocument): string {
  return `${doc.title} ${doc.excerpt}`.slice(0, 384);
}

/**
 * 对 L2 归一化后的 query 向量与离线预生成的 Float32 文档向量矩阵做全量余弦点积
 */
export function scoreQueryAgainstMatrix(
  queryEmbedding: ArrayLike<number>,
  matrix: Float32Array,
  meta: Pick<RagVectorMatrixMeta, 'dims' | 'docIds'>,
  allowedDocIds?: Set<string>
): Map<string, number> {
  const scores = new Map<string, number>();
  const { dims, docIds } = meta;
  if (queryEmbedding.length !== dims) return scores;
  if (matrix.length < docIds.length * dims) return scores;

  // 若输入未严格归一化，做一次安全归一化
  let qNormSq = 0;
  for (let j = 0; j < dims; j++) {
    const v = queryEmbedding[j];
    qNormSq += v * v;
  }
  const qInvNorm = qNormSq > 1e-12 ? 1 / Math.sqrt(qNormSq) : 0;
  if (qInvNorm === 0) return scores;

  for (let i = 0; i < docIds.length; i++) {
    const docId = docIds[i];
    if (allowedDocIds && !allowedDocIds.has(docId)) continue;
    const offset = i * dims;
    let dot = 0;
    for (let j = 0; j < dims; j++) {
      dot += queryEmbedding[j] * matrix[offset + j];
    }
    const sim = dot * qInvNorm;
    if (Number.isFinite(sim)) {
      scores.set(docId, sim);
    }
  }

  return scores;
}

/**
 * 从全量得分表中抽取高置信度 Top-K 提示列表，供浏览器传给服务端 RRF 融合
 */
export function extractTopVectorHints(
  scores: Map<string, number>,
  options?: { topK?: number; minThreshold?: number }
): ClientVectorHint[] {
  const topK = options?.topK ?? LOCAL_VECTOR_MAX_HINTS;
  const minThreshold = options?.minThreshold ?? LOCAL_VECTOR_MIN_THRESHOLD;

  return Array.from(scores.entries())
    .filter(([, score]) => Number.isFinite(score) && score >= minThreshold)
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK)
    .map(([id, score]) => ({
      id,
      score: Number(Math.max(-1, Math.min(1, score)).toFixed(4)),
    }));
}

/**
 * 在服务端根据客户端传入的已校验 hints 构建零延迟向量打分器
 * 安全边界：
 * 1) 先按 minThreshold 与服务端真实语料 docId 集合过滤，剔除不存在或低置信的伪造/无效提示；
 * 2) 若过滤后为空则返回 null，绝不阻断服务端 AI_EMBEDDING_MODEL 回退，也绝不误标 vectorUsed=true。
 */
export function createVectorScorerFromHints(
  hints?: readonly ClientVectorHint[] | null,
  options?: {
    validDocIds?: ReadonlySet<string>;
    minThreshold?: number;
  }
): RagVectorScorer | null {
  if (!hints || hints.length === 0) return null;

  const minThreshold = options?.minThreshold ?? LOCAL_VECTOR_MIN_THRESHOLD;
  const validDocIds = options?.validDocIds;
  const lookup = new Map<string, number>();

  for (const h of hints) {
    if (!h.id || !Number.isFinite(h.score)) continue;
    if (validDocIds && !validDocIds.has(h.id)) continue;
    const clamped = Math.max(-1, Math.min(1, h.score));
    if (clamped < minThreshold) continue;
    const prev = lookup.get(h.id);
    if (prev === undefined || clamped > prev) {
      lookup.set(h.id, clamped);
    }
  }
  if (lookup.size === 0) return null;

  return async (_query, candidates) => {
    const out = new Map<string, number>();
    for (const doc of candidates) {
      const score = lookup.get(doc.id);
      if (score !== undefined) {
        out.set(doc.id, score);
      }
    }
    return out;
  };
}
