import { cosineSimilarity, embed, embedMany } from 'ai';
import type { RagDocument, RagVectorScorer } from '@/lib/rag-engine';
import {
  createAiProviderFromConfig,
  type ResolvedAiConfig,
} from './ai-provider';

declare global {
  // eslint-disable-next-line no-var
  var __medikagamiDocVectorCache: Map<string, number[]> | undefined;
}

function getDocVectorCache(): Map<string, number[]> {
  if (!globalThis.__medikagamiDocVectorCache) {
    globalThis.__medikagamiDocVectorCache = new Map<string, number[]>();
  }
  return globalThis.__medikagamiDocVectorCache;
}

/**
 * 构建基于 OpenAI 兼容 Embedding API 的语义向量打分器（带轻量文档向量缓存）
 * 若未配置 AI_EMBEDDING_MODEL 则返回 null，引擎零开销走精确+BM25 混合通道。
 */
export function createSemanticVectorScorer(
  config: ResolvedAiConfig
): RagVectorScorer | null {
  if (!config.configured || !config.embeddingModel) {
    return null;
  }

  const { embeddingModel } = createAiProviderFromConfig(config);
  if (!embeddingModel) return null;

  return async (query: string, candidates: RagDocument[]) => {
    const scores = new Map<string, number>();
    if (candidates.length === 0) return scores;

    const cache = getDocVectorCache();
    const cachePrefix = `${config.embeddingModel}::`;

    const queryResult = await embed({
      model: embeddingModel,
      value: query.slice(0, 256),
      abortSignal: AbortSignal.timeout(1500),
    });

    const missingDocs = candidates.filter(
      (doc) => !cache.has(`${cachePrefix}${doc.id}`)
    );

    if (missingDocs.length > 0) {
      const toEmbed = missingDocs.slice(0, 24);
      const batchResult = await embedMany({
        model: embeddingModel,
        values: toEmbed.map((d) => `${d.title} ${d.excerpt}`.slice(0, 280)),
        abortSignal: AbortSignal.timeout(1600),
      });
      toEmbed.forEach((doc, idx) => {
        const vec = batchResult.embeddings[idx];
        if (vec) {
          cache.set(`${cachePrefix}${doc.id}`, vec);
        }
      });
    }

    for (const doc of candidates) {
      const docVec = cache.get(`${cachePrefix}${doc.id}`);
      if (!docVec) continue;
      const sim = cosineSimilarity(queryResult.embedding, docVec);
      if (Number.isFinite(sim)) {
        scores.set(doc.id, sim);
      }
    }

    return scores;
  };
}
