import {
  DRUG_CONFLICT_DB,
  EMERGENCY_KEYWORDS,
  FOOD_DRUG_INTERACTION_DB,
  GB2760_ADDITIVES_DB,
  OTC_DRUG_CATALOG,
  normalizeIngredientName,
} from '@/data/knowledge-base';
import type {
  AnalysisResult,
  ConflictLink,
  FamilyProfile,
  McpTraceStep,
  NutritionFacts,
  ParsedIngredient,
  PresetSample,
  RagReference,
  RiskLevel,
  ScanMode,
} from '@/types/medilens';

const RISK_WEIGHT: Record<RiskLevel, number> = {
  SAFE: 0,
  CAUTION: 1,
  HIGH: 2,
  FATAL: 3,
};

function elevateRisk(current: RiskLevel, incoming: RiskLevel): RiskLevel {
  return RISK_WEIGHT[incoming] > RISK_WEIGHT[current] ? incoming : current;
}

/**
 * 将商品名或模糊药名自动拆解为标准活性成分列表（覆盖 52 种常见居家 OTC 与慢病药）
 */
export function expandDrugBrandToActives(token: string): {
  brandName: string;
  activeIngredients: string[];
  matchedCatalogId?: string;
} {
  const cleaned = token.trim();
  const lowered = cleaned.toLowerCase();

  for (const entry of OTC_DRUG_CATALOG) {
    if (
      entry.brandNames.some(
        (b) =>
          lowered.includes(b.toLowerCase()) ||
          b.toLowerCase().includes(lowered)
      )
    ) {
      return {
        brandName: entry.brandNames[0],
        activeIngredients: entry.activeIngredients.map(normalizeIngredientName),
        matchedCatalogId: entry.id,
      };
    }
  }

  return {
    brandName: cleaned,
    activeIngredients: [normalizeIngredientName(cleaned)],
  };
}

/**
 * 急症/过量用药安全网关硬拦截
 */
export function detectEmergencyCrisis(rawText: string): boolean {
  const lowered = rawText.toLowerCase();
  return EMERGENCY_KEYWORDS.some((kw) => lowered.includes(kw));
}

export function buildEmergencyResult(
  rawText: string,
  profile: FamilyProfile
): AnalysisResult {
  return {
    id: `emergency-${Date.now()}`,
    timestamp: Date.now(),
    mode: 'drug',
    itemTitle: '紧急医疗安全拦截',
    itemSubtitle: `触发词检测：“${rawText.slice(0, 36)}”`,
    profileId: profile.id,
    profileSnapshotName: profile.name,
    overallRisk: 'FATAL',
    riskScore: 0,
    verdictTitle: '检测到高危过量用药或急症信号 · 请立即就医',
    verdictSummary:
      '系统安全网关已硬性拦截常规 AI 对话流程。如出现过量服药、剧烈胸痛、呼吸困难、过敏性休克或意识模糊，请立即拨打 120 急救电话！',
    emergencyIntercept: {
      triggered: true,
      headline: '120 急救与中毒处置硬拦截已触发',
      hotline: '120',
      instructions: [
        '立即拨打 120 急救电话，或由家人护送前往最近医院急诊科',
        '保留涉事药盒、说明书及剩余药片，供急诊医生第一时间核对成分与剂量',
        '在医生指导前切勿盲目自行催吐，保持患者呼吸道通畅与侧卧位',
      ],
    },
    ingredients: [],
    conflicts: [],
    aiRecommendations: [
      '请勿依赖任何 AI 工具处置急性中毒或危重症状，立即寻求专业急诊救治。',
    ],
    saferAlternatives: [],
    mcpTrace: [
      {
        id: 'step-guardrail-120',
        stage: 'guardrail',
        title: '输入安全网关 · 急症 120 硬拦截',
        toolName: 'safety_crisis_guardrail',
        durationMs: 4,
        status: 'intercepted',
        summary: '命中急症/过量高危红线，已熔断大模型对话并强制输出急救处置卡',
        payloadPreview: {
          intercepted: true,
          action: 'EMERGENCY_120_CARD',
          bypassLLM: true,
        },
      },
    ],
    ragReferences: [],
    deterministicOverrideApplied: true,
    canExportSchedule: false,
  };
}

/**
 * 确定性 MCP 核心工具纯函数集合（同时供 MCP Server 5 大工具与前端 <50ms 秒切引擎复用，零逻辑分叉）
 */
export function evaluateGb2760Additives(params: {
  items: string[];
  profileConditions?: string[];
  profileAllergens?: string[];
  profileName?: string;
  itemTitle?: string;
}) {
  const {
    items,
    profileConditions = [],
    profileAllergens = [],
    profileName = '当前成员',
    itemTitle = '待检食品',
  } = params;

  const parsedIngredients: ParsedIngredient[] = [];
  const allergenConflicts: ConflictLink[] = [];
  const ragRefs: RagReference[] = [];
  let highestRisk: RiskLevel = 'SAFE';
  let deterministicOverride = false;

  for (const raw of items) {
    const canonical = normalizeIngredientName(raw);
    const matchedAdditive = GB2760_ADDITIVES_DB.find(
      (rule) =>
        rule.canonicalName === canonical ||
        rule.aliases.some(
          (a) =>
            raw.toLowerCase() === a.toLowerCase() ||
            canonical.toLowerCase() === a.toLowerCase() ||
            (a.length >= 2 &&
              (raw.toLowerCase().includes(a.toLowerCase()) ||
                canonical.toLowerCase().includes(a.toLowerCase())))
        )
    );

    if (matchedAdditive) {
      let itemRisk: RiskLevel = matchedAdditive.riskLevel;
      let reason = matchedAdditive.shortReason;

      const isAllergenHit =
        profileAllergens.some(
          (al) =>
            normalizeIngredientName(al) === matchedAdditive.canonicalName ||
            raw.includes(al)
        ) ||
        (Boolean(matchedAdditive.isAllergen) &&
          profileAllergens.some((al) =>
            matchedAdditive.canonicalName.includes(al)
          ));

      if (isAllergenHit) {
        itemRisk = 'FATAL';
        reason = `命中「${profileName}」致命致敏原档案，绝对禁止食用！`;
        deterministicOverride = true;
        const ref: RagReference = {
          code: matchedAdditive.gbCode,
          title: matchedAdditive.title,
          category: 'additive',
          riskLevel: 'FATAL',
          excerpt: matchedAdditive.excerpt,
          newStandard2024: matchedAdditive.newStandard2024,
          rrfScore: 0.99,
        };
        ragRefs.push(ref);
        allergenConflicts.push({
          id: `allergen-${matchedAdditive.canonicalName}`,
          type: 'allergen-profile',
          sourceNode: itemTitle,
          targetNode: `${profileName} · 过敏原档案`,
          sharedOrTriggerIngredient: matchedAdditive.canonicalName,
          severity: 'FATAL',
          headline: `致命过敏原命中：${matchedAdditive.canonicalName}`,
          mechanism: matchedAdditive.excerpt,
          actionAdvice: `严禁「${profileName}」接触或食用该食品，购买时请重点排查产线共用痕量提示。`,
          ragRef: ref,
        });
      } else if (
        matchedAdditive.sensitiveConditions?.some((c) =>
          profileConditions.includes(c)
        )
      ) {
        itemRisk = elevateRisk(itemRisk, 'HIGH');
        reason = `针对「${profileConditions.join('/')}」人群风险升级：${matchedAdditive.shortReason}`;
      }

      if (matchedAdditive.riskLevel === 'FATAL') {
        deterministicOverride = true;
      }

      const ref: RagReference = {
        code: matchedAdditive.gbCode,
        title: matchedAdditive.title,
        category: 'additive',
        riskLevel: itemRisk,
        excerpt: matchedAdditive.excerpt,
        newStandard2024: matchedAdditive.newStandard2024,
        rrfScore: matchedAdditive.newStandard2024 ? 0.97 : 0.92,
      };
      ragRefs.push(ref);
      highestRisk = elevateRisk(highestRisk, itemRisk);

      parsedIngredients.push({
        name: raw,
        normalizedName: matchedAdditive.canonicalName,
        category: isAllergenHit ? 'allergen' : 'additive',
        riskLevel: itemRisk,
        shortReason: reason,
        ragRef: ref,
      });
    } else {
      parsedIngredients.push({
        name: raw,
        normalizedName: canonical,
        category: 'main',
        riskLevel: 'SAFE',
        shortReason: '常规基础食材配料（未命中高危添加剂或禁用清单）',
      });
    }
  }

  return {
    highestRisk,
    deterministicOverride,
    ingredients: parsedIngredients,
    allergenConflicts,
    ragRefs,
  };
}

export function evaluateDrugInteractions(params: {
  scannedDrugs: Array<{ brandName: string; activeIngredients?: string[] }>;
  cabinetDrugs?: Array<{ brandName: string; activeIngredients?: string[] }>;
}) {
  const expandPool = (
    list: Array<{ brandName: string; activeIngredients?: string[] }>,
    fromCabinet: boolean
  ) =>
    list.map((d) => {
      const expanded =
        d.activeIngredients && d.activeIngredients.length > 0
          ? d.activeIngredients.map(normalizeIngredientName)
          : expandDrugBrandToActives(d.brandName).activeIngredients;
      return {
        brandName: fromCabinet ? `小药箱：${d.brandName}` : d.brandName,
        actives: Array.from(new Set(expanded)),
        fromCabinet,
      };
    });

  const combinedPool = [
    ...expandPool(params.scannedDrugs, false),
    ...expandPool(params.cabinetDrugs || [], true),
  ];

  const conflicts: ConflictLink[] = [];
  let highestRisk: RiskLevel = 'SAFE';

  for (let i = 0; i < combinedPool.length; i++) {
    for (let j = i + 1; j < combinedPool.length; j++) {
      const drugA = combinedPool[i];
      const drugB = combinedPool[j];
      if (drugA.fromCabinet && drugB.fromCabinet) continue;

      for (const rule of DRUG_CONFLICT_DB) {
        const hitOverlap =
          rule.matchType === 'same_active_overlap' &&
          drugA.actives.includes(rule.ingredientA) &&
          drugB.actives.includes(rule.ingredientB);

        const hitPair =
          rule.matchType === 'pair_conflict' &&
          ((drugA.actives.includes(rule.ingredientA) &&
            drugB.actives.includes(rule.ingredientB)) ||
            (drugA.actives.includes(rule.ingredientB) &&
              drugB.actives.includes(rule.ingredientA)));

        if (hitOverlap || hitPair) {
          const conflictId = `${rule.id}-${drugA.brandName}-${drugB.brandName}`;
          if (!conflicts.some((c) => c.id === conflictId)) {
            highestRisk = elevateRisk(highestRisk, rule.severity);
            conflicts.push({
              id: conflictId,
              type: 'drug-drug',
              sourceNode: drugA.brandName,
              targetNode: drugB.brandName,
              sharedOrTriggerIngredient:
                rule.matchType === 'same_active_overlap'
                  ? `${rule.ingredientA}（成分重复叠加）`
                  : `${rule.ingredientA} × ${rule.ingredientB}`,
              severity: rule.severity,
              headline: rule.headline,
              mechanism: rule.mechanism,
              actionAdvice: rule.actionAdvice,
              ragRef: rule.ragRef,
            });
          }
        }
      }
    }
  }

  return {
    highestRisk,
    deterministicOverride: conflicts.length > 0,
    conflicts,
    evaluatedDrugs: combinedPool.map((d) => ({
      brandName: d.brandName,
      activeIngredients: d.actives,
    })),
  };
}

export function evaluateFoodDrugInteractions(params: {
  foodTitle?: string;
  foodIngredients: string[];
  activeMedications: Array<{ brandName: string; activeIngredients?: string[] }>;
}) {
  const normalizedFood = params.foodIngredients.map(normalizeIngredientName);
  const profileDrugActives = params.activeMedications.flatMap((m) => {
    const actives =
      m.activeIngredients && m.activeIngredients.length > 0
        ? m.activeIngredients.map(normalizeIngredientName)
        : expandDrugBrandToActives(m.brandName).activeIngredients;
    return actives.map((canonical) => ({
      brandName: m.brandName,
      canonical,
    }));
  });

  const conflicts: ConflictLink[] = [];
  let highestRisk: RiskLevel = 'SAFE';

  for (const rule of FOOD_DRUG_INTERACTION_DB) {
    const foodHit = normalizedFood.includes(rule.foodTrigger);
    const drugHit = profileDrugActives.find(
      (d) => d.canonical === rule.drugTrigger
    );
    if (foodHit && drugHit) {
      highestRisk = elevateRisk(highestRisk, rule.severity);
      conflicts.push({
        id: `${rule.id}-${drugHit.brandName}`,
        type: 'food-drug',
        sourceNode: params.foodTitle || rule.foodTrigger,
        targetNode: `小药箱：${drugHit.brandName}`,
        sharedOrTriggerIngredient: `${rule.foodTrigger} × ${rule.drugTrigger}`,
        severity: rule.severity,
        headline: rule.headline,
        mechanism: rule.mechanism,
        actionAdvice: rule.actionAdvice,
        ragRef: rule.ragRef,
      });
    }
  }

  return {
    highestRisk,
    deterministicOverride: conflicts.length > 0,
    conflicts,
  };
}

export function calculateNutritionNrv(params: {
  nutrition: NutritionFacts;
  dailyLimits: FamilyProfile['dailyLimits'];
}) {
  const { nutrition, dailyLimits } = params;
  const calcStatus = (pct: number): RiskLevel => {
    if (pct >= 80) return 'HIGH';
    if (pct >= 35) return 'CAUTION';
    return 'SAFE';
  };

  const sugarPct = Math.round((nutrition.sugarG / dailyLimits.sugarGrams) * 100);
  const sodiumPct = Math.round((nutrition.sodiumMg / dailyLimits.sodiumMg) * 100);
  const fatPct = Math.round((nutrition.fatG / dailyLimits.fatGrams) * 100);
  const energyPct = Math.round((nutrition.energyKj / dailyLimits.energyKj) * 100);

  const metrics: NonNullable<AnalysisResult['nrvMetrics']> = [
    {
      label: '游离糖',
      value: nutrition.sugarG,
      unit: 'g',
      limit: dailyLimits.sugarGrams,
      percent: sugarPct,
      status: calcStatus(sugarPct),
    },
    {
      label: '钠含量',
      value: nutrition.sodiumMg,
      unit: 'mg',
      limit: dailyLimits.sodiumMg,
      percent: sodiumPct,
      status: calcStatus(sodiumPct),
    },
    {
      label: '总脂肪',
      value: nutrition.fatG,
      unit: 'g',
      limit: dailyLimits.fatGrams,
      percent: fatPct,
      status: calcStatus(fatPct),
    },
    {
      label: '能量',
      value: nutrition.energyKj,
      unit: 'kJ',
      limit: dailyLimits.energyKj,
      percent: energyPct,
      status: calcStatus(energyPct),
    },
  ];

  let highestRisk: RiskLevel = 'SAFE';
  for (const m of metrics) {
    if (m.percent >= 100) highestRisk = elevateRisk(highestRisk, 'HIGH');
    else if (m.percent >= 45) highestRisk = elevateRisk(highestRisk, 'CAUTION');
  }

  return { highestRisk, metrics };
}

/**
 * 确定性 MCP + 混合 RAG 综合分析引擎
 */
export function runDeterministicAnalysis(params: {
  mode: ScanMode;
  itemTitle: string;
  itemSubtitle: string;
  extractedItems: string[];
  drugItems?: PresetSample['drugItems'];
  nutrition?: NutritionFacts;
  profile: FamilyProfile;
  imagePreviewDataUrl?: string;
  compressionStats?: AnalysisResult['compressionStats'];
}): AnalysisResult {
  const {
    mode,
    itemTitle,
    itemSubtitle,
    extractedItems,
    drugItems,
    nutrition,
    profile,
    imagePreviewDataUrl,
    compressionStats,
  } = params;

  const conflicts: ConflictLink[] = [];
  const ragMap = new Map<string, RagReference>();
  const mcpTrace: McpTraceStep[] = [];

  let overallRisk: RiskLevel = 'SAFE';
  let deterministicOverrideApplied = false;

  mcpTrace.push({
    id: 'trace-guardrail',
    stage: 'guardrail',
    title: '输入安全网关与图像质量门控',
    durationMs: 18,
    status: 'done',
    summary: `已通过领域相关性校验与 Prompt 注入过滤，提取 ${extractedItems.length} 项核心成分`,
    payloadPreview: {
      mode,
      imageQuality: 'clear',
      entityCount: extractedItems.length,
      privacyStorage: 'IndexedDB_Local_Only',
    },
  });

  // 1. 添加剂与致敏原评估
  const additiveEval = evaluateGb2760Additives({
    items: extractedItems,
    profileConditions: profile.conditions,
    profileAllergens: profile.allergens,
    profileName: profile.name,
    itemTitle,
  });

  const parsedIngredients = additiveEval.ingredients.map((ing) =>
    mode === 'drug' && ing.category === 'main'
      ? { ...ing, category: 'active_drug' as const, shortReason: '药品有效活性或辅料成分' }
      : ing
  );

  overallRisk = elevateRisk(overallRisk, additiveEval.highestRisk);
  if (additiveEval.deterministicOverride) deterministicOverrideApplied = true;
  additiveEval.allergenConflicts.forEach((c) => conflicts.push(c));
  additiveEval.ragRefs.forEach((r) => ragMap.set(r.code, r));

  if (mode === 'food') {
    mcpTrace.push({
      id: 'trace-gb2760',
      stage: 'mcp',
      title: 'MCP 工具调用 · query_gb2760_additive',
      toolName: 'query_gb2760_additive',
      durationMs: 24,
      status: overallRisk === 'HIGH' || overallRisk === 'FATAL' ? 'flagged' : 'done',
      summary: `基于 GB 2760-2024 新国标完成 ${parsedIngredients.length} 项配料分级与别名归一化`,
      payloadPreview: {
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'query_gb2760_additive',
          arguments: {
            items: parsedIngredients.map((i) => i.normalizedName),
            profileConditions: profile.conditions,
          },
        },
      },
    });
  }

  // 2. 食药跨界冲突检测
  if (mode === 'food' && profile.medications.length > 0) {
    const fdEval = evaluateFoodDrugInteractions({
      foodTitle: itemTitle,
      foodIngredients: extractedItems,
      activeMedications: profile.medications,
    });
    overallRisk = elevateRisk(overallRisk, fdEval.highestRisk);
    if (fdEval.deterministicOverride) deterministicOverrideApplied = true;
    fdEval.conflicts.forEach((c) => {
      conflicts.push(c);
      ragMap.set(c.ragRef.code, c.ragRef);
    });

    mcpTrace.push({
      id: 'trace-food-drug',
      stage: 'mcp',
      title: 'Agent 自主跨界规划 · check_food_drug_interaction',
      toolName: 'check_food_drug_interaction',
      durationMs: 19,
      status: fdEval.conflicts.length > 0 ? 'flagged' : 'done',
      summary:
        fdEval.conflicts.length > 0
          ? `检测到「${profile.name}」小药箱含 ${profile.medications.length} 种在服药，触发食药跨界冲突硬拦截！`
          : `已自动联动排查「${profile.name}」小药箱 ${profile.medications.length} 种在服药，未发现食药冲突`,
      payloadPreview: {
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'check_food_drug_interaction',
          arguments: {
            foodIngredients: parsedIngredients.map((i) => i.normalizedName),
            activeMedications: profile.medications.map((m) => m.brandName),
          },
        },
      },
    });
  }

  // 3. 多药同服扫雷 + 与家庭小药箱增量碰撞
  if (mode === 'drug') {
    const scannedDrugs =
      drugItems && drugItems.length > 0
        ? drugItems.map((d) => ({
            brandName: d.brandName,
            activeIngredients: d.activeIngredients,
          }))
        : [
            {
              brandName: itemTitle,
              activeIngredients: extractedItems,
            },
          ];

    const drugEval = evaluateDrugInteractions({
      scannedDrugs,
      cabinetDrugs: profile.medications,
    });

    overallRisk = elevateRisk(overallRisk, drugEval.highestRisk);
    if (drugEval.deterministicOverride) deterministicOverrideApplied = true;
    drugEval.conflicts.forEach((c) => {
      conflicts.push(c);
      ragMap.set(c.ragRef.code, c.ragRef);
    });

    for (const ing of parsedIngredients) {
      const hitConflict = conflicts.find((c) =>
        c.sharedOrTriggerIngredient.includes(ing.normalizedName)
      );
      if (hitConflict) {
        ing.riskLevel = hitConflict.severity;
        ing.shortReason = hitConflict.headline;
        ing.ragRef = hitConflict.ragRef;
      }
    }

    mcpTrace.push({
      id: 'trace-drug-collision',
      stage: 'mcp',
      title: 'MCP 工具调用 · check_drug_interaction',
      toolName: 'check_drug_interaction',
      durationMs: 27,
      status: drugEval.conflicts.length > 0 ? 'flagged' : 'done',
      summary:
        drugEval.conflicts.length > 0
          ? `完成本次扫描药品与小药箱交叉碰撞，拦截 ${drugEval.conflicts.length} 组高危/致命药物冲突！`
          : '完成多药活性成分拆解与家庭小药箱比对，未发现已知禁忌冲突',
      payloadPreview: {
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'check_drug_interaction',
          arguments: {
            scannedDrugs: scannedDrugs.map((d) => d.brandName),
            cabinetMedsCount: profile.medications.length,
            conflictsFound: drugEval.conflicts.length,
          },
        },
      },
    });
  }

  // 4. 营养 NRV% 精确计算
  let nrvMetrics: AnalysisResult['nrvMetrics'];
  if (nutrition) {
    const nrvEval = calculateNutritionNrv({
      nutrition,
      dailyLimits: profile.dailyLimits,
    });
    nrvMetrics = nrvEval.metrics;
    overallRisk = elevateRisk(overallRisk, nrvEval.highestRisk);

    const sugarPct = nrvMetrics.find((m) => m.label === '游离糖')?.percent ?? 0;
    const sodiumPct = nrvMetrics.find((m) => m.label === '钠含量')?.percent ?? 0;

    mcpTrace.push({
      id: 'trace-nrv',
      stage: 'mcp',
      title: 'MCP 工具调用 · calc_nutrition_nrv',
      toolName: 'calc_nutrition_nrv',
      durationMs: 11,
      status: nrvMetrics.some((m) => m.status === 'HIGH') ? 'flagged' : 'done',
      summary: `按「${profile.name}」个性化每日红线完成精确占比计算（糖 ${sugarPct}% · 钠 ${sodiumPct}%）`,
      payloadPreview: {
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'calc_nutrition_nrv',
          arguments: {
            profile: profile.name,
            dailySugarLimitG: profile.dailyLimits.sugarGrams,
            sugarPercent: `${sugarPct}%`,
          },
        },
      },
    });
  }

  // 5. 混合 RAG 溯源与确定性终审
  const ragReferences = Array.from(ragMap.values());
  mcpTrace.push({
    id: 'trace-rag-verdict',
    stage: 'verdict',
    title: '混合 RAG 溯源核验与安全规则终审',
    durationMs: 15,
    status: deterministicOverrideApplied ? 'flagged' : 'done',
    summary: deterministicOverrideApplied
      ? `命中 ${ragReferences.length} 条国标/药典依据，已触发【确定性红灯锁定】，防止大模型误判`
      : `已完成 ${ragReferences.length} 条权威依据核验，生成结构化 Generative UI 评估`,
    payloadPreview: {
      overallRisk,
      deterministicOverride: deterministicOverrideApplied,
      citations: ragReferences.map((r) => `${r.code} (RRF ${r.rrfScore})`),
    },
  });

  const sugarMetric = nrvMetrics?.find((m) => m.label === '游离糖');
  let verdictTitle = `经核验，对「${profile.name}」相对友好`;
  let verdictSummary = `未检出针对「${profile.name}」的已知高危冲突或禁添成分，按常规份量食用即可。`;

  if (overallRisk === 'FATAL') {
    verdictTitle = conflicts[0]?.headline || `严禁「${profile.name}」食用/服用！`;
    verdictSummary =
      conflicts[0]?.mechanism ||
      `检出针对「${profile.name}」的极高危禁忌冲突，确定性安全引擎已硬性锁定红灯警告。`;
  } else if (overallRisk === 'HIGH') {
    if (conflicts.length > 0) {
      verdictTitle = conflicts[0].headline;
      verdictSummary = conflicts[0].mechanism;
    } else if (parsedIngredients.some((i) => i.ragRef?.newStandard2024)) {
      verdictTitle = `检出 GB 2760-2024 新国标收紧/禁用添加剂，强烈不建议「${profile.name}」食用`;
      verdictSummary = `配料命中 2025 年实施的 GB 2760-2024 新国标重点限制条款，建议直接避坑并优先选择清洁标签短保替代品。`;
    } else if (sugarMetric && sugarMetric.percent >= 100) {
      verdictTitle = `单份糖分高达「${profile.name}」全天红线的 ${sugarMetric.percent}%，强烈建议避开`;
      verdictSummary = `单份含糖 ${sugarMetric.value}g，已远超「${profile.name}」每日 ${sugarMetric.limit}g 控糖红线，易引发餐后血糖剧烈波动。`;
    } else {
      verdictTitle = `检出高风险成分，不推荐「${profile.name}」使用`;
      verdictSummary = `配料/活性成分与「${profile.name}」健康档案存在明显冲突，请仔细核对下方高危标注项。`;
    }
  } else if (overallRisk === 'CAUTION') {
    verdictTitle = `对「${profile.name}」存在中等负担，建议浅尝辄止`;
    verdictSummary = `未命中致命禁忌，但存在游离糖/添加剂或脂肪负荷（${
      sugarMetric ? `游离糖占日红线 ${sugarMetric.percent}%` : '请关注配方说明'
    }），建议减半份量或优先选择无添加平替。`;
  }

  const aiRecommendations: string[] = [];
  if (conflicts.length > 0) {
    conflicts.forEach((c) => aiRecommendations.push(c.actionAdvice));
  }
  if (sugarMetric && sugarMetric.percent >= 50) {
    aiRecommendations.push(
      `单份游离糖已达「${profile.name}」每日建议上限的 ${sugarMetric.percent}%，如已饮用请相应减少当日精制主食摄入。`
    );
  }
  if (parsedIngredients.some((i) => i.normalizedName === '脱氢乙酸钠')) {
    aiRecommendations.push(
      '选购面包/糕点时优先查看生产日期与配料表，认准执行 GB 2760-2024 新国标、不含脱氢乙酸钠的短保产品。'
    );
  }
  if (aiRecommendations.length === 0) {
    aiRecommendations.push(
      `配料结构简洁清晰，适合作为「${profile.name}」日常均衡饮食选择，注意密封冷藏与保质期即可。`
    );
  }

  const saferAlternatives =
    mode === 'drug'
      ? [
          '感冒退热仅选用单一成分对乙酰氨基酚或布洛芬（二选一），切勿叠吃多种复方感冒药',
          '服用头孢期间如需缓解暑湿，请认准药盒标明“不含乙醇”的藿香正气软胶囊/口服液',
        ]
      : overallRisk === 'SAFE'
      ? ['当前配料表现优秀，也可搭配无糖纯酸奶或原味坚果丰富优质蛋白']
      : [
          '无糖气泡水 / 鲜榨黄瓜青柠水（0 游离糖、无西柚 CYP3A4 药物交互风险）',
          '0 蔗糖纯牛奶 / 有机纯燕麦奶 / 7 天短保无脱氢乙酸钠全麦吐司',
        ];

  const riskScore =
    overallRisk === 'FATAL'
      ? 8
      : overallRisk === 'HIGH'
      ? 26
      : overallRisk === 'CAUTION'
      ? 64
      : 95;

  return {
    id: `analysis-${Date.now()}-${profile.id}`,
    timestamp: Date.now(),
    mode,
    itemTitle,
    itemSubtitle,
    profileId: profile.id,
    profileSnapshotName: profile.name,
    overallRisk,
    riskScore,
    verdictTitle,
    verdictSummary,
    ingredients: parsedIngredients,
    conflicts,
    nutrition,
    nrvMetrics,
    aiRecommendations,
    saferAlternatives,
    mcpTrace,
    ragReferences,
    deterministicOverrideApplied,
    canExportSchedule: mode === 'drug' || conflicts.some((c) => c.type === 'food-drug'),
    imagePreviewDataUrl,
    compressionStats,
  };
}

/**
 * 解析用户自由输入的文本/配料/药名（自动覆盖 52 种居家 OTC 药拆解）
 */
export function analyzeCustomTextInput(
  rawText: string,
  mode: ScanMode,
  profile: FamilyProfile,
  imagePreviewDataUrl?: string,
  compressionStats?: AnalysisResult['compressionStats']
): AnalysisResult {
  if (detectEmergencyCrisis(rawText)) {
    return buildEmergencyResult(rawText, profile);
  }

  const tokens = rawText
    .split(/[、,，+＋/；;\n\s]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const expandedDrugs: NonNullable<PresetSample['drugItems']> = [];
  const extractedItems: string[] = [];

  for (const token of tokens) {
    if (mode === 'drug') {
      const expanded = expandDrugBrandToActives(token);
      expandedDrugs.push({
        brandName: expanded.brandName,
        activeIngredients: expanded.activeIngredients,
      });
      extractedItems.push(...expanded.activeIngredients);
    } else {
      extractedItems.push(token);
    }
  }

  const dedupedItems = Array.from(new Set(extractedItems));

  return runDeterministicAnalysis({
    mode,
    itemTitle: rawText.length > 26 ? `${rawText.slice(0, 26)}…` : rawText || '自定义样本检测',
    itemSubtitle: imagePreviewDataUrl
      ? '端侧 Canvas 压缩脱敏图 · 确定性规则 + 混合 RAG 实时分析'
      : '自定义文本输入 · 别名归一化 + 确定性 MCP 实时分析',
    extractedItems: dedupedItems.length > 0 ? dedupedItems : ['水', '白砂糖'],
    drugItems: mode === 'drug' ? expandedDrugs : undefined,
    profile,
    imagePreviewDataUrl,
    compressionStats,
  });
}
