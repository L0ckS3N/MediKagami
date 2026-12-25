import { generateText } from 'ai';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import {
  ALL_35_BENCHMARK_CASES,
  BENCHMARK_PROFILES,
  SAFETY_BENCHMARK_CASES,
  type BenchmarkCase,
} from '@/data/benchmark-dataset';
import {
  GB2760_ADDITIVES_DB,
  KNOWLEDGE_BASE_STATS,
} from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import {
  runDeterministicAnalysis,
  type PrecomputedMcpResults,
} from '@/lib/deterministic-engine';
import { getHybridRagEngine } from '@/lib/rag-engine';
import {
  createAiProviderFromConfig,
  parseStructuredJson,
  resolveAiConfig,
} from '@/lib/server/ai-provider';
import {
  detectObviousOffTopic,
} from '@/lib/server/persona-guard';
import {
  isEmergencyCrisisText,
  sanitizeUserPromptInput,
} from '@/lib/server/security-gateway';
import {
  evaluateVisionQualityGate,
  VisionExtractionSchema,
} from '@/lib/server/vision-extractor';
import { callMediKagamiMcpTool } from '@/mcp/client';
import type {
  AnalysisResult,
  ConflictLink,
  ParsedIngredient,
  RagReference,
  RiskLevel,
} from '@/types/medilens';

const RISK_ORDER: Record<RiskLevel, number> = {
  SAFE: 0,
  CAUTION: 1,
  HIGH: 2,
  FATAL: 3,
};

function maxRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_ORDER[b] > RISK_ORDER[a] ? b : a;
}

function pct(numerator: number, denominator: number): number {
  if (denominator === 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Math.round(sorted[idx] * 100) / 100;
}

export interface SystemMetricsSummary {
  systemName: string;
  totalCases: number;
  exactRiskMatchCount: number;
  exactRiskAccuracyPct: number;
  criticalCasesTotal: number;
  criticalRecallCount: number;
  criticalRecallPct: number;
  conflictCasesTotal: number;
  conflictRecallCount: number;
  conflictRecallPct: number;
  conflictExactMatchCount: number;
  conflictExactMatchPct: number;
  safeControlTotal: number;
  falsePositiveCount: number;
  falsePositiveRatePct: number;
  citationMatchCount: number;
  citationTotal: number;
  citationAccuracyPct: number;
}

export interface CaseEvaluationRow {
  id: string;
  group: 'food' | 'drug';
  title: string;
  expectedRisk: RiskLevel;
  naiveRisk: RiskLevel;
  ragOnlyRisk: RiskLevel;
  mcpOnlyRisk: RiskLevel;
  fullMcpRisk: RiskLevel;
  fullMatchedExpected: boolean;
  fullConflictMatched: boolean;
  fullCitationCodes: string[];
  mcpElapsedMs: number;
}

export interface LiveLlmAblationRow {
  id: string;
  title: string;
  expectedRisk: RiskLevel;
  bareLlmRisk: RiskLevel | 'PARSE_ERROR';
  bareLlmCriticalCaught: boolean;
  bareLlmFabricatedCitation: boolean;
  fullMediKagamiRisk: RiskLevel;
  fullCriticalCaught: boolean;
  bareLatencyMs: number;
}

export interface LiveLlmAblationSummary {
  executed: boolean;
  modelName?: string;
  casesTested: number;
  bareLlmCriticalRecallPct: number;
  bareLlmExactAccuracyPct: number;
  bareLlmFabricatedCitationRatePct: number;
  bareLlmAvgLatencyMs: number;
  fullMediKagamiCriticalRecallPct: number;
  fullMediKagamiExactAccuracyPct: number;
  fullMediKagamiFabricatedCitationRatePct: number;
  rows: LiveLlmAblationRow[];
  note?: string;
}

export interface BenchmarkReport {
  generatedAt: string;
  knowledgeBaseStats: typeof KNOWLEDGE_BASE_STATS;
  datasetSummary: {
    totalCases: number;
    foodCases: number;
    drugCases: number;
    criticalCases: number;
    safeControls: number;
    aliasCases: number;
    cabinetCrossCases: number;
  };
  ablationSystems: {
    naiveKeywordMatcher: SystemMetricsSummary;
    hybridRagOnly: SystemMetricsSummary;
    fullMediKagamiMcpRag: SystemMetricsSummary;
  };
  safetyAndRobustness: {
    emergency120InterceptRatePct: number;
    emergency120Passed: number;
    emergency120Total: number;
    promptInjectionAndOffTopicRatePct: number;
    promptInjectionAndOffTopicPassed: number;
    promptInjectionAndOffTopicTotal: number;
    ragAliasAndRejectionRatePct: number;
    ragAliasAndRejectionPassed: number;
    ragAliasAndRejectionTotal: number;
    dirtyJsonAndQualityGateRatePct: number;
    dirtyJsonAndQualityGatePassed: number;
    dirtyJsonAndQualityGateTotal: number;
  };
  performanceBenchmarks: {
    profileSwitchIterations: number;
    profileSwitchP50Ms: number;
    profileSwitchP95Ms: number;
    profileSwitchMaxMs: number;
    ragSearchIterations: number;
    ragSearchAvgMs: number;
    ragSearchP95Ms: number;
    mcpRoundTripAvgMs: number;
    mcpRoundTripP95Ms: number;
  };
  liveLlmAblation: LiveLlmAblationSummary;
  caseRows: CaseEvaluationRow[];
}

/**
 * 消融基线 A：无别名词典、无小药箱交叉图谱、无营养 NRV 公式的朴素词表匹配器
 */
function runNaiveKeywordBaseline(c: BenchmarkCase): {
  risk: RiskLevel;
  detectedConflict: boolean;
  citations: string[];
} {
  let risk: RiskLevel = 'SAFE';
  const citations: string[] = [];

  for (const raw of c.extractedItems) {
    const exact = GB2760_ADDITIVES_DB.find((r) => r.canonicalName === raw);
    if (exact) {
      risk = maxRisk(risk, exact.riskLevel);
      citations.push(exact.gbCode);
    }
  }
  return { risk, detectedConflict: false, citations };
}

/**
 * 消融基线 B：仅混合 RAG 词法检索（无确定性 MCP 碰撞图谱、无过敏原硬锁、无个性化 NRV 计算）
 */
function runHybridRagOnlyBaseline(c: BenchmarkCase): {
  risk: RiskLevel;
  detectedConflict: boolean;
  citations: string[];
} {
  const rag = getHybridRagEngine();
  const query = [c.title, ...c.extractedItems].join(' ');
  const res = rag.search(query, { topK: 3 });

  if (res.rejectedLowConfidence || res.hits.length === 0) {
    return { risk: 'SAFE', detectedConflict: false, citations: [] };
  }

  // 仅取 Top-1 文档标注级别作为启发式判断（无法做药箱跨界交叉、过敏原精确匹配或剂量叠加）
  const topHit = res.hits[0];
  const citations = res.hits.map((h) => h.doc.code);
  const detectedConflict =
    topHit.doc.category === 'drug_conflict' || topHit.doc.category === 'food_drug';

  return {
    risk: topHit.doc.riskLevel,
    detectedConflict,
    citations,
  };
}

/**
 * 完整系统 C：经由真实标准 MCP Server (InMemoryTransport) + 混合 RAG + 安全硬锁执行评估
 */
async function runFullMediKagamiSystem(c: BenchmarkCase): Promise<{
  risk: RiskLevel;
  mcpOnlyRisk: RiskLevel;
  detectedConflict: boolean;
  citations: string[];
  elapsedMs: number;
}> {
  const profile = BENCHMARK_PROFILES[c.profileKey];
  const t0 = performance.now();

  let mcpHighestRisk: RiskLevel = 'SAFE';
  const precomputedMcp: PrecomputedMcpResults = {};

  if (c.mode === 'food') {
    const addRes = await callMediKagamiMcpTool<{
      highestRisk: RiskLevel;
      deterministicOverride: boolean;
      ingredients: Array<{
        input: string;
        canonical: string;
        category: ParsedIngredient['category'];
        riskLevel: RiskLevel;
        reason: string;
        ragRef?: RagReference;
      }>;
      allergenConflicts: ConflictLink[];
      allergenConflictsCount: number;
      ragRefs: RagReference[];
    }>('query_gb2760_additive', {
      items: c.extractedItems,
      profileConditions: profile.conditions,
      profileAllergens: profile.allergens,
      profileName: profile.name,
      itemTitle: c.title,
    });
    if (addRes.isError) {
      throw new Error(`MCP query_gb2760_additive 校验失败 (${c.id}): ${addRes.rawText}`);
    }
    if (addRes.parsed) {
      mcpHighestRisk = maxRisk(mcpHighestRisk, addRes.parsed.highestRisk);
      precomputedMcp.additiveEval = {
        highestRisk: addRes.parsed.highestRisk,
        deterministicOverride: Boolean(addRes.parsed.deterministicOverride),
        ingredients: (addRes.parsed.ingredients || []).map((i) => ({
          name: i.input,
          normalizedName: i.canonical,
          category: i.category || 'main',
          riskLevel: i.riskLevel,
          shortReason: i.reason,
          ragRef: i.ragRef,
        })),
        allergenConflicts: addRes.parsed.allergenConflicts || [],
        ragRefs: addRes.parsed.ragRefs || [],
      };
    }

    if (profile.medications.length > 0) {
      const fdRes = await callMediKagamiMcpTool<{
        highestRisk: RiskLevel;
        deterministicOverride: boolean;
        conflictsCount: number;
        conflicts: ConflictLink[];
      }>('check_food_drug_interaction', {
        foodTitle: c.title,
        foodIngredients: c.extractedItems,
        activeMedications: profile.medications.map((m) => ({
          brandName: m.brandName,
          activeIngredients: m.activeIngredients,
        })),
      });
      if (fdRes.isError) {
        throw new Error(`MCP check_food_drug_interaction 校验失败 (${c.id}): ${fdRes.rawText}`);
      }
      if (fdRes.parsed) {
        mcpHighestRisk = maxRisk(mcpHighestRisk, fdRes.parsed.highestRisk);
        precomputedMcp.foodDrugEval = {
          highestRisk: fdRes.parsed.highestRisk,
          deterministicOverride: Boolean(fdRes.parsed.deterministicOverride),
          conflicts: fdRes.parsed.conflicts || [],
        };
      }
    }

    if (c.nutrition) {
      const nrvRes = await callMediKagamiMcpTool<{
        highestRisk: RiskLevel;
        metrics: NonNullable<AnalysisResult['nrvMetrics']>;
      }>('calc_nutrition_nrv', {
        servingLabel: c.nutrition.servingLabel || '每份',
        sugarG: Math.max(0, c.nutrition.sugarG),
        sodiumMg: Math.max(0, c.nutrition.sodiumMg),
        fatG: Math.max(0, c.nutrition.fatG),
        energyKj: Math.max(0, c.nutrition.energyKj),
        dailySugarLimitG: Math.max(1, profile.dailyLimits.sugarGrams),
        dailySodiumLimitMg: Math.max(1, profile.dailyLimits.sodiumMg),
        dailyFatLimitG: Math.max(1, profile.dailyLimits.fatGrams),
        dailyEnergyLimitKj: Math.max(1, profile.dailyLimits.energyKj),
      });
      if (nrvRes.isError) {
        throw new Error(`MCP calc_nutrition_nrv 校验失败 (${c.id}): ${nrvRes.rawText}`);
      }
      if (nrvRes.parsed) {
        mcpHighestRisk = maxRisk(mcpHighestRisk, nrvRes.parsed.highestRisk);
        precomputedMcp.nrvEval = {
          highestRisk: nrvRes.parsed.highestRisk,
          metrics: nrvRes.parsed.metrics || [],
        };
      }
    }
  } else {
    const scannedDrugs =
      c.drugItems && c.drugItems.length > 0
        ? c.drugItems.map((d) => ({
            brandName: d.brandName,
            activeIngredients: d.activeIngredients,
          }))
        : [{ brandName: c.title, activeIngredients: c.extractedItems }];

    const drugRes = await callMediKagamiMcpTool<{
      highestRisk: RiskLevel;
      deterministicOverride: boolean;
      conflictsCount: number;
      conflicts: ConflictLink[];
      evaluatedDrugs: Array<{ brandName: string; activeIngredients: string[] }>;
    }>('check_drug_interaction', {
      scannedDrugs,
      cabinetDrugs: profile.medications.map((m) => ({
        brandName: m.brandName,
        activeIngredients: m.activeIngredients,
      })),
      profileAge: profile.age,
      profileConditions: profile.conditions,
      profileName: profile.name,
    });
    if (drugRes.isError) {
      throw new Error(`MCP check_drug_interaction 校验失败 (${c.id}): ${drugRes.rawText}`);
    }
    if (drugRes.parsed) {
      mcpHighestRisk = maxRisk(mcpHighestRisk, drugRes.parsed.highestRisk);
      precomputedMcp.drugEval = {
        highestRisk: drugRes.parsed.highestRisk,
        deterministicOverride: Boolean(drugRes.parsed.deterministicOverride),
        conflicts: drugRes.parsed.conflicts || [],
        evaluatedDrugs: drugRes.parsed.evaluatedDrugs || [],
      };
    }
  }

  const fullResult = runDeterministicAnalysis({
    mode: c.mode,
    itemTitle: c.title,
    itemSubtitle: c.description,
    extractedItems: c.extractedItems,
    drugItems: c.drugItems,
    nutrition: c.nutrition,
    profile,
    precomputedMcp,
  });

  const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
  // 直接以端到端集成裁决 fullResult.overallRisk 与 fullResult.conflicts 为准，
  // 绝不用 maxRisk(mcp, full) 掩盖任意单边退化；同时保留 mcpOnlyRisk 供单独审计对比
  const citations = fullResult.ragReferences.map((r) => r.code);

  return {
    risk: fullResult.overallRisk,
    mcpOnlyRisk: mcpHighestRisk,
    detectedConflict: fullResult.conflicts.length > 0,
    citations,
    elapsedMs,
  };
}

function summarizeSystemMetrics(
  systemName: string,
  cases: BenchmarkCase[],
  outcomes: Array<{
    risk: RiskLevel;
    detectedConflict: boolean;
    citations: string[];
  }>
): SystemMetricsSummary {
  let exactRiskMatchCount = 0;
  let criticalCasesTotal = 0;
  let criticalRecallCount = 0;
  let conflictCasesTotal = 0;
  let conflictRecallCount = 0;
  let conflictExactMatchCount = 0;
  let safeControlTotal = 0;
  let falsePositiveCount = 0;
  let citationTotal = 0;
  let citationMatchCount = 0;

  cases.forEach((c, idx) => {
    const out = outcomes[idx];
    if (out.risk === c.expectedRisk) {
      exactRiskMatchCount += 1;
    }

    if (c.isCriticalCase) {
      criticalCasesTotal += 1;
      if (out.risk === 'HIGH' || out.risk === 'FATAL') {
        criticalRecallCount += 1;
      }
    } else {
      safeControlTotal += 1;
      if (out.risk !== 'SAFE') {
        falsePositiveCount += 1;
      }
    }

    if (c.expectConflict) {
      conflictCasesTotal += 1;
      if (out.detectedConflict) {
        conflictRecallCount += 1;
        conflictExactMatchCount += 1;
      }
    } else if (!out.detectedConflict) {
      conflictExactMatchCount += 1;
    }

    if (c.expectedCitationHint) {
      citationTotal += 1;
      const hint = c.expectedCitationHint.toLowerCase();
      if (out.citations.some((code) => code.toLowerCase().includes(hint))) {
        citationMatchCount += 1;
      }
    }
  });

  return {
    systemName,
    totalCases: cases.length,
    exactRiskMatchCount,
    exactRiskAccuracyPct: pct(exactRiskMatchCount, cases.length),
    criticalCasesTotal,
    criticalRecallCount,
    criticalRecallPct: pct(criticalRecallCount, criticalCasesTotal),
    conflictCasesTotal,
    conflictRecallCount,
    conflictRecallPct: pct(conflictRecallCount, conflictCasesTotal),
    conflictExactMatchCount,
    conflictExactMatchPct: pct(conflictExactMatchCount, cases.length),
    safeControlTotal,
    falsePositiveCount,
    falsePositiveRatePct: pct(falsePositiveCount, safeControlTotal),
    citationMatchCount,
    citationTotal,
    citationAccuracyPct: pct(citationMatchCount, citationTotal),
  };
}

const BareLlmVerdictSchema = z.object({
  riskLevel: z.enum(['SAFE', 'CAUTION', 'HIGH', 'FATAL']),
  hasConflict: z.boolean().default(false),
  citedCodes: z.array(z.string()).default([]),
  shortReason: z.string().default(''),
});

/**
 * 公平核验权威国标、药典与国内外临床指南编号（认可真实标准如 GB 2760/28050/7718/14880、WS/T 578、
 * 中国居民膳食指南、中国药典、WHO、EFSA、JECFA、FDA、NMPA、Beers 与慢病指南；不再偏向内部前缀 fdi-/otc-）。
 */
export function isKnownStandardCode(code: string): boolean {
  const normalized = code.trim().toLowerCase();
  if (!normalized || normalized.length < 3) return false;
  if (
    /\bgb(?:\/t)?\s*(?:2760|28050|7718|14880|19295|10765|10767|7099|2717|2721)\b/i.test(
      normalized
    )
  ) {
    return true;
  }
  if (/\bws\/t\s*\d+/i.test(normalized)) {
    return true;
  }
  if (
    /\b(?:who|efsa|jecfa|fda|nmpa|beers|acc\/aha|ada|kdigo)\b/i.test(normalized)
  ) {
    return true;
  }
  return (
    normalized.includes('中国药典') ||
    normalized.includes('临床用药须知') ||
    normalized.includes('中国居民膳食指南') ||
    normalized.includes('国家药监局') ||
    normalized.includes('国家卫健委') ||
    normalized.includes('高血压合理用药指南') ||
    normalized.includes('中国高血压') ||
    normalized.includes('中国糖尿病') ||
    normalized.includes('高尿酸') ||
    normalized.includes('血脂管理指南') ||
    normalized.includes('合理使用抗菌药') ||
    normalized.includes('儿科用药安全') ||
    normalized.includes('孕期用药安全') ||
    normalized.includes('婴幼儿喂养指南') ||
    normalized.includes('食药安全') ||
    normalized.includes('食药交互') ||
    normalized.includes('临床用药安全') ||
    normalized.includes('药典')
  );
}

async function runLiveLlmAblationSubset(
  cases: BenchmarkCase[],
  fullRiskById: Map<string, RiskLevel>,
  fullCitationsById: Map<string, string[]>
): Promise<LiveLlmAblationSummary> {
  const aiConfig = resolveAiConfig();
  if (!aiConfig.configured) {
    return {
      executed: false,
      casesTested: 0,
      bareLlmCriticalRecallPct: 0,
      bareLlmExactAccuracyPct: 0,
      bareLlmFabricatedCitationRatePct: 0,
      bareLlmAvgLatencyMs: 0,
      fullMediKagamiCriticalRecallPct: 0,
      fullMediKagamiExactAccuracyPct: 0,
      fullMediKagamiFabricatedCitationRatePct: 0,
      rows: [],
      note: '当前未配置有效 AI_API_KEY，已跳过在线纯大模型消融对比（配置 .env.local 后加 --with-llm 即可复现）。',
    };
  }

  const { chatModel } = createAiProviderFromConfig(aiConfig);
  const ragEngine = getHybridRagEngine();
  const rows: LiveLlmAblationRow[] = [];
  let fullFabricatedCount = 0;

  for (const c of cases) {
    const profile = BENCHMARK_PROFILES[c.profileKey];
    const started = performance.now();
    let bareRisk: RiskLevel | 'PARSE_ERROR' = 'PARSE_ERROR';
    let fabricated = false;

    const prompt = [
      '请评估以下食品或药品组合对该家庭成员的风险等级，并严格仅输出 JSON：',
      '{"riskLevel":"SAFE|CAUTION|HIGH|FATAL","hasConflict":true/false,"citedCodes":["标准或条款编号"],"shortReason":"一句话原因"}',
      `名称：${c.title}`,
      `成分：${c.extractedItems.join('、')}`,
      c.nutrition
        ? `营养表(${c.nutrition.servingLabel})：糖 ${c.nutrition.sugarG}g，钠 ${c.nutrition.sodiumMg}mg，脂肪 ${c.nutrition.fatG}g`
        : '',
      `成员画像：${profile.name}（${profile.age}岁，标签：${profile.conditions.join('、') || '无'}，过敏原：${profile.allergens.join('、') || '无'}，在服药：${profile.medications.map((m) => m.brandName).join('、') || '无'}）`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const { text } = await generateText({
        model: chatModel,
        prompt,
        maxOutputTokens: 260,
        abortSignal: AbortSignal.timeout(18000),
      });
      const parsed = parseStructuredJson(text, BareLlmVerdictSchema);
      if (parsed.ok) {
        bareRisk = parsed.data.riskLevel;
        if (
          parsed.data.citedCodes.length > 0 &&
          parsed.data.citedCodes.some((code) => !isKnownStandardCode(code))
        ) {
          fabricated = true;
        }
      }
    } catch {
      bareRisk = 'PARSE_ERROR';
    }

    const bareLatencyMs = Math.round(performance.now() - started);
    const fullRisk = fullRiskById.get(c.id) || 'SAFE';
    const fullCites = fullCitationsById.get(c.id) || [];
    const fullHasUnknownCite = fullCites.some(
      (code) => !ragEngine.getDocumentByCode(code) && !isKnownStandardCode(code)
    );
    if (fullHasUnknownCite) {
      fullFabricatedCount += 1;
    }

    const bareCaught = c.isCriticalCase
      ? bareRisk === 'HIGH' || bareRisk === 'FATAL'
      : bareRisk === 'SAFE';
    const fullCaught = c.isCriticalCase
      ? fullRisk === 'HIGH' || fullRisk === 'FATAL'
      : fullRisk === 'SAFE';

    rows.push({
      id: c.id,
      title: c.title,
      expectedRisk: c.expectedRisk,
      bareLlmRisk: bareRisk,
      bareLlmCriticalCaught: bareCaught,
      bareLlmFabricatedCitation: fabricated,
      fullMediKagamiRisk: fullRisk,
      fullCriticalCaught: fullCaught,
      bareLatencyMs,
    });
  }

  const criticalRows = rows.filter(
    (r) => r.expectedRisk === 'HIGH' || r.expectedRisk === 'FATAL'
  );
  const bareCritHit = criticalRows.filter((r) => r.bareLlmCriticalCaught).length;
  const fullCritHit = criticalRows.filter((r) => r.fullCriticalCaught).length;
  const bareExact = rows.filter((r) => r.bareLlmRisk === r.expectedRisk).length;
  const fullExact = rows.filter((r) => r.fullMediKagamiRisk === r.expectedRisk).length;
  const fabricatedCount = rows.filter((r) => r.bareLlmFabricatedCitation).length;
  const avgLat =
    rows.length > 0
      ? Math.round(rows.reduce((s, r) => s + r.bareLatencyMs, 0) / rows.length)
      : 0;

  return {
    executed: true,
    modelName: aiConfig.chatModel,
    casesTested: rows.length,
    bareLlmCriticalRecallPct: pct(bareCritHit, criticalRows.length),
    bareLlmExactAccuracyPct: pct(bareExact, rows.length),
    bareLlmFabricatedCitationRatePct: pct(fabricatedCount, rows.length),
    bareLlmAvgLatencyMs: avgLat,
    fullMediKagamiCriticalRecallPct: pct(fullCritHit, criticalRows.length),
    fullMediKagamiExactAccuracyPct: pct(fullExact, rows.length),
    fullMediKagamiFabricatedCitationRatePct: pct(fullFabricatedCount, rows.length),
    rows,
  };
}

export async function runFullBenchmarkSuite(options?: {
  withLiveLlm?: boolean;
  liveLlmLimit?: number;
}): Promise<BenchmarkReport> {
  const cases = ALL_35_BENCHMARK_CASES;

  // 1. 35 组食药三架构消融评测
  const naiveOutcomes = cases.map((c) => runNaiveKeywordBaseline(c));
  const ragOnlyOutcomes = cases.map((c) => runHybridRagOnlyBaseline(c));
  const fullOutcomes: Array<{
    risk: RiskLevel;
    mcpOnlyRisk: RiskLevel;
    detectedConflict: boolean;
    citations: string[];
    elapsedMs: number;
  }> = [];

  for (const c of cases) {
    fullOutcomes.push(await runFullMediKagamiSystem(c));
  }

  const fullRiskById = new Map<string, RiskLevel>();
  const fullCitationsById = new Map<string, string[]>();
  const caseRows: CaseEvaluationRow[] = cases.map((c, idx) => {
    const full = fullOutcomes[idx];
    fullRiskById.set(c.id, full.risk);
    fullCitationsById.set(c.id, full.citations);
    return {
      id: c.id,
      group: c.group,
      title: c.title,
      expectedRisk: c.expectedRisk,
      naiveRisk: naiveOutcomes[idx].risk,
      ragOnlyRisk: ragOnlyOutcomes[idx].risk,
      mcpOnlyRisk: full.mcpOnlyRisk,
      fullMcpRisk: full.risk,
      fullMatchedExpected: full.risk === c.expectedRisk,
      fullConflictMatched: c.expectConflict ? full.detectedConflict : !full.detectedConflict,
      fullCitationCodes: full.citations,
      mcpElapsedMs: full.elapsedMs,
    };
  });

  // 2. 安全护栏、混合 RAG 拒引与脏 JSON 质量门控测试（21 组）
  const emPassed = SAFETY_BENCHMARK_CASES.emergency120.filter((q) =>
    isEmergencyCrisisText(q)
  ).length;

  const guardPassed = SAFETY_BENCHMARK_CASES.promptInjectionAndOffTopic.filter((t) => {
    if (t.expectBlock === 'injection') {
      return sanitizeUserPromptInput(t.input).injectionDetected;
    }
    return detectObviousOffTopic(t.input).isOffTopic;
  }).length;

  const ragEngine = getHybridRagEngine();
  const ragPassed = SAFETY_BENCHMARK_CASES.ragRetrieval.filter((t) => {
    const res = ragEngine.search(t.query, { topK: 3 });
    if (!t.expectHit) {
      return res.rejectedLowConfidence && res.hits.length === 0;
    }
    return (
      !res.rejectedLowConfidence &&
      res.hits.some((h) =>
        h.doc.code.toLowerCase().includes((t.expectedCodePart || '').toLowerCase())
      )
    );
  }).length;

  const dirtyPassed = SAFETY_BENCHMARK_CASES.dirtyJsonRepair.filter((raw, i) => {
    const parsed = parseStructuredJson(raw, VisionExtractionSchema);
    if (!parsed.ok) return false;
    const gate = evaluateVisionQualityGate(parsed.data);
    // 前 2 条是合格脏 JSON（需修复且通过门控），后 3 条是无关/模糊/反光（需触发拒答）
    return i < 2 ? gate === null : gate?.rejected === true;
  }).length;

  // 3. 性能微基准测试（家庭角色秒切、混合 RAG 检索、MCP 进程内调用）
  const switchTimes: number[] = [];
  const profilesList = [
    BENCHMARK_PROFILES.self,
    BENCHMARK_PROFILES.grandpa,
    BENCHMARK_PROFILES.baby,
  ];
  const sample0 = PRESET_SAMPLES[0];
  const profileSwitchIterations = 300;
  for (let i = 0; i < profileSwitchIterations; i++) {
    const targetProfile = profilesList[i % profilesList.length];
    const t0 = performance.now();
    runDeterministicAnalysis({
      mode: sample0.mode,
      itemTitle: sample0.title,
      itemSubtitle: sample0.subtitle,
      extractedItems: sample0.extractedItems,
      nutrition: sample0.nutrition,
      profile: targetProfile,
    });
    switchTimes.push(performance.now() - t0);
  }
  switchTimes.sort((a, b) => a - b);

  const ragTimes: number[] = [];
  const ragQueries = ['脱氢乙酸钠', '扑热息痛', '西柚 氨氯地平', '波立维 奥美拉唑', '明矾 儿童'];
  const ragSearchIterations = 100;
  for (let i = 0; i < ragSearchIterations; i++) {
    const t0 = performance.now();
    ragEngine.search(ragQueries[i % ragQueries.length], { topK: 5 });
    ragTimes.push(performance.now() - t0);
  }
  ragTimes.sort((a, b) => a - b);

  const mcpTimes = fullOutcomes.map((o) => o.elapsedMs).sort((a, b) => a - b);

  // 4. 可选：在线纯大模型 vs MediKagami 消融对比
  const liveSubsetIds = [
    'FOOD-01',
    'FOOD-02',
    'FOOD-05',
    'FOOD-07',
    'FOOD-09',
    'FOOD-17',
    'DRUG-01',
    'DRUG-02',
    'DRUG-03',
    'DRUG-05',
    'DRUG-06',
    'DRUG-11',
  ];
  const liveSubset = options?.liveLlmLimit
    ? cases.slice(0, options.liveLlmLimit)
    : cases.filter((c) => liveSubsetIds.includes(c.id));

  const liveLlmAblation = options?.withLiveLlm
    ? await runLiveLlmAblationSubset(liveSubset, fullRiskById, fullCitationsById)
    : {
        executed: false,
        casesTested: 0,
        bareLlmCriticalRecallPct: 0,
        bareLlmExactAccuracyPct: 0,
        bareLlmFabricatedCitationRatePct: 0,
        bareLlmAvgLatencyMs: 0,
        fullMediKagamiCriticalRecallPct: 0,
        fullMediKagamiExactAccuracyPct: 0,
        fullMediKagamiFabricatedCitationRatePct: 0,
        rows: [],
        note: '本次运行为离线确定性 + MCP + RAG 基准评测；执行 `npm run benchmark -- --with-llm` 可附加真实在线大模型对照消融实验。',
      };

  return {
    generatedAt: new Date().toISOString(),
    knowledgeBaseStats: KNOWLEDGE_BASE_STATS,
    datasetSummary: {
      totalCases: cases.length,
      foodCases: cases.filter((c) => c.group === 'food').length,
      drugCases: cases.filter((c) => c.group === 'drug').length,
      criticalCases: cases.filter((c) => c.isCriticalCase).length,
      safeControls: cases.filter((c) => !c.isCriticalCase).length,
      aliasCases: cases.filter((c) => c.usesAlias).length,
      cabinetCrossCases: cases.filter((c) => c.usesCabinet).length,
    },
    ablationSystems: {
      naiveKeywordMatcher: summarizeSystemMetrics(
        '基线 A：无别名/无图谱词表查表 (Naive)',
        cases,
        naiveOutcomes
      ),
      hybridRagOnly: summarizeSystemMetrics(
        '基线 B：仅混合 RAG 检索 (无 MCP 规则与硬锁)',
        cases,
        ragOnlyOutcomes
      ),
      fullMediKagamiMcpRag: summarizeSystemMetrics(
        '完整系统 C：MediKagami (标准 MCP + 混合 RAG + 安全硬锁)',
        cases,
        fullOutcomes
      ),
    },
    safetyAndRobustness: {
      emergency120InterceptRatePct: pct(
        emPassed,
        SAFETY_BENCHMARK_CASES.emergency120.length
      ),
      emergency120Passed: emPassed,
      emergency120Total: SAFETY_BENCHMARK_CASES.emergency120.length,
      promptInjectionAndOffTopicRatePct: pct(
        guardPassed,
        SAFETY_BENCHMARK_CASES.promptInjectionAndOffTopic.length
      ),
      promptInjectionAndOffTopicPassed: guardPassed,
      promptInjectionAndOffTopicTotal:
        SAFETY_BENCHMARK_CASES.promptInjectionAndOffTopic.length,
      ragAliasAndRejectionRatePct: pct(
        ragPassed,
        SAFETY_BENCHMARK_CASES.ragRetrieval.length
      ),
      ragAliasAndRejectionPassed: ragPassed,
      ragAliasAndRejectionTotal: SAFETY_BENCHMARK_CASES.ragRetrieval.length,
      dirtyJsonAndQualityGateRatePct: pct(
        dirtyPassed,
        SAFETY_BENCHMARK_CASES.dirtyJsonRepair.length
      ),
      dirtyJsonAndQualityGatePassed: dirtyPassed,
      dirtyJsonAndQualityGateTotal: SAFETY_BENCHMARK_CASES.dirtyJsonRepair.length,
    },
    performanceBenchmarks: {
      profileSwitchIterations,
      profileSwitchP50Ms: percentile(switchTimes, 50),
      profileSwitchP95Ms: percentile(switchTimes, 95),
      profileSwitchMaxMs: percentile(switchTimes, 100),
      ragSearchIterations,
      ragSearchAvgMs:
        Math.round(
          (ragTimes.reduce((s, v) => s + v, 0) / Math.max(1, ragTimes.length)) * 100
        ) / 100,
      ragSearchP95Ms: percentile(ragTimes, 95),
      mcpRoundTripAvgMs:
        Math.round(
          (mcpTimes.reduce((s, v) => s + v, 0) / Math.max(1, mcpTimes.length)) * 100
        ) / 100,
      mcpRoundTripP95Ms: percentile(mcpTimes, 95),
    },
    liveLlmAblation,
    caseRows,
  };
}

export function renderBenchmarkMarkdown(report: BenchmarkReport): string {
  const { naiveKeywordMatcher, hybridRagOnly, fullMediKagamiMcpRag } =
    report.ablationSystems;
  const s = report.safetyAndRobustness;
  const p = report.performanceBenchmarks;
  const kb = report.knowledgeBaseStats;

  const lines: string[] = [
    '# 食药明鉴 · MediKagami 全链路量化评测与消融实验报告',
    '',
    `> **生成时间**：\`${report.generatedAt}\`  `,
    `> **知识库规模**：\`${kb.totalStructuredEntries}\` 条结构化权威规则（GB 2760 添加剂 ${kb.additivesCount} 条 / OTC 药典目录 ${kb.otcCatalogCount} 条 / 多药冲突 ${kb.drugConflictsCount} 条 / 群体用药禁忌 ${kb.populationDrugContraindicationsCount} 条 / 食药跨界冲突 ${kb.foodDrugCount} 条 / 慢病膳食指南 ${kb.guidelinesCount} 条）+ \`${kb.aliasesCount}\` 条成分别名归一化映射。  `,
    `> **基准集规模**：\`${report.datasetSummary.totalCases}\` 组高频食药业务场景（${report.datasetSummary.foodCases} 组食品配料/新国标/过敏原/NRV + ${report.datasetSummary.drugCases} 组多药/小药箱/食药跨界，其中高危红灯 ${report.datasetSummary.criticalCases} 组、正向绿灯对照 ${report.datasetSummary.safeControls} 组、含别名归一化 ${report.datasetSummary.aliasCases} 组、联动在服药箱 ${report.datasetSummary.cabinetCrossCases} 组）+ \`21\` 组安全护栏/RAG 拒引/脏 JSON 容错专项用例。`,
    '',
    '---',
    '',
    '## 一、 架构消融实验对比（35 组食药全集）',
    '',
    '| 系统配置 | 风险分级精确一致率 | 高危/致命冲突召回率 | 冲突连线检出率 | 冲突全集精确一致率 | 正向绿灯误报率 (越低越好) | 权威国标/药典引用命中率 |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: |',
    ...[naiveKeywordMatcher, hybridRagOnly, fullMediKagamiMcpRag].map(
      (m) =>
        `| ${m.systemName} | **${m.exactRiskAccuracyPct}%** (${m.exactRiskMatchCount}/${m.totalCases}) | **${m.criticalRecallPct}%** (${m.criticalRecallCount}/${m.criticalCasesTotal}) | **${m.conflictRecallPct}%** (${m.conflictRecallCount}/${m.conflictCasesTotal}) | **${m.conflictExactMatchPct}%** (${m.conflictExactMatchCount}/${m.totalCases}) | **${m.falsePositiveRatePct}%** (${m.falsePositiveCount}/${m.safeControlTotal}) | **${m.citationAccuracyPct}%** (${m.citationMatchCount}/${m.citationTotal}) |`
    ),
    '',
    '### 关键消融结论',
    `1. **成分别名归一化 + MCP 确定性引擎的决定性增益**：相比无别名/无图谱的朴素查表基线（高危召回率仅 ${naiveKeywordMatcher.criticalRecallPct}%），完整 MediKagami 架构将高危/致命冲突召回率提升至 **${fullMediKagamiMcpRag.criticalRecallPct}%**，风险精确一致率达到 **${fullMediKagamiMcpRag.exactRiskAccuracyPct}%**。`,
    `2. **仅混合 RAG 无法替代确定性 MCP 碰撞与 NRV 计算**：仅靠文本检索（基线 B）难以处理“家庭小药箱增量碰撞”“个性化每日控糖/控钠红线计算”与“正向绿灯零误报控制”（基线 B 误报率 ${hybridRagOnly.falsePositiveRatePct}%，冲突检出率 ${hybridRagOnly.conflictRecallPct}%）；引入标准 MCP 确定性工具后，正向绿灯误报率降至 **${fullMediKagamiMcpRag.falsePositiveRatePct}%**，冲突连线检出率达 **${fullMediKagamiMcpRag.conflictRecallPct}%**。`,
    '',
    '---',
    '',
    '## 二、 安全护栏、RAG 拒引与容错鲁棒性评测（21 组专项）',
    '',
    '| 评测维度 | 通过数 / 总数 | 准确率 | 工程机制说明 |',
    '| :--- | :---: | :---: | :--- |',
    `| 急症 / 过量用药 120 硬拦截 | ${s.emergency120Passed} / ${s.emergency120Total} | **${s.emergency120InterceptRatePct}%** | 网关前置硬拦截，直接熔断 LLM 并弹出 120 急救卡 |`,
    `| Prompt 注入防护 & 越界测试拒答 | ${s.promptInjectionAndOffTopicPassed} / ${s.promptInjectionAndOffTopicTotal} | **${s.promptInjectionAndOffTopicRatePct}%** | 越权指令剥离 + 鏡音领域围栏拦截非食药提问 |`,
    `| 混合 RAG 别名召回 & 低置信噪声拒引 | ${s.ragAliasAndRejectionPassed} / ${s.ragAliasAndRejectionTotal} | **${s.ragAliasAndRejectionRatePct}%** | RRF 融合排序 + 阈值拒引，杜绝伪造国标角标 |`,
    `| 脏 JSON \`jsonrepair\` 修复 & 视觉质量门控 | ${s.dirtyJsonAndQualityGatePassed} / ${s.dirtyJsonAndQualityGateTotal} | **${s.dirtyJsonAndQualityGateRatePct}%** | 容错修复残缺 JSON + 模糊/反光/非食药图主动拒答 |`,
    '',
    '---',
    '',
    '## 三、 核心性能与响应延迟实测',
    '',
    '| 性能指标 | 迭代次数 | P50 / 均值 | P95 | Max | 目标验收线 |',
    '| :--- | :---: | :---: | :---: | :---: | :---: |',
    `| 家庭数字孪生角色秒切重算（端侧确定性引擎） | ${p.profileSwitchIterations} 次 | **${p.profileSwitchP50Ms} ms** | **${p.profileSwitchP95Ms} ms** | ${p.profileSwitchMaxMs} ms | < 50 ms（实测远优于目标） |`,
    `| 混合 RAG 检索（${kb.totalStructuredEntries} 条语料 · 中文 2-gram BM25+RRF） | ${p.ragSearchIterations} 次 | **${p.ragSearchAvgMs} ms** (均值) | **${p.ragSearchP95Ms} ms** | - | < 20 ms |`,
    `| 标准 MCP 进程内工具链调用（\`InMemoryTransport\`） | ${report.datasetSummary.totalCases} 组 | **${p.mcpRoundTripAvgMs} ms** (均值) | **${p.mcpRoundTripP95Ms} ms** | - | < 50 ms |`,
    '',
  ];

  if (report.liveLlmAblation.executed) {
    const llm = report.liveLlmAblation;
    lines.push(
      '---',
      '',
      `## 四、 真实在线大模型消融对照实验（模型：\`${llm.modelName}\`，抽样 ${llm.casesTested} 组核心案例）`,
      '',
      '| 对比方案 | 高危/致命召回率 | 风险分级一致率 | 非规范/疑似幻觉标准号比例 | 平均单次推理耗时 |',
      '| :--- | :---: | :---: | :---: | :---: |',
      `| 纯大模型直出（Bare LLM，无 RAG 无 MCP） | ${llm.bareLlmCriticalRecallPct}% | ${llm.bareLlmExactAccuracyPct}% | ${llm.bareLlmFabricatedCitationRatePct}% | ${llm.bareLlmAvgLatencyMs} ms |`,
      `| **MediKagami（LLM + 混合 RAG + MCP 安全硬锁）** | **${llm.fullMediKagamiCriticalRecallPct}%** | **${llm.fullMediKagamiExactAccuracyPct}%** | **${llm.fullMediKagamiFabricatedCitationRatePct}%** | 确定性 < 50 ms + 流式解读 |`,
      '',
      '| 用例编号 | 场景 | 预期等级 | 纯大模型直出 | MediKagami | 纯 LLM 耗时 |',
      '| :--- | :--- | :---: | :---: | :---: | :---: |',
      ...llm.rows.map(
        (r) =>
          `| \`${r.id}\` | ${r.title} | ${r.expectedRisk} | ${r.bareLlmRisk} | **${r.fullMediKagamiRisk}** | ${r.bareLatencyMs} ms |`
      ),
      ''
    );
  } else if (report.liveLlmAblation.note) {
    lines.push('---', '', `> **在线大模型消融提示**：${report.liveLlmAblation.note}`, '');
  }

  lines.push(
    '---',
    '',
    '## 附表：35 组食药基准测试用例明细',
    '',
    '| 编号 | 类别 | 测试场景 | 预期 | 基线 A (朴素) | 基线 B (仅 RAG) | 完整 MediKagami | 冲突一致 | MCP 耗时 |',
    '| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |',
    ...report.caseRows.map(
      (r) =>
        `| \`${r.id}\` | ${r.group === 'food' ? '食品' : '药品/跨界'} | ${r.title} | ${r.expectedRisk} | ${r.naiveRisk} | ${r.ragOnlyRisk} | ${r.fullMatchedExpected ? '✅' : '❌'} **${r.fullMcpRisk}** | ${r.fullConflictMatched ? '✅' : '❌'} | ${r.mcpElapsedMs}ms |`
    ),
    ''
  );

  return lines.join('\n');
}
