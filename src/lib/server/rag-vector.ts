import { cosineSimilarity, embed, embedMany } from 'ai';
import type { RagDocument, RagVectorScorer } from '@/lib/rag-engine';
import {
  createAiProviderFromConfig,
  type ResolvedAiConfig,
} from './ai-provider';

const MAX_VECTOR_CACHE_ENTRIES = 1024;
const EMBED_BATCH_SIZE = 32;
const MAX_EMBED_DOCS_PER_CALL = 96;

declare global {
  var __medikagamiDocVectorCache: Map<string, number[]> | undefined;
}

function getDocVectorCache(): Map<string, number[]> {
  if (!globalThis.__medikagamiDocVectorCache) {
    globalThis.__medikagamiDocVectorCache = new Map<string, number[]>();
  }
  return globalThis.__medikagamiDocVectorCache;
}

function getCachedDocVector(
  cache: Map<string, number[]>,
  key: string
): number[] | undefined {
  const vec = cache.get(key);
  if (!vec) return undefined;
  // 命中时刷新 LRU 顺序
  cache.delete(key);
  cache.set(key, vec);
  return vec;
}

function setCachedDocVector(
  cache: Map<string, number[]>,
  key: string,
  vec: number[]
): void {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, vec);
  while (cache.size > MAX_VECTOR_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export function buildDocVectorCacheKey(
  config: Pick<ResolvedAiConfig, 'baseUrl' | 'embeddingModel'>,
  docId: string
): string {
  const normalizedBaseUrl = config.baseUrl.trim().replace(/\/+$/, '');
  return `${normalizedBaseUrl}::${config.embeddingModel}::${docId}`;
}

/**
 * 构建基于 OpenAI 兼容 Embedding API 的语义向量打分器（带按 endpoint+model 隔离的有限容量 LRU 缓存）
 * 若未配置 AI_EMBEDDING_MODEL 则返回 null，引擎零开销走精确+BM25 混合通道。
 */
export function createSemanticVectorScorer(
  config: ResolvedAiConfig,
  abortSignal?: AbortSignal
): RagVectorScorer | null {
  if (!config.configured || !config.embeddingModel) {
    return null;
  }

  const { embeddingModel } = createAiProviderFromConfig(config);
  if (!embeddingModel) return null;

  const combineSignal = (timeoutMs: number): AbortSignal =>
    abortSignal
      ? AbortSignal.any([abortSignal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs);

  return async (query: string, candidates: RagDocument[]) => {
    const scores = new Map<string, number>();
    if (candidates.length === 0 || abortSignal?.aborted) return scores;

    const cache = getDocVectorCache();

    const queryResult = await embed({
      model: embeddingModel,
      value: query.slice(0, 256),
      abortSignal: combineSignal(1500),
    });

    if (abortSignal?.aborted) return scores;

    const missingDocs = candidates.filter(
      (doc) => !cache.has(buildDocVectorCacheKey(config, doc.id))
    );

    if (missingDocs.length > 0) {
      const toEmbed = missingDocs.slice(0, MAX_EMBED_DOCS_PER_CALL);
      for (let offset = 0; offset < toEmbed.length; offset += EMBED_BATCH_SIZE) {
        if (abortSignal?.aborted) break;
        const chunk = toEmbed.slice(offset, offset + EMBED_BATCH_SIZE);
        try {
          const batchResult = await embedMany({
            model: embeddingModel,
            values: chunk.map((d) => `${d.title} ${d.excerpt}`.slice(0, 280)),
            abortSignal: combineSignal(1600),
          });
          chunk.forEach((doc, idx) => {
            const vec = batchResult.embeddings[idx];
            if (vec) {
              setCachedDocVector(cache, buildDocVectorCacheKey(config, doc.id), vec);
            }
          });
        } catch (err) {
          if (abortSignal?.aborted) break;
          // 若尚无任何可用缓存向量且首个批次失败则向上抛出；否则保留已缓存向量继续打分
          if (offset === 0 && missingDocs.length === candidates.length) {
            throw err;
          }
          break;
        }
      }
    }

    for (const doc of candidates) {
      const docVec = getCachedDocVector(cache, buildDocVectorCacheKey(config, doc.id));
      if (!docVec) continue;
      const sim = cosineSimilarity(queryResult.embedding, docVec);
      if (Number.isFinite(sim)) {
        scores.set(doc.id, sim);
      }
    }

    return scores;
  };
}
