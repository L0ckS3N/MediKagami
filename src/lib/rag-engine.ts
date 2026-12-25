import { isTermNegatedInText } from '@/data/kb-food-drug-and-profiles';
import {
  DRUG_CONFLICT_DB,
  FOOD_DRUG_INTERACTION_DB,
  GB2760_ADDITIVES_DB,
  HEALTH_GUIDELINES_DB,
  OTC_DRUG_CATALOG,
  POPULATION_DRUG_CONTRAINDICATION_DB,
  normalizeIngredientName,
} from '@/data/knowledge-base';
import type { RagReference, RiskLevel } from '@/types/medilens';

export type RagCorpusCategory =
  | 'additive'
  | 'drug_conflict'
  | 'food_drug'
  | 'nutrition_guideline'
  | 'otc_catalog';

export interface RagDocument {
  id: string;
  code: string;
  title: string;
  category: RagCorpusCategory;
  riskLevel: RiskLevel;
  excerpt: string;
  searchText: string;
  exactKeys: string[];
  newStandard2024?: boolean;
}

export interface RagHit {
  doc: RagDocument;
  bm25Score: number;
  exactScore: number;
  vectorScore?: number;
  rrfScore: number;
  matchedChannel:
    | 'exact+bm25+vector'
    | 'exact+vector'
    | 'exact+bm25'
    | 'bm25+vector'
    | 'bm25'
    | 'exact'
    | 'vector';
}

export interface RagSearchResponse {
  query: string;
  normalizedQuery: string;
  hits: RagHit[];
  rejectedLowConfidence: boolean;
  corpusSize: number;
  elapsedMs: number;
  vectorUsed?: boolean;
  vectorTimedOut?: boolean;
  vectorSource?: 'api' | 'browser-onnx' | 'node-onnx';
}

export type RagVectorScorer = (
  query: string,
  candidates: RagDocument[]
) => Promise<Map<string, number>>;

const PURE_ASCII_ALNUM_RE = /^[a-z0-9.+-]+$/i;

function isAsciiWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) // a-z
  );
}

/**
 * 词边界安全子串匹配：对纯 ASCII/数字词（如 ye / pg / 120）要求前后不紧邻其他字母或数字，
 * 彻底杜绝 hello yes 误命中 ye、photo.jpg 误命中 pg、12000元 误命中 120 急救条款，
 * 同时保留中文语境紧邻匹配（如 拨打120急救、含PG抗氧化剂、TBHQ）。
 */
function containsWithBoundary(haystack: string, needle: string): boolean {
  if (!needle || needle.length < 2) return false;
  if (!PURE_ASCII_ALNUM_RE.test(needle)) {
    return haystack.includes(needle);
  }
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) return false;
    const prev = idx > 0 ? haystack[idx - 1] : undefined;
    const next =
      idx + needle.length < haystack.length
        ? haystack[idx + needle.length]
        : undefined;
    if (!isAsciiWordChar(prev) && !isAsciiWordChar(next)) {
      return true;
    }
    from = idx + 1;
  }
  return false;
}

/**
 * 针对检索查询做安全的别名归一化：跳过被否定修饰的整句（如“不含味精的纯鸡汤”），
 * 防止把整句查询替换成被否定实体引发误召回。
 */
function resolveSafeRagNormalizedQuery(query: string): string {
  const cleaned = query.trim();
  if (!cleaned) return '';
  const normalized = normalizeIngredientName(cleaned);
  if (normalized === cleaned) return cleaned;
  if (isTermNegatedInText(cleaned.toLowerCase(), normalized.toLowerCase())) {
    return cleaned;
  }
  return normalized;
}

/**
 * 中英文混合分词器（词元 + 中文 2-gram 切分），零外部依赖，极低内存，专为 2C4G 轻量环境优化
 */
export function tokenizeZhEn(input: string): string[] {
  const cleaned = input
    .toLowerCase()
    .replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const tokens: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    if (!part) continue;
    if (/^[a-z0-9]+$/.test(part)) {
      tokens.push(part);
    } else {
      // 中文按完整串 + 2-gram 切分，既支持精确词也支持部分召回
      if (part.length <= 4) tokens.push(part);
      for (let i = 0; i < part.length - 1; i++) {
        tokens.push(part.slice(i, i + 2));
      }
      if (part.length === 1) tokens.push(part);
    }
  }
  return tokens;
}

const COLD_START_CATEGORY_ORDER: readonly RagCorpusCategory[] = [
  'drug_conflict',
  'food_drug',
  'nutrition_guideline',
  'additive',
  'otc_catalog',
];

const RISK_PRIORITY: Record<RiskLevel, number> = {
  FATAL: 4,
  HIGH: 3,
  CAUTION: 2,
  SAFE: 1,
};

const MAX_COLD_START_CANDIDATES = 96;

class HybridRagEngine {
  private readonly docs: RagDocument[];
  private readonly docIdSet: Set<string>;
  private readonly docByCode: Map<string, RagDocument>;
  private readonly docTermFreqs: Array<Map<string, number>>;
  private readonly docLengths: number[];
  private readonly avgDocLength: number;
  private readonly idfMap: Map<string, number>;

  constructor() {
    this.docs = this.buildCorpus();
    this.docIdSet = new Set(this.docs.map((d) => d.id));
    this.docByCode = new Map();
    for (const d of this.docs) {
      if (!this.docByCode.has(d.code)) {
        this.docByCode.set(d.code, d);
      }
    }
    this.docTermFreqs = [];
    this.docLengths = [];

    const docFreq = new Map<string, number>();
    let totalLen = 0;

    for (const doc of this.docs) {
      const toks = tokenizeZhEn(doc.searchText);
      const tf = new Map<string, number>();
      for (const tok of toks) {
        tf.set(tok, (tf.get(tok) || 0) + 1);
      }
      this.docTermFreqs.push(tf);
      this.docLengths.push(toks.length);
      totalLen += toks.length;

      for (const uniqueTok of tf.keys()) {
        docFreq.set(uniqueTok, (docFreq.get(uniqueTok) || 0) + 1);
      }
    }

    this.avgDocLength = this.docs.length > 0 ? totalLen / this.docs.length : 1;
    this.idfMap = new Map<string, number>();
    const N = this.docs.length;
    for (const [tok, df] of docFreq.entries()) {
      this.idfMap.set(tok, Math.log(1 + (N - df + 0.5) / (df + 0.5)));
    }
  }

  private buildCorpus(): RagDocument[] {
    const corpus: RagDocument[] = [];

    for (const item of GB2760_ADDITIVES_DB) {
      corpus.push({
        id: `add-${item.canonicalName}`,
        code: item.gbCode,
        title: item.title,
        category: 'additive',
        riskLevel: item.riskLevel,
        excerpt: item.excerpt,
        searchText: [
          item.canonicalName,
          ...item.aliases,
          item.functionalClass,
          item.shortReason,
          item.gbCode,
          item.excerpt,
        ].join(' '),
        exactKeys: [item.canonicalName, ...item.aliases].map((k) => k.toLowerCase()),
        newStandard2024: item.newStandard2024,
      });
    }

    for (const drug of OTC_DRUG_CATALOG) {
      corpus.push({
        id: `otc-${drug.id}`,
        code: `药典目录 · ${drug.id}`,
        title: `${drug.brandNames[0]}（${drug.drugClass}）活性成分说明`,
        category: 'otc_catalog',
        riskLevel: 'CAUTION',
        excerpt: `有效成分：${drug.activeIngredients.join('、')}。用量参考：${drug.maxDailyDoseNote}。安全提示：${drug.cautionNote}`,
        searchText: [
          ...drug.brandNames,
          ...drug.activeIngredients,
          drug.drugClass,
          drug.cautionNote,
        ].join(' '),
        exactKeys: [...drug.brandNames, ...drug.activeIngredients].map((k) =>
          k.toLowerCase()
        ),
      });
    }

    for (const rule of DRUG_CONFLICT_DB) {
      corpus.push({
        id: `dc-${rule.id}`,
        code: rule.ragRef.code,
        title: rule.headline,
        category: 'drug_conflict',
        riskLevel: rule.severity,
        excerpt: `${rule.ragRef.excerpt} ${rule.actionAdvice}`,
        searchText: [
          rule.ingredientA,
          rule.ingredientB,
          rule.headline,
          rule.mechanism,
          rule.actionAdvice,
          rule.ragRef.code,
        ].join(' '),
        exactKeys: [rule.ingredientA.toLowerCase(), rule.ingredientB.toLowerCase()],
      });
    }

    for (const popRule of POPULATION_DRUG_CONTRAINDICATION_DB) {
      const popLabel =
        popRule.population === 'child'
          ? '儿童 未成年'
          : popRule.population === 'pregnant'
          ? '孕妇 妊娠'
          : popRule.population === 'hypertension'
          ? '高血压'
          : '痛风 高尿酸';
      corpus.push({
        id: `pop-${popRule.id}`,
        code: popRule.ragRef.code,
        title: popRule.headline,
        category: 'drug_conflict',
        riskLevel: popRule.severity,
        excerpt: `${popRule.ragRef.excerpt} ${popRule.actionAdvice}`,
        searchText: [
          popRule.drugActive,
          popLabel,
          popRule.headline,
          popRule.mechanism,
          popRule.actionAdvice,
          popRule.ragRef.code,
        ].join(' '),
        exactKeys: [popRule.drugActive.toLowerCase()],
      });
    }

    for (const fd of FOOD_DRUG_INTERACTION_DB) {
      corpus.push({
        id: `fd-${fd.id}`,
        code: fd.ragRef.code,
        title: fd.headline,
        category: 'food_drug',
        riskLevel: fd.severity,
        excerpt: `${fd.ragRef.excerpt} ${fd.actionAdvice}`,
        searchText: [
          fd.foodTrigger,
          fd.drugTrigger,
          fd.headline,
          fd.mechanism,
          fd.actionAdvice,
          fd.ragRef.code,
        ].join(' '),
        exactKeys: [fd.foodTrigger.toLowerCase(), fd.drugTrigger.toLowerCase()],
      });
    }

    for (const gd of HEALTH_GUIDELINES_DB) {
      corpus.push({
        id: `gd-${gd.id}`,
        code: gd.code,
        title: `【${gd.targetGroup}】${gd.topic}`,
        category: 'nutrition_guideline',
        riskLevel: 'CAUTION',
        excerpt: gd.excerpt,
        searchText: [gd.targetGroup, gd.topic, gd.code, gd.excerpt, ...gd.keywords].join(
          ' '
        ),
        exactKeys: [gd.targetGroup.toLowerCase(), ...gd.keywords.map((k) => k.toLowerCase())],
      });
    }

    return corpus;
  }

  public getCorpusSize(): number {
    return this.docs.length;
  }

  public getDocuments(): readonly RagDocument[] {
    return this.docs;
  }

  public getDocumentIdSet(): ReadonlySet<string> {
    return this.docIdSet;
  }

  public getDocumentByCode(code: string): RagDocument | undefined {
    return this.docByCode.get(code);
  }

  private computeLexicalScores(
    query: string,
    allowedCategories: Set<RagCorpusCategory> | null
  ): {
    normalizedQuery: string;
    exactCandidates: Array<{ idx: number; score: number }>;
    bm25Candidates: Array<{ idx: number; score: number; coverage: number }>;
    rawByDocId: Map<
      string,
      {
        exactScore: number;
        bm25Score: number;
        coverage: number;
        exactRank: number;
        bm25Rank: number;
      }
    >;
  } {
    const normalizedQuery = resolveSafeRagNormalizedQuery(query);
    const queryLower = query.trim().toLowerCase();
    const normLower = normalizedQuery.trim().toLowerCase();
    const queryTokens = Array.from(
      new Set([...tokenizeZhEn(query), ...tokenizeZhEn(normalizedQuery)])
    );

    const exactCandidates: Array<{ idx: number; score: number }> = [];
    const bm25Candidates: Array<{ idx: number; score: number; coverage: number }> = [];
    const rawByDocId = new Map<
      string,
      {
        exactScore: number;
        bm25Score: number;
        coverage: number;
        exactRank: number;
        bm25Rank: number;
      }
    >();

    const k1 = 1.5;
    const b = 0.75;

    for (let i = 0; i < this.docs.length; i++) {
      const doc = this.docs[i];
      if (allowedCategories && !allowedCategories.has(doc.category)) continue;

      let exactScore = 0;
      for (const key of doc.exactKeys) {
        if (!key) continue;
        if (isTermNegatedInText(queryLower, key)) {
          continue;
        }
        if (key === queryLower || key === normLower) {
          exactScore = Math.max(exactScore, 1.0);
        } else if (
          (queryLower.length >= 2 &&
            queryLower.length <= 16 &&
            containsWithBoundary(key, queryLower)) ||
          (normLower !== queryLower &&
            normLower.length >= 2 &&
            normLower.length <= 16 &&
            containsWithBoundary(key, normLower)) ||
          (key.length >= 2 &&
            (containsWithBoundary(queryLower, key) ||
              (normLower !== queryLower && containsWithBoundary(normLower, key))))
        ) {
          exactScore = Math.max(exactScore, 0.72);
        }
      }
      if (exactScore > 0) {
        exactCandidates.push({ idx: i, score: exactScore });
      }

      const tfMap = this.docTermFreqs[i];
      const dl = this.docLengths[i];
      let bm25 = 0;
      let matchedTokens = 0;
      for (const tok of queryTokens) {
        const tf = tfMap.get(tok);
        if (!tf) continue;
        matchedTokens += 1;
        const idf = this.idfMap.get(tok) || 0;
        bm25 +=
          (idf * (tf * (k1 + 1))) /
          (tf + k1 * (1 - b + (b * dl) / this.avgDocLength));
      }
      const coverage = queryTokens.length > 0 ? matchedTokens / queryTokens.length : 0;
      if (bm25 > 0) {
        bm25Candidates.push({ idx: i, score: bm25, coverage });
      }
      if (exactScore > 0 || bm25 > 0) {
        rawByDocId.set(doc.id, {
          exactScore,
          bm25Score: bm25,
          coverage,
          exactRank: -1,
          bm25Rank: -1,
        });
      }
    }

    exactCandidates.sort((a, b) => b.score - a.score);
    bm25Candidates.sort((a, b) => b.score - a.score);

    exactCandidates.forEach((cand, rank) => {
      const entry = rawByDocId.get(this.docs[cand.idx].id);
      if (entry) entry.exactRank = rank;
    });
    bm25Candidates.forEach((cand, rank) => {
      const entry = rawByDocId.get(this.docs[cand.idx].id);
      if (entry) entry.bm25Rank = rank;
    });

    return { normalizedQuery, exactCandidates, bm25Candidates, rawByDocId };
  }

  /**
   * 混合检索：通道 1（归一化实体精确/别名匹配）+ 通道 2（中文 2-gram BM25 词频逆文档打分）
   * 经 Reciprocal Rank Fusion (RRF, k=60) 融合排序，并执行低置信度阈值拒引！
   */
  public search(
    query: string,
    options?: {
      topK?: number;
      categories?: RagCorpusCategory[];
      minBm25Threshold?: number;
    }
  ): RagSearchResponse {
    const t0 = performance.now();
    const topK = options?.topK ?? 5;
    const minBm25Threshold = options?.minBm25Threshold ?? 2.6;

    const allowedCategories = options?.categories
      ? new Set(options.categories)
      : null;

    const { normalizedQuery, exactCandidates, bm25Candidates } =
      this.computeLexicalScores(query, allowedCategories);

    // Reciprocal Rank Fusion (RRF) 融合
    const rrfK = 60;
    const fused = new Map<
      number,
      { exactScore: number; bm25Score: number; coverage: number; rrfRaw: number }
    >();

    exactCandidates.forEach((cand, rank) => {
      const prev = fused.get(cand.idx) || {
        exactScore: 0,
        bm25Score: 0,
        coverage: 0,
        rrfRaw: 0,
      };
      prev.exactScore = cand.score;
      prev.rrfRaw += 1.35 / (rrfK + rank + 1);
      fused.set(cand.idx, prev);
    });

    bm25Candidates.forEach((cand, rank) => {
      const prev = fused.get(cand.idx) || {
        exactScore: 0,
        bm25Score: 0,
        coverage: 0,
        rrfRaw: 0,
      };
      prev.bm25Score = cand.score;
      prev.coverage = cand.coverage;
      prev.rrfRaw += 1.0 / (rrfK + rank + 1);
      fused.set(cand.idx, prev);
    });

    const maxPossibleRrf = 1.35 / (rrfK + 1) + 1.0 / (rrfK + 1);

    const hits: RagHit[] = Array.from(fused.entries())
      .filter(
        ([, v]) =>
          v.exactScore >= 0.7 ||
          (v.bm25Score >= minBm25Threshold && v.coverage >= 0.25)
      )
      .map(([idx, v]) => {
        const normalizedRrf = Math.min(0.99, Number((v.rrfRaw / maxPossibleRrf).toFixed(2)));
        const matchedChannel: RagHit['matchedChannel'] =
          v.exactScore > 0 && v.bm25Score > 0
            ? 'exact+bm25'
            : v.exactScore > 0
            ? 'exact'
            : 'bm25';
        return {
          doc: this.docs[idx],
          bm25Score: Number(v.bm25Score.toFixed(2)),
          exactScore: v.exactScore,
          rrfScore: Math.max(normalizedRrf, v.exactScore >= 1 ? 0.96 : normalizedRrf),
          matchedChannel,
        };
      })
      .sort((a, b) => b.rrfScore - a.rrfScore || b.bm25Score - a.bm25Score)
      .slice(0, topK);

    return {
      query,
      normalizedQuery,
      hits,
      rejectedLowConfidence: hits.length === 0,
      corpusSize: this.docs.length,
      elapsedMs: Number((performance.now() - t0).toFixed(2)),
    };
  }

  /**
   * 语义向量重排/冷启动候选池构造：
   * - 词法命中充足（>= topK）时，直接对高相关词法候选做向量重排；
   * - 词法冷启动（0 命中或命中不足）时，按类别分层轮询抽样（优先 FATAL/HIGH 与 2024 新国标），
   *   避免盲目截断前 48 条导致药品冲突、食药交互与营养指南在纯语义检索中不可达。
   */
  private selectSemanticCandidates(
    lexicalHits: RagHit[],
    allowedCategories: Set<RagCorpusCategory> | null,
    topK: number,
    maxCandidates = MAX_COLD_START_CANDIDATES
  ): RagDocument[] {
    if (lexicalHits.length >= topK) {
      return lexicalHits.map((h) => h.doc);
    }

    const selected: RagDocument[] = [];
    const seen = new Set<string>();

    for (const hit of lexicalHits) {
      if (selected.length >= maxCandidates) break;
      if (!seen.has(hit.doc.id)) {
        seen.add(hit.doc.id);
        selected.push(hit.doc);
      }
    }

    const buckets = new Map<RagCorpusCategory, RagDocument[]>();
    for (const cat of COLD_START_CATEGORY_ORDER) {
      if (!allowedCategories || allowedCategories.has(cat)) {
        buckets.set(cat, []);
      }
    }

    for (const doc of this.docs) {
      if (seen.has(doc.id)) continue;
      if (allowedCategories && !allowedCategories.has(doc.category)) continue;
      const bucket = buckets.get(doc.category);
      if (bucket) {
        bucket.push(doc);
      }
    }

    const sortedBuckets: RagDocument[][] = [];
    for (const cat of COLD_START_CATEGORY_ORDER) {
      const bucket = buckets.get(cat);
      if (!bucket || bucket.length === 0) continue;
      bucket.sort((a, b) => {
        const riskDiff = RISK_PRIORITY[b.riskLevel] - RISK_PRIORITY[a.riskLevel];
        if (riskDiff !== 0) return riskDiff;
        return Number(Boolean(b.newStandard2024)) - Number(Boolean(a.newStandard2024));
      });
      sortedBuckets.push(bucket);
    }

    const cursors = sortedBuckets.map(() => 0);
    while (selected.length < maxCandidates) {
      let progressed = false;
      for (let i = 0; i < sortedBuckets.length; i++) {
        if (selected.length >= maxCandidates) break;
        const idx = cursors[i];
        const bucket = sortedBuckets[i];
        if (idx < bucket.length) {
          const doc = bucket[idx];
          cursors[i] = idx + 1;
          if (!seen.has(doc.id)) {
            seen.add(doc.id);
            selected.push(doc);
          }
          progressed = true;
        }
      }
      if (!progressed) break;
    }

    return selected;
  }

  /**
   * 异步三路混合检索（精确别名通道 + 中文 2-gram BM25 + 可选语义向量余弦相似度 RRF 融合）
   * 若语义向量超时或异常，自动在 timeoutMs 内无感降级为纯精确+BM25 检索，永不阻塞主流程。
   */
  public async searchHybridAsync(
    query: string,
    options?: {
      topK?: number;
      categories?: RagCorpusCategory[];
      minBm25Threshold?: number;
      minVectorThreshold?: number;
      vectorScorer?: RagVectorScorer | null;
      vectorSource?: 'api' | 'browser-onnx' | 'node-onnx';
      candidatePool?: 'auto' | 'all';
      timeoutMs?: number;
    }
  ): Promise<RagSearchResponse> {
    const t0 = performance.now();
    const topK = options?.topK ?? 5;
    const minVectorThreshold = options?.minVectorThreshold ?? 0.58;
    const timeoutMs = options?.timeoutMs ?? 1800;

    // 先跑极速词法检索作为底座（取 top 12 供向量重排，或全量候选）
    const lexicalRes = this.search(query, {
      topK: Math.max(topK * 3, 12),
      categories: options?.categories,
      minBm25Threshold: options?.minBm25Threshold,
    });

    if (!options?.vectorScorer) {
      return {
        ...lexicalRes,
        hits: lexicalRes.hits.slice(0, topK),
        vectorUsed: false,
        vectorTimedOut: false,
      };
    }

    const allowedCategories = options?.categories
      ? new Set(options.categories)
      : null;
    const rawLexicalByDocId = this.computeLexicalScores(
      query,
      allowedCategories
    ).rawByDocId;
    const candidateDocs =
      options?.candidatePool === 'all'
        ? this.docs.filter((doc) => !allowedCategories || allowedCategories.has(doc.category))
        : this.selectSemanticCandidates(lexicalRes.hits, allowedCategories, topK);

    const scorer = options.vectorScorer;
    let vectorScores: Map<string, number> | null = null;
    let vectorTimedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const timeoutPromise = new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          vectorTimedOut = true;
          resolve(null);
        }, timeoutMs);
      });
      const semanticQuery =
        lexicalRes.normalizedQuery &&
        lexicalRes.normalizedQuery !== query &&
        !query.includes(lexicalRes.normalizedQuery)
          ? `${query} ${lexicalRes.normalizedQuery}`
          : query;
      const scorerPromise = Promise.resolve()
        .then(() => scorer(semanticQuery, candidateDocs))
        .catch(() => null);

      vectorScores = await Promise.race([scorerPromise, timeoutPromise]);
    } catch {
      vectorScores = null;
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }

    if (!vectorScores || vectorScores.size === 0) {
      return {
        ...lexicalRes,
        hits: lexicalRes.hits.slice(0, topK),
        vectorUsed: false,
        vectorTimedOut,
        elapsedMs: Number((performance.now() - t0).toFixed(2)),
      };
    }

    const isUntrustedClientHint = options?.vectorSource === 'browser-onnx';
    const lexicalHitIds = new Set(lexicalRes.hits.map((h) => h.doc.id));

    // 安全信任边界：客户端提交的 browser-onnx hints 属于不可信外部信号，
    // 1) 必须通过阈值且仅可对服务端已命中项或具备真实词法锚定（rawExact > 0 或 rawBm25 >= 1.5）的文档生效，
    //    彻底阻断纯噪声/无关查询伪造任意 doc.id（如 add-三聚氰胺）污染可信引用；
    // 2) RRF 权重严格低于服务端精确/BM25（0.55 < 1.0 < 1.35），只能辅助重排与协同提权，不可凌驾服务端词法命中。
    const vectorRanked = candidateDocs
      .map((doc) => ({ doc, score: vectorScores?.get(doc.id) ?? 0 }))
      .filter((item) => {
        if (!Number.isFinite(item.score) || item.score < minVectorThreshold) {
          return false;
        }
        if (!isUntrustedClientHint) {
          return true;
        }
        if (lexicalHitIds.has(item.doc.id)) {
          return true;
        }
        const rawLex = rawLexicalByDocId.get(item.doc.id);
        return Boolean(rawLex && (rawLex.exactScore > 0 || rawLex.bm25Score >= 1.5));
      })
      .sort((a, b) => b.score - a.score);

    if (vectorRanked.length === 0) {
      return {
        ...lexicalRes,
        hits: lexicalRes.hits.slice(0, topK),
        vectorUsed: !isUntrustedClientHint,
        vectorSource: isUntrustedClientHint ? undefined : options?.vectorSource,
        vectorTimedOut: false,
        elapsedMs: Number((performance.now() - t0).toFixed(2)),
      };
    }

    const vectorWeight = isUntrustedClientHint ? 0.55 : 1.15;

    // 3 路 RRF 融合：Lexical RRF + Semantic Vector Rank
    const rrfK = 60;
    const mergedMap = new Map<
      string,
      {
        doc: RagDocument;
        bm25Score: number;
        exactScore: number;
        vectorScore: number;
        fusedRaw: number;
      }
    >();

    lexicalRes.hits.forEach((hit, rank) => {
      const trustedVecScore = vectorRanked.find((v) => v.doc.id === hit.doc.id)?.score ?? 0;
      mergedMap.set(hit.doc.id, {
        doc: hit.doc,
        bm25Score: hit.bm25Score,
        exactScore: hit.exactScore,
        vectorScore: trustedVecScore,
        fusedRaw: (hit.exactScore > 0 ? 1.35 : 1.0) / (rrfK + rank + 1),
      });
    });

    const minBm25Threshold = options?.minBm25Threshold ?? 2.6;
    vectorRanked.forEach((item, rank) => {
      const existing = mergedMap.get(item.doc.id);
      if (existing) {
        existing.vectorScore = item.score;
        existing.fusedRaw += vectorWeight / (rrfK + rank + 1);
      } else {
        const rawLex = rawLexicalByDocId.get(item.doc.id);
        let lexicalRrfBonus = 0;
        if (
          rawLex &&
          (rawLex.exactScore >= 0.7 ||
            (rawLex.bm25Score >= minBm25Threshold && rawLex.coverage >= 0.25))
        ) {
          if (rawLex.exactRank >= 0) {
            lexicalRrfBonus += 1.35 / (rrfK + rawLex.exactRank + 1);
          }
          if (rawLex.bm25Rank >= 0) {
            lexicalRrfBonus += 1.0 / (rrfK + rawLex.bm25Rank + 1);
          }
        }
        mergedMap.set(item.doc.id, {
          doc: item.doc,
          bm25Score: rawLex ? Number(rawLex.bm25Score.toFixed(2)) : 0,
          exactScore: rawLex ? rawLex.exactScore : 0,
          vectorScore: item.score,
          fusedRaw: lexicalRrfBonus + vectorWeight / (rrfK + rank + 1),
        });
      }
    });

    const maxFused = 1.35 / (rrfK + 1) + vectorWeight / (rrfK + 1);
    const hits: RagHit[] = Array.from(mergedMap.values())
      .map((entry) => {
        const normalizedRrf = Math.min(
          0.99,
          Number((entry.fusedRaw / maxFused).toFixed(2))
        );
        const hasLex = entry.exactScore > 0 || entry.bm25Score > 0;
        const hasVec = entry.vectorScore >= minVectorThreshold;
        const matchedChannel: RagHit['matchedChannel'] =
          entry.exactScore > 0 && entry.bm25Score > 0 && hasVec
            ? 'exact+bm25+vector'
            : entry.exactScore > 0 && hasVec
            ? 'exact+vector'
            : entry.bm25Score > 0 && hasVec
            ? 'bm25+vector'
            : hasLex
            ? entry.exactScore > 0 && entry.bm25Score > 0
              ? 'exact+bm25'
              : entry.exactScore > 0
              ? 'exact'
              : 'bm25'
            : 'vector';

        return {
          doc: entry.doc,
          bm25Score: entry.bm25Score,
          exactScore: entry.exactScore,
          vectorScore:
            entry.vectorScore > 0 ? Number(entry.vectorScore.toFixed(3)) : undefined,
          rrfScore: Math.max(normalizedRrf, entry.exactScore >= 1 ? 0.97 : normalizedRrf),
          matchedChannel,
        };
      })
      .sort((a, b) => b.rrfScore - a.rrfScore || (b.vectorScore ?? 0) - (a.vectorScore ?? 0))
      .slice(0, topK);

    return {
      query,
      normalizedQuery: lexicalRes.normalizedQuery,
      hits,
      rejectedLowConfidence: hits.length === 0,
      corpusSize: this.docs.length,
      elapsedMs: Number((performance.now() - t0).toFixed(2)),
      vectorUsed: true,
      vectorTimedOut: false,
      vectorSource: options?.vectorSource,
    };
  }

  public toRagReference(hit: RagHit): RagReference {
    return {
      code: hit.doc.code,
      title: hit.doc.title,
      category:
        hit.doc.category === 'otc_catalog' ? 'drug_conflict' : hit.doc.category,
      riskLevel: hit.doc.riskLevel,
      excerpt: hit.doc.excerpt,
      newStandard2024: hit.doc.newStandard2024,
      rrfScore: hit.rrfScore,
    };
  }
}

// 轻量单例：330+ 条文档驻留内存 < 1MB，2C4G 服务器零压力
let singletonEngine: HybridRagEngine | null = null;

export function getHybridRagEngine(): HybridRagEngine {
  if (!singletonEngine) {
    singletonEngine = new HybridRagEngine();
  }
  return singletonEngine;
}
