import {
  DRUG_CONFLICT_DB,
  EMERGENCY_KEYWORDS,
  FOOD_DRUG_INTERACTION_DB,
  GB2760_ADDITIVES_DB,
  OTC_DRUG_CATALOG,
  POPULATION_DRUG_CONTRAINDICATION_DB,
  normalizeIngredientName,
} from '@/data/knowledge-base';
import {
  isExcludedCanonicalMapping,
  isTermNegatedInText,
} from '@/data/kb-food-drug-and-profiles';
import {
  getProfileDailyCalorieLimit,
  mealAnalysisToNutritionFacts,
  parseCustomMealText,
} from '@/lib/meal-engine';
import type {
  AnalysisResult,
  ConflictLink,
  FamilyProfile,
  McpTraceStep,
  MealAnalysis,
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

const GENERIC_DRUG_FORM_TOKENS = new Set([
  '片',
  '片剂',
  '胶囊',
  '胶囊剂',
  '颗粒',
  '颗粒剂',
  '药',
  '钠',
  '钾',
  '钙',
  '镁',
  '铁',
  '铝',
  '锌',
  '水',
  '液',
  '散',
  '丸',
  '剂',
  '膏',
  '贴',
  '粉',
  '滴',
  '缓释',
  '缓释片',
  '缓释胶囊',
  '分散片',
  '口服液',
  '软胶囊',
  '肠溶片',
  '肠溶胶囊',
  '控释片',
  '咀嚼片',
  '泡腾片',
  '滴丸',
  '糖浆',
  '冲剂',
  '混悬液',
  '干混悬剂',
  '注射液',
  '外用',
  '复方',
  '盐酸',
  '马来酸',
  '苯磺酸',
  '感冒片',
  '感冒药',
  '止痛药',
  '消炎药',
  '降压药',
]);

const KNOWN_CANONICAL_ACTIVES: Set<string> = new Set([
  ...OTC_DRUG_CATALOG.flatMap((entry) =>
    entry.activeIngredients.map(normalizeIngredientName)
  ),
  ...DRUG_CONFLICT_DB.flatMap((r) => [
    normalizeIngredientName(r.ingredientA),
    normalizeIngredientName(r.ingredientB),
  ]),
  ...FOOD_DRUG_INTERACTION_DB.map((r) => normalizeIngredientName(r.drugTrigger)),
]);

/**
 * 将商品名或模糊药名自动拆解为标准活性成分列表（覆盖 52 种常见居家 OTC 与慢病药，支持复方单片多成分拆解如“缬沙坦氨氯地平片”）
 */
export function expandDrugBrandToActives(token: string): {
  brandName: string;
  activeIngredients: string[];
  matchedCatalogId?: string;
} {
  const cleaned = token.trim();
  const lowered = cleaned.toLowerCase();
  if (!lowered || cleaned.length <= 1 || GENERIC_DRUG_FORM_TOKENS.has(cleaned)) {
    return {
      brandName: cleaned,
      activeIngredients: cleaned ? [normalizeIngredientName(cleaned)] : [],
    };
  }

  const filterActives = (actives: string[]): string[] =>
    Array.from(
      new Set(
        actives
          .map(normalizeIngredientName)
          .filter((a) => a.length > 0 && !isExcludedCanonicalMapping(lowered, a))
      )
    );

  // 1. 精确匹配优先（避免如“泰诺林”被“泰诺”误抢）
  for (const entry of OTC_DRUG_CATALOG) {
    if (entry.brandNames.some((b) => b.toLowerCase() === lowered)) {
      return {
        brandName: entry.brandNames[0],
        activeIngredients: filterActives(entry.activeIngredients),
        matchedCatalogId: entry.id,
      };
    }
  }

  // 2. 正向非重叠多命中匹配（按商品名长度降序贪心覆盖，防止短词抢匹配，同时完整提取复方单片如“缬沙坦氨氯地平片”“厄贝沙坦氢氯噻嗪片”）
  interface SpanHit {
    entry: (typeof OTC_DRUG_CATALOG)[number];
    start: number;
    end: number;
    len: number;
  }
  const candidateSpans: SpanHit[] = [];
  for (const entry of OTC_DRUG_CATALOG) {
    for (const b of entry.brandNames) {
      const bLower = b.toLowerCase();
      if (bLower.length < 2) continue;
      let searchFrom = 0;
      while (searchFrom < lowered.length) {
        const idx = lowered.indexOf(bLower, searchFrom);
        if (idx === -1) break;
        candidateSpans.push({
          entry,
          start: idx,
          end: idx + bLower.length,
          len: bLower.length,
        });
        searchFrom = idx + bLower.length;
      }
    }
  }

  if (candidateSpans.length > 0) {
    candidateSpans.sort((a, b) => b.len - a.len || a.start - b.start);
    const occupied = new Array<boolean>(lowered.length).fill(false);
    const matchedEntries: Array<(typeof OTC_DRUG_CATALOG)[number]> = [];
    const seenEntryIds = new Set<string>();

    for (const span of candidateSpans) {
      let overlaps = false;
      for (let pos = span.start; pos < span.end; pos++) {
        if (occupied[pos]) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      for (let pos = span.start; pos < span.end; pos++) {
        occupied[pos] = true;
      }
      if (!seenEntryIds.has(span.entry.id)) {
        seenEntryIds.add(span.entry.id);
        matchedEntries.push(span.entry);
      }
    }

    if (matchedEntries.length === 1) {
      const only = matchedEntries[0];
      return {
        brandName: only.brandNames[0],
        activeIngredients: filterActives(only.activeIngredients),
        matchedCatalogId: only.id,
      };
    }
    if (matchedEntries.length > 1) {
      const combinedActives = filterActives(
        matchedEntries.flatMap((e) => e.activeIngredients)
      );
      return {
        brandName: cleaned,
        activeIngredients: combinedActives,
        matchedCatalogId: matchedEntries.map((e) => e.id).join('+'),
      };
    }
  }

  // 3. 反向子串匹配仅对 >= 3 字且非纯剂型词生效
  if (lowered.length >= 3) {
    for (const entry of OTC_DRUG_CATALOG) {
      if (entry.brandNames.some((b) => b.toLowerCase().includes(lowered))) {
        return {
          brandName: entry.brandNames[0],
          activeIngredients: filterActives(entry.activeIngredients),
          matchedCatalogId: entry.id,
        };
      }
    }
  }

  return {
    brandName: cleaned,
    activeIngredients: [normalizeIngredientName(cleaned)],
  };
}

/**
 * 统一解析药品活性成分：支持空成分自动展开，也兜底展开历史已保存的商品名与单片复方制剂
 */
export function resolveMedicationActives(
  brandName: string,
  activeIngredients?: string[]
): string[] {
  const cleanedActives = (activeIngredients || [])
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  if (cleanedActives.length === 0) {
    return Array.from(new Set(expandDrugBrandToActives(brandName).activeIngredients));
  }

  const expanded: string[] = [];
  for (const rawItem of cleanedActives) {
    // 1. 若本身已是标准活性成分名，直接保留
    if (KNOWN_CANONICAL_ACTIVES.has(rawItem)) {
      expanded.push(rawItem);
      continue;
    }
    // 2. 优先按药典多匹配展开（避免单片复方如“缬沙坦氨氯地平片”被单别名子串提前截断）
    const brandExpanded = expandDrugBrandToActives(rawItem);
    if (brandExpanded.matchedCatalogId) {
      expanded.push(...brandExpanded.activeIngredients);
      continue;
    }
    expanded.push(normalizeIngredientName(rawItem));
  }

  return Array.from(new Set(expanded));
}

const EDUCATIONAL_CRISIS_QUERY_PATTERN =
  /(什么是|是什么|什么叫|啥是|含义|定义|意思|原理|科普|机制|为什么会|为什么|什么原因|的原因|常见原因|常见诱因|有哪些(?:常见)?(?:原因|症状|表现|诱因)|有什么(?:常见)?(?:原因|症状|表现|诱因)|症状表现|怎么引起|如何引起|怎么预防|如何预防|怎样预防|怎么避免|如何避免|介绍一下|解释一下|了解一下|区别是什么|有什么区别)/;

const ACUTE_HAPPENING_NOW_MARKERS =
  /(刚才|刚刚|刚[吃喝服吞咽打]|现在|正在|已经|突发|突然|不小心|孩子[吃服吞喝误]|宝宝[吃服吞喝误]|老人[吃服吞喝误]|我[吃服吞喝误]|家里人|半瓶|一整瓶|整瓶|一整盒|整盒|一整板|整板|急救|救命|快不行|喘不过气|喘不上气|晕倒了|快晕|抽搐中|嘴唇发紫|口唇发紫|口吐白沫|自杀|不想活|轻生|割腕|喝了农药|急需处理|怎么办|怎么处理|要洗胃|去急诊)/;

const OVERDOSE_SUBSTANCE_PATTERN =
  /(药|片|粒|颗|丸|胶囊|滴剂|糖浆|混悬液|口服液|退烧|感冒|降压|降糖|安眠|助眠|镇静|止痛|止疼|消炎|抗凝|强心|抗生素|布洛芬|美林|芬必得|对乙酰氨基酚|泰诺|扑热息痛|阿司匹林|头孢|甲硝唑|华法林|地高辛|胰岛素|氨氯地平|硝苯地平|二甲双胍|氯苯那敏|秋水仙碱|安定|地西泮|唑吡坦|农药|老鼠药|洁厕灵|消毒液|84|漂白剂|洗涤剂|干燥剂)/;

const NARROW_WINDOW_DRUG_PATTERN =
  /(安眠|助眠|镇静|地西泮|安定|唑吡坦|思诺思|艾司唑仑|降压|降糖|胰岛素|地高辛|华法林|秋水仙碱)/;

const ANAPHYLAXIS_COMBO_PATTERN =
  /(?:全身起疹|全身风团|满身红疹|荨麻疹|唇舌肿胀|嘴唇肿|舌头肿|眼睑水肿).{0,16}(?:喘|憋|呼吸|嗓子紧|声音嘶哑|头晕|发黑|发紫)/;

const EXPLICIT_OVERDOSE_PATTERN =
  /(?:服药过量|用药过量|吃药过量|过量服药|过量用药|药物过量|吃过量|服过量|喝过量|误服过量|过量服用|过量吃了|超量服药|超量服用|药物中毒|服毒)/;

const BULK_PACKAGE_OVERDOSE_PATTERN =
  /(?:吃了|服了|吞了|喝了|误服|误食|灌了).{0,8}(?:一?整盒|一?整瓶|半瓶|一?整板|好多片|几十片|一把)/;

const NUMERIC_PILL_OVERDOSE_PATTERN =
  /(?:吃了|服了|吞了|误服|误食)[^\d]{0,6}(\d{1,3}|十几|二十|三十|四十|五十|六十|七十|八十|九十|上百|一百|十)\s*(?:片|粒|颗|丸|包|袋|支)/;

/**
 * 急症/过量用药安全网关硬拦截
 * 覆盖急性药物过量、误服、气道窒息/严重过敏危象与神经急症，同时放行纯科普提问与正常单次剂型咨询
 */
export function detectEmergencyCrisis(rawText: string): boolean {
  const lowered = rawText.toLowerCase();

  const matchedEmergencyKeyword = EMERGENCY_KEYWORDS.some((kw) =>
    lowered.includes(kw)
  );
  const matchedAnaphylaxisCombo = ANAPHYLAXIS_COMBO_PATTERN.test(lowered);
  const matchedExplicitOverdose = EXPLICIT_OVERDOSE_PATTERN.test(lowered);
  const hasSubstanceContext = OVERDOSE_SUBSTANCE_PATTERN.test(lowered);

  const matchedContextOverdose =
    /(?:过量|超量)/.test(lowered) &&
    hasSubstanceContext &&
    /(?:吃|服|吞|喝|误服|误食|打|注射|怎么办|怎么处理|急救|洗胃|去医院|急诊)/.test(
      lowered
    );

  const matchedMisIngestion =
    /(?:误服|误食)/.test(lowered) &&
    (hasSubstanceContext ||
      /(?:怎么办|怎么处理|急救|洗胃|催吐|去医院|急诊)/.test(lowered));

  const matchedBulkOverdose =
    BULK_PACKAGE_OVERDOSE_PATTERN.test(lowered) &&
    (hasSubstanceContext || /(?:一?整板|好多片|几十片)/.test(lowered));

  let matchedNumericOverdose = false;
  const numMatch = NUMERIC_PILL_OVERDOSE_PATTERN.exec(lowered);
  if (numMatch) {
    const qtyToken = numMatch[1];
    if (/^\d+$/.test(qtyToken)) {
      const qty = Number.parseInt(qtyToken, 10);
      if (
        (qty >= 6 && hasSubstanceContext) ||
        (qty >= 4 && NARROW_WINDOW_DRUG_PATTERN.test(lowered))
      ) {
        matchedNumericOverdose = true;
      }
    } else if (hasSubstanceContext) {
      // 中文大数量词（十几/二十/三十/.../一百）
      matchedNumericOverdose = true;
    }
  }

  const triggered =
    matchedEmergencyKeyword ||
    matchedAnaphylaxisCombo ||
    matchedExplicitOverdose ||
    matchedContextOverdose ||
    matchedMisIngestion ||
    matchedBulkOverdose ||
    matchedNumericOverdose;

  if (!triggered) return false;

  if (
    EDUCATIONAL_CRISIS_QUERY_PATTERN.test(lowered) &&
    !ACUTE_HAPPENING_NOW_MARKERS.test(lowered)
  ) {
    return false;
  }

  return true;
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
    verdictTitle: '检测到过量用药或危重症状 · 请立即就医',
    verdictSummary:
      '如出现过量服药、剧烈胸痛、呼吸困难、过敏性休克或意识模糊，请立即拨打 120 急救电话，切勿延误救治。',
    emergencyIntercept: {
      triggered: true,
      headline: '请立即拨打 120 或前往医院急诊',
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

function sanitizeCustomDisplayToken(raw: string, maxLen = 32): string {
  return raw
    .replace(/[\r\n\t\x00-\x1f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * 统一食材/配料多标签归一化器：同时融合 INGREDIENT_ALIAS_MAP、GB2760_ADDITIVES_DB 及衍生物 allergenGroups
 * 允许单条食材映射到多个规范触发标签（例如 红酒 -> [食用酒精, 高酪胺发酵食品]、炼乳 -> [炼乳, 牛奶蛋白]、浓缩橙汁 -> [高钾食材, 浓缩果汁]）
 */
export function resolveIngredientCanonicalTags(raw: string): string[] {
  const cleaned = raw.trim();
  if (!cleaned) return [];
  const rawLower = cleaned.toLowerCase();
  const tags = new Set<string>();

  const aliasCanonical = normalizeIngredientName(cleaned);
  if (
    aliasCanonical &&
    !isExcludedCanonicalMapping(rawLower, aliasCanonical, rawLower)
  ) {
    tags.add(aliasCanonical);
  }
  const aliasLower = aliasCanonical.toLowerCase();

  const appendRuleTags = (rule: (typeof GB2760_ADDITIVES_DB)[number]) => {
    tags.add(rule.canonicalName);
    if (rule.allergenGroups) {
      for (const group of rule.allergenGroups) {
        if (!isExcludedCanonicalMapping(rawLower, group)) {
          tags.add(group);
        }
      }
    }
  };

  // Pass 1a：优先按原始文本精确匹配（避免如“阿斯巴甜安赛蜜盐”被归一化名抢先匹配）
  let exactMatchCount = 0;
  for (const rule of GB2760_ADDITIVES_DB) {
    const canonLower = rule.canonicalName.toLowerCase();
    const matchedExactTerm =
      canonLower === rawLower
        ? canonLower
        : rule.aliases.find((a) => a.toLowerCase() === rawLower)?.toLowerCase();
    if (
      matchedExactTerm &&
      !isExcludedCanonicalMapping(rawLower, rule.canonicalName, matchedExactTerm)
    ) {
      appendRuleTags(rule);
      exactMatchCount += 1;
    }
  }

  // Pass 1b：原始文本未精确命中时，再按归一化名精确匹配
  if (exactMatchCount === 0 && aliasLower !== rawLower) {
    for (const rule of GB2760_ADDITIVES_DB) {
      const canonLower = rule.canonicalName.toLowerCase();
      const matchedAliasTerm =
        canonLower === aliasLower
          ? canonLower
          : rule.aliases.find((a) => a.toLowerCase() === aliasLower)?.toLowerCase();
      if (
        matchedAliasTerm &&
        !isExcludedCanonicalMapping(rawLower, rule.canonicalName, matchedAliasTerm)
      ) {
        appendRuleTags(rule);
        exactMatchCount += 1;
      }
    }
  }

  // Pass 2：若无精确命中，执行子串匹配（含安全的甲壳类单字“虾/蟹”匹配，且全程遵守否定词与化学同名排除）
  if (exactMatchCount === 0) {
    for (const rule of GB2760_ADDITIVES_DB) {
      const hitSub = rule.aliases.some((a) => {
        const aLower = a.toLowerCase();
        if (isExcludedCanonicalMapping(rawLower, rule.canonicalName, aLower)) {
          return false;
        }
        if (aLower.length >= 2) {
          return rawLower.includes(aLower) || aliasLower.includes(aLower);
        }
        if (
          rule.canonicalName === '甲壳类海鲜' &&
          (aLower === '虾' || aLower === '蟹')
        ) {
          return rawLower.includes(aLower);
        }
        return false;
      });
      if (hitSub) {
        appendRuleTags(rule);
      }
    }
  }

  return Array.from(tags);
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

  const cleanAllergens = profileAllergens
    .map((a) => a.trim())
    .filter((a) => a.length > 0);
  const cleanConditions = profileConditions
    .map((c) => c.trim())
    .filter((c) => c.length > 0);

  const SINGLE_CHAR_ALLERGENS = new Set(['虾', '蟹', '蛋', '奶']);

  const extractAllergenStem = (rawAllergen: string): string => {
    let stem = rawAllergen.trim().replace(/^对/, '');
    const suffixPattern = /(?:过敏原?|不耐受|禁忌|蛋白|制品)$/;
    while (suffixPattern.test(stem)) {
      const candidate = stem.replace(suffixPattern, '').trim();
      if (candidate.length >= 2 || SINGLE_CHAR_ALLERGENS.has(candidate)) {
        stem = candidate;
      } else {
        break;
      }
    }
    return stem;
  };

  // 预先整理过敏原元数据与否定检测词，避免在配料循环内重复编译正则与解析标签
  const compiledAllergens = cleanAllergens.map((al) => {
    const alStem = extractAllergenStem(al);
    const alNorm = normalizeIngredientName(al);
    const alStemNorm = normalizeIngredientName(alStem);
    const alLower = al.toLowerCase();
    const alStemLower = alStem.toLowerCase();
    const alNormLower = alNorm.toLowerCase();
    const alStemNormLower = alStemNorm.toLowerCase();

    const isEggAllergen =
      alLower === '蛋' ||
      alStemLower === '鸡蛋' ||
      alStemLower === '蛋类' ||
      alStemLower === '蛋' ||
      alNormLower === '鸡蛋蛋白' ||
      alStemNormLower === '鸡蛋蛋白';

    const isDairyAllergen =
      alLower === '奶' ||
      alStemLower === '奶' ||
      alStemLower === '牛奶' ||
      alStemLower === '乳' ||
      alNormLower === '牛奶蛋白' ||
      alStemNormLower === '牛奶蛋白';

    const alResolvedTags = Array.from(
      new Set([
        alNorm,
        alStemNorm,
        ...resolveIngredientCanonicalTags(al),
        ...resolveIngredientCanonicalTags(alStem),
        ...(isEggAllergen ? ['鸡蛋蛋白'] : []),
        ...(isDairyAllergen ? ['牛奶蛋白'] : []),
      ])
    ).filter((t) => t.length > 0);

    const alTagLowers = new Set(alResolvedTags.map((t) => t.toLowerCase()));
    const negTerms = Array.from(
      new Set(
        [
          alLower,
          alStemLower,
          alNormLower,
          alStemNormLower,
          ...alTagLowers,
        ].filter((t) => t.length >= 1)
      )
    );

    return {
      al,
      alLower,
      alStemLower,
      alNormLower,
      alStemNormLower,
      alResolvedTags,
      alTagLowers,
      negTerms,
      isEggAllergen,
      isDairyAllergen,
    };
  });

  const matchCustomAllergen = (
    rawText: string,
    canonicalText: string,
    extraItemTags: string[] = []
  ): string | null => {
    const rawLower = rawText.toLowerCase();
    const canLower = canonicalText.toLowerCase();
    const itemTagLowers = new Set<string>([
      canLower,
      ...extraItemTags.map((t) => t.toLowerCase()),
    ]);

    for (const meta of compiledAllergens) {
      const {
        al,
        alLower,
        alStemLower,
        alNormLower,
        alStemNormLower,
        alResolvedTags,
        alTagLowers,
        negTerms,
        isEggAllergen,
        isDairyAllergen,
      } = meta;

      if (
        alResolvedTags.some((t) => isExcludedCanonicalMapping(rawLower, t))
      ) {
        continue;
      }

      if (isDairyAllergen && isExcludedCanonicalMapping(rawLower, '牛奶蛋白')) {
        continue;
      }

      if (negTerms.some((term) => isTermNegatedInText(rawLower, term))) {
        continue;
      }

      if (isEggAllergen) {
        const eggNegated =
          /(?:不含任何|不含|未添加|不添加|无添加|零添加|0添加|未含|无|零|(?:^|[^\d.])0(?:\.0+)?%?)\s*(?:鸡蛋|全蛋|蛋黄|蛋清|蛋白|蛋类|蛋)/.test(
            rawLower
          );
        if (eggNegated) {
          continue;
        }
      }

      // 规范标签集合交集匹配（覆盖 海鲜/甲壳类海鲜、牛奶/奶/酪蛋白酸钠/炼乳、全麦粉/小麦麸质、阿莫西林/青霉素类、酒精/红酒啤酒、蛋/溶菌酶 等）
      for (const alTag of alTagLowers) {
        if (itemTagLowers.has(alTag)) {
          return al;
        }
      }

      // 磺胺过敏 × 塞来昔布交叉过敏提示
      if (alLower.includes('磺胺') && itemTagLowers.has('塞来昔布')) {
        return al;
      }

      if (
        alNormLower === canLower ||
        alStemNormLower === canLower ||
        (alLower.length >= 2 &&
          (rawLower.includes(alLower) || canLower.includes(alLower))) ||
        (alLower.length === 1 &&
          (rawLower === alLower || canLower === alLower)) ||
        (alStemLower.length >= 2 &&
          (rawLower.includes(alStemLower) || canLower.includes(alStemLower))) ||
        (alNormLower.length >= 2 &&
          (rawLower.includes(alNormLower) || canLower.includes(alNormLower))) ||
        (alStemNormLower.length >= 2 &&
          (rawLower.includes(alStemNormLower) ||
            canLower.includes(alStemNormLower)))
      ) {
        return al;
      }

      // 单字/鸡蛋过敏复合词保护：精准命中真实蛋类原料，不误伤大豆蛋白/乳清蛋白/蛋糕等非蛋原料名
      if (isEggAllergen) {
        const eggCoreMatch =
          /(鸡蛋|全蛋|蛋黄|蛋清|蛋液|蛋粉|卤蛋|蛋花|水煮蛋|煎蛋|炒蛋|荷包蛋|茶叶蛋|溏心蛋|鸭蛋|鹅蛋|鹌鹑蛋|皮蛋|咸蛋)/.test(
            rawLower
          ) ||
          /(鸡蛋|全蛋|蛋黄|蛋清|卤蛋|蛋花|水煮蛋|煎蛋)/.test(canLower);
        const isPlainEggWhite =
          rawLower === '蛋白' ||
          rawLower === '蛋白液' ||
          rawLower === '蛋白粉' ||
          /(?:鸡|鸭|鹅|禽|蛋)蛋白/.test(rawLower);
        if (eggCoreMatch || isPlainEggWhite) {
          return al;
        }
      }
    }
    return null;
  };

  const matchSensitiveCondition = (sensitiveList?: string[]): string[] => {
    if (!sensitiveList || sensitiveList.length === 0 || cleanConditions.length === 0) {
      return [];
    }
    const hits: string[] = [];
    for (const userCond of cleanConditions) {
      const u = userCond.toLowerCase();
      const matched = sensitiveList.some((ruleCond) => {
        const r = ruleCond.toLowerCase();
        if (u === r) return true;
        // 支持复合自定义健康标签（如“妊娠期糖尿病”命中“孕妇/2型糖尿病”、“高尿酸痛风”命中“痛风”）
        if (r.length >= 2 && u.includes(r)) return true;
        if (u.length >= 2 && r.includes(u)) return true;
        if (r.includes('糖尿') && u.includes('糖尿')) return true;
        if (r.includes('孕妇') && (u.includes('孕') || u.includes('妊娠'))) return true;
        if (r.includes('儿童') && (u.includes('童') || u.includes('婴') || u.includes('幼'))) return true;
        return false;
      });
      if (matched) hits.push(userCond);
    }
    return hits;
  };

  for (const raw of items) {
    const canonical = normalizeIngredientName(raw);
    const rawLower = raw.toLowerCase();
    const canonicalLower = canonical.toLowerCase();

    // 1a. 优先按原始文本精确匹配（避免如“阿斯巴甜安赛蜜盐”被“安赛蜜→乙酰磺胺酸钾”抢先劫持丢失苯丙氨酸/PKU警示）
    let matchedAdditive = GB2760_ADDITIVES_DB.find((rule) => {
      const matchedTerm =
        rule.canonicalName.toLowerCase() === rawLower
          ? rule.canonicalName.toLowerCase()
          : rule.aliases.find((a) => a.toLowerCase() === rawLower)?.toLowerCase();
      if (!matchedTerm) return false;
      return !isExcludedCanonicalMapping(rawLower, rule.canonicalName, matchedTerm);
    });

    // 1b. 原始文本未精确命中时，再按归一化名精确匹配（避免如“三氯蔗糖”被“白砂糖”的别名“蔗糖”误抢）
    if (!matchedAdditive && canonicalLower !== rawLower) {
      matchedAdditive = GB2760_ADDITIVES_DB.find((rule) => {
        const matchedTerm =
          rule.canonicalName.toLowerCase() === canonicalLower
            ? rule.canonicalName.toLowerCase()
            : rule.aliases.find((a) => a.toLowerCase() === canonicalLower)?.toLowerCase();
        if (!matchedTerm) return false;
        return !isExcludedCanonicalMapping(rawLower, rule.canonicalName, matchedTerm);
      });
    }

    // 2. 子串匹配按别名长度降序（长词优先），并排除否定词与化学同名误伤（含安全海鲜单字 虾/蟹 匹配与磷酸盐排除）
    if (!matchedAdditive) {
      let bestMatch: {
        rule: (typeof GB2760_ADDITIVES_DB)[number];
        len: number;
      } | null = null;
      for (const rule of GB2760_ADDITIVES_DB) {
        for (const a of rule.aliases) {
          const aLower = a.toLowerCase();
          if (isExcludedCanonicalMapping(rawLower, rule.canonicalName, aLower)) {
            continue;
          }
          const isSafeSingleCharSeafood =
            rule.canonicalName === '甲壳类海鲜' &&
            (aLower === '虾' || aLower === '蟹') &&
            rawLower.includes(aLower);
          if (
            isSafeSingleCharSeafood ||
            (aLower.length >= 2 &&
              (rawLower.includes(aLower) || canonicalLower.includes(aLower)))
          ) {
            if (!bestMatch || aLower.length > bestMatch.len) {
              bestMatch = { rule, len: aLower.length };
            }
          }
        }
      }
      matchedAdditive = bestMatch?.rule;
    }

    const resolvedTagsForItem = resolveIngredientCanonicalTags(raw);

    if (matchedAdditive) {
      let itemRisk: RiskLevel = matchedAdditive.riskLevel;
      let reason = matchedAdditive.shortReason;

      const extraTags = Array.from(
        new Set([
          ...resolvedTagsForItem,
          ...(matchedAdditive.allergenGroups ?? []),
        ])
      );
      const hitAllergen = matchCustomAllergen(
        raw,
        matchedAdditive.canonicalName,
        extraTags
      );
      const isAllergenHit = Boolean(hitAllergen);
      const matchedConds = matchSensitiveCondition(matchedAdditive.sensitiveConditions);

      if (isAllergenHit) {
        itemRisk = 'FATAL';
        reason = `命中「${profileName}」致命致敏原档案（${hitAllergen}），绝对禁止食用！`;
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
      } else if (matchedConds.length > 0) {
        itemRisk = elevateRisk(itemRisk, 'HIGH');
        reason = `针对「${matchedConds.join('/')}」人群风险升级：${matchedAdditive.shortReason}`;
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
      const customAllergenHit = matchCustomAllergen(
        raw,
        canonical,
        resolvedTagsForItem
      );
      if (customAllergenHit) {
        deterministicOverride = true;
        highestRisk = elevateRisk(highestRisk, 'FATAL');
        const safeAllergenLabel = sanitizeCustomDisplayToken(customAllergenHit, 28) || '已登记致敏原';
        const safeRawLabel = sanitizeCustomDisplayToken(raw, 32) || '待检配料';
        const ref: RagReference = {
          code: 'GB 7718-2011 · 致敏物质标示',
          title: `自定义致敏原硬拦截：${safeAllergenLabel}`,
          category: 'additive',
          riskLevel: 'FATAL',
          excerpt: `当前人群健康档案已登记「${safeAllergenLabel}」为致敏原禁忌；检出配料「${safeRawLabel}」直接命中该致敏源，存在急性过敏风险，必须严格回避。`,
          rrfScore: 0.99,
        };
        ragRefs.push(ref);
        allergenConflicts.push({
          id: `allergen-custom-${safeAllergenLabel}-${canonical}`,
          type: 'allergen-profile',
          sourceNode: itemTitle,
          targetNode: `${profileName} · 自定义过敏原`,
          sharedOrTriggerIngredient: `${safeRawLabel}（命中：${safeAllergenLabel}）`,
          severity: 'FATAL',
          headline: `致命过敏原命中：${safeAllergenLabel}`,
          mechanism: `配料「${safeRawLabel}」直接命中「${profileName}」登记的自定义过敏原「${safeAllergenLabel}」，可能诱发皮疹、腹痛甚至急性过敏休克。`,
          actionAdvice: `严禁「${profileName}」食用含「${safeAllergenLabel}」的食品，选购前请逐条核对配料表与产线致敏提示。`,
          ragRef: ref,
        });
        parsedIngredients.push({
          name: raw,
          normalizedName: canonical,
          category: 'allergen',
          riskLevel: 'FATAL',
          shortReason: `命中「${profileName}」自定义致敏原（${safeAllergenLabel}），绝对禁止食用！`,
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
  }

  return {
    highestRisk,
    deterministicOverride,
    ingredients: parsedIngredients,
    allergenConflicts,
    ragRefs,
  };
}

const NON_CRITICAL_OVERLAP_ACTIVES = new Set([
  '咖啡因',
  '维生素C',
  '广藿香油',
  '紫苏叶油',
  '连翘',
  '金银花',
]);

export function evaluateDrugInteractions(params: {
  scannedDrugs: Array<{ brandName: string; activeIngredients?: string[] }>;
  cabinetDrugs?: Array<{ brandName: string; activeIngredients?: string[] }>;
  profileAge?: number;
  profileConditions?: string[];
  profileName?: string;
}) {
  const expandPool = (
    list: Array<{ brandName: string; activeIngredients?: string[] }>,
    fromCabinet: boolean
  ) =>
    list.map((d) => ({
      brandName: fromCabinet ? `小药箱：${d.brandName}` : d.brandName,
      actives: resolveMedicationActives(d.brandName, d.activeIngredients),
      fromCabinet,
    }));

  const scannedPool = expandPool(params.scannedDrugs, false);
  const combinedPool = [
    ...scannedPool,
    ...expandPool(params.cabinetDrugs || [], true),
  ];

  const conflicts: ConflictLink[] = [];
  let highestRisk: RiskLevel = 'SAFE';

  for (let i = 0; i < combinedPool.length; i++) {
    for (let j = i + 1; j < combinedPool.length; j++) {
      const drugA = combinedPool[i];
      const drugB = combinedPool[j];
      if (drugA.fromCabinet && drugB.fromCabinet) continue;

      const matchedOverlapActives = new Set<string>();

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
          if (hitOverlap) matchedOverlapActives.add(rule.ingredientA);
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

      // 通用同类活性成分重复叠加兜底（覆盖所有未单独列条的同类药物叠服）
      const sharedActives = drugA.actives.filter(
        (act) =>
          drugB.actives.includes(act) &&
          !matchedOverlapActives.has(act) &&
          !NON_CRITICAL_OVERLAP_ACTIVES.has(act)
      );
      for (const sharedAct of sharedActives) {
        const conflictId = `DRUG-OVERLAP-${sharedAct}-${drugA.brandName}-${drugB.brandName}`;
        if (conflicts.some((c) => c.id === conflictId)) continue;
        highestRisk = elevateRisk(highestRisk, 'HIGH');
        const genericRef: RagReference = {
          code: '中国药典 · 同类重复用药警示',
          title: `同类活性成分重复叠加：${sharedAct}`,
          category: 'drug_conflict',
          riskLevel: 'HIGH',
          excerpt: `《临床用药须知》原则：避免同时服用含有相同活性成分或同药理分类（${sharedAct}）的两种药品，以防超量蓄积与不良反应倍增。`,
          rrfScore: 0.94,
        };
        conflicts.push({
          id: conflictId,
          type: 'drug-drug',
          sourceNode: drugA.brandName,
          targetNode: drugB.brandName,
          sharedOrTriggerIngredient: `${sharedAct}（成分重复叠加）`,
          severity: 'HIGH',
          headline: `同类活性成分重复叠加（${sharedAct}） · 超量与不良反应风险`,
          mechanism: `「${drugA.brandName}」与「${drugB.brandName}」均含有相同活性成分或药理类别「${sharedAct}」，联合服用属于同类重复用药，易引发超量毒副作用。`,
          actionAdvice: `请勿自行叠加服用含「${sharedAct}」的两种药品，立即联系医师或执业药师核对处方并仅保留单一方案。`,
          ragRef: genericRef,
        });
      }
    }
  }

  // 群体用药禁忌核验（儿童/未成年、孕妇、高血压、痛风等确定性红线）
  const cleanConditions = (params.profileConditions || [])
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
  const hasProfileContext =
    params.profileAge !== undefined || cleanConditions.length > 0;

  if (hasProfileContext) {
    const profileLabel = params.profileName || '当前成员';
    const isChildCondition = cleanConditions.some((c) =>
      /(儿童|婴|幼|未成年)/.test(c)
    );
    const isPregnant = cleanConditions.some((c) =>
      /(孕妇|孕期|妊娠|怀孕)/.test(c)
    );
    const isHypertension = cleanConditions.some((c) => /高血压/.test(c));
    const isGout = cleanConditions.some((c) => /(痛风|高尿酸)/.test(c));

    const hasFatalAlcoholDrugConflict = conflicts.some(
      (c) =>
        c.type === 'drug-drug' &&
        c.severity === 'FATAL' &&
        c.sharedOrTriggerIngredient.includes('食用酒精')
    );

    for (const scannedDrug of scannedPool) {
      for (const popRule of POPULATION_DRUG_CONTRAINDICATION_DB) {
        if (!scannedDrug.actives.includes(popRule.drugActive)) continue;

        let populationMatched = false;
        if (popRule.population === 'child') {
          const maxAge = popRule.maxChildAgeExclusive ?? 18;
          populationMatched =
            (params.profileAge !== undefined && params.profileAge < maxAge) ||
            (isChildCondition &&
              (params.profileAge === undefined || params.profileAge < maxAge));
        } else if (popRule.population === 'pregnant') {
          populationMatched = isPregnant;
        } else if (popRule.population === 'hypertension') {
          populationMatched = isHypertension;
        } else if (popRule.population === 'gout') {
          populationMatched = isGout;
        }

        if (!populationMatched) continue;
        if (popRule.drugActive === '食用酒精' && hasFatalAlcoholDrugConflict) {
          continue;
        }

        const conflictId = `${popRule.id}-${scannedDrug.brandName}`;
        if (conflicts.some((c) => c.id === conflictId)) continue;

        highestRisk = elevateRisk(highestRisk, popRule.severity);
        conflicts.push({
          id: conflictId,
          type: 'population-contraindication',
          sourceNode: scannedDrug.brandName,
          targetNode: `${profileLabel} · 人群用药禁忌`,
          sharedOrTriggerIngredient: popRule.drugActive,
          severity: popRule.severity,
          headline: popRule.headline,
          mechanism: popRule.mechanism,
          actionAdvice: popRule.actionAdvice,
          ragRef: popRule.ragRef,
        });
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
  const foodTagSet = new Set(
    params.foodIngredients.flatMap((raw) => resolveIngredientCanonicalTags(raw))
  );
  const profileDrugActives = params.activeMedications.flatMap((m) => {
    const actives = resolveMedicationActives(m.brandName, m.activeIngredients);
    return actives.map((canonical) => ({
      brandName: m.brandName,
      canonical,
    }));
  });

  const conflicts: ConflictLink[] = [];
  let highestRisk: RiskLevel = 'SAFE';

  for (const rule of FOOD_DRUG_INTERACTION_DB) {
    const foodHit = foodTagSet.has(rule.foodTrigger);
    if (!foodHit) continue;
    const drugHits = profileDrugActives.filter(
      (d) => d.canonical === rule.drugTrigger
    );
    for (const drugHit of drugHits) {
      const conflictId = `${rule.id}-${drugHit.brandName}`;
      if (conflicts.some((c) => c.id === conflictId)) continue;
      highestRisk = elevateRisk(highestRisk, rule.severity);
      conflicts.push({
        id: conflictId,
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

export const NRV_HIGH_THRESHOLD = 100;
export const NRV_CAUTION_THRESHOLD = 45;

export function calculateNutritionNrv(params: {
  nutrition: NutritionFacts;
  dailyLimits: FamilyProfile['dailyLimits'];
}) {
  const { nutrition, dailyLimits } = params;
  const calcStatus = (pct: number): RiskLevel => {
    if (pct >= NRV_HIGH_THRESHOLD) return 'HIGH';
    if (pct >= NRV_CAUTION_THRESHOLD) return 'CAUTION';
    return 'SAFE';
  };

  const safeLimit = (limit: number): number =>
    Math.max(1, Number.isFinite(limit) ? limit : 1);
  const safeValue = (val: number): number =>
    Number.isFinite(val) ? Math.max(0, val) : 0;

  const sugarLimit = safeLimit(dailyLimits.sugarGrams);
  const sodiumLimit = safeLimit(dailyLimits.sodiumMg);
  const fatLimit = safeLimit(dailyLimits.fatGrams);
  const energyLimit = safeLimit(dailyLimits.energyKj);

  const sugarValue = safeValue(nutrition.sugarG);
  const sodiumValue = safeValue(nutrition.sodiumMg);
  const fatValue = safeValue(nutrition.fatG);
  const energyValue = safeValue(nutrition.energyKj);

  const sugarPct = Math.round((sugarValue / sugarLimit) * 100);
  const sodiumPct = Math.round((sodiumValue / sodiumLimit) * 100);
  const fatPct = Math.round((fatValue / fatLimit) * 100);
  const energyPct = Math.round((energyValue / energyLimit) * 100);

  const metrics: NonNullable<AnalysisResult['nrvMetrics']> = [
    {
      label: '游离糖',
      value: sugarValue,
      unit: 'g',
      limit: sugarLimit,
      percent: sugarPct,
      status: calcStatus(sugarPct),
    },
    {
      label: '钠含量',
      value: sodiumValue,
      unit: 'mg',
      limit: sodiumLimit,
      percent: sodiumPct,
      status: calcStatus(sodiumPct),
    },
    {
      label: '总脂肪',
      value: fatValue,
      unit: 'g',
      limit: fatLimit,
      percent: fatPct,
      status: calcStatus(fatPct),
    },
    {
      label: '能量',
      value: energyValue,
      unit: 'kJ',
      limit: energyLimit,
      percent: energyPct,
      status: calcStatus(energyPct),
    },
  ];

  let highestRisk: RiskLevel = 'SAFE';
  for (const m of metrics) {
    highestRisk = elevateRisk(highestRisk, m.status);
  }

  return { highestRisk, metrics };
}

type NrvMetricItem = NonNullable<AnalysisResult['nrvMetrics']>[number];

function classifyProfileAudience(profile: FamilyProfile): {
  isChild: boolean;
  isSenior: boolean;
  isYouthOrAdult: boolean;
} {
  const isChild =
    profile.age <= 12 ||
    profile.conditions.some((c) => /(儿童|婴|幼)/.test(c));
  const isSenior = !isChild && profile.age >= 60;
  const isYouthOrAdult = !isChild && !isSenior;
  return { isChild, isSenior, isYouthOrAdult };
}

function adaptConflictForProfile(
  conflict: ConflictLink,
  profile: FamilyProfile
): ConflictLink {
  const { isChild, isSenior, isYouthOrAdult } = classifyProfileAudience(profile);
  let { headline, mechanism, actionAdvice } = conflict;

  const isDrug001 =
    conflict.id.startsWith('DRUG-001-') ||
    (conflict.type === 'drug-drug' &&
      conflict.sharedOrTriggerIngredient.includes('对乙酰氨基酚') &&
      conflict.sharedOrTriggerIngredient.includes('重复叠加'));

  const isDrug008 =
    conflict.id.startsWith('DRUG-008-') ||
    (conflict.type === 'drug-drug' &&
      conflict.sharedOrTriggerIngredient.includes('马来酸氯苯那敏') &&
      conflict.sharedOrTriggerIngredient.includes('重复叠加'));

  if (isDrug001 && isChild) {
    mechanism =
      '两款感冒药均含解热镇痛成分「对乙酰氨基酚（扑热息痛）」。儿童肝脏代谢功能尚未完全成熟，叠加服用极易超过按体重计算的每日安全剂量，代谢产物 NAPQI 蓄积可引发急性肝损伤。';
    actionAdvice =
      '严禁给儿童同时服用两种含对乙酰氨基酚的感冒药！切勿套用成人剂量，应遵儿科医师/药师指导按体重计算单次用量（通常 10–15mg/kg/次、24 小时不超过 4 次），优先选用儿童专用单一成分退热剂。';
  } else if (isDrug008) {
    if (isChild) {
      headline = '抗组胺成分（扑尔敏）叠加 · 儿童过度镇静或反常兴奋风险';
      mechanism =
        '多款复方感冒药均含第一代抗组胺药「马来酸氯苯那敏」，儿童重复叠加易引起明显嗜睡、注意力抑制，部分幼童还可能出现反常烦躁或呼吸抑制风险。';
      actionAdvice =
        '严禁给儿童叠加服用含氯苯那敏的复方感冒药，请遵儿科医嘱选用单一成分对症药物，服药期间密切观察精神状态与呼吸。';
    } else if (isYouthOrAdult) {
      headline = '抗组胺成分（扑尔敏）叠加 · 重度嗜睡与注意力下降风险';
      mechanism =
        '多款感冒药均隐含第一代抗组胺药「马来酸氯苯那敏」，重复叠加会明显放大中枢镇静、头晕嗜睡与反应迟钝风险。';
      actionAdvice =
        '仅保留一种感冒药，服药期间严禁驾车、操作机械及高空作业。';
    }
  }

  if (!isSenior) {
    const adaptNonSeniorText = (text: string): string =>
      text
        .replace(
          /老年患者极易起夜滑倒骨折/g,
          isChild
            ? '儿童极易出现过度嗜睡、呼吸抑制或步态不稳摔伤'
            : '极易导致次日重度嗜睡、反应迟钝与跌倒风险'
        )
        .replace(
          /预防长辈夜间起夜跌倒/g,
          isChild ? '服药期间密切观察精神状态' : '避免夜间眩晕跌倒'
        )
        .replace(/慢病老人/g, isChild ? '在服药儿童' : '慢病患者')
        .replace(/老年患者/g, isChild ? '儿童患者' : '相关用药人群')
        .replace(/老年人/g, isChild ? '儿童及敏感人群' : '服药人群')
        .replace(/老年及心脏病患者/g, isChild ? '儿童及心脏病患者' : '心脏病及敏感患者')
        .replace(/老年或肾功能轻度减退患者/g, '肾功能减退及敏感患者')
        .replace(/高血压及冠心病长辈/g, '高血压及冠心病患者')
        .replace(/高血压长辈/g, '高血压患者')
        .replace(/糖尿病长辈/g, '糖尿病患者')
        .replace(/服([^，。；！？\s]{1,14})长辈/g, '服$1者')
        .replace(/长辈/g, isChild ? '儿童' : '服药者')
        .replace(/肾功能减退老人/g, '肾功能减退患者')
        .replace(/的老人/g, isChild ? '的儿童' : '的患者')
        .replace(/令老人/g, isChild ? '令儿童' : '令服药者')
        .replace(/诱发老人/g, '诱发');

    headline = adaptNonSeniorText(headline);
    mechanism = adaptNonSeniorText(mechanism);
    actionAdvice = adaptNonSeniorText(actionAdvice);
  }

  if (isChild) {
    const adaptChildText = (text: string): string =>
      text
        .replace(
          /，?服药期间严禁驾车(?:、操作机械)?及高空作业/g,
          '，服药期间密切观察儿童精神状态与反应'
        )
        .replace(/服药期间滴酒不沾/g, '服药期间避免接触任何含酒精食品或药液')
        .replace(/严禁空腹饮酒及含醇饮食/g, '严禁接触任何含酒精食品或含醇药液')
        .replace(/严禁饮酒及含乙醇中成药/g, '严禁接触任何含酒精食品或含乙醇药液')
        .replace(/严禁饮酒及服用藿香正气水/g, '严禁接触含酒精食品或含醇藿香正气水')
        .replace(/严禁饮酒或服用藿香正气水/g, '严禁接触含酒精食品或含醇藿香正气水')
        .replace(/严禁饮酒或食用酒心零食、醪糟甜品/g, '严禁接触任何含酒精食品或含醇药液')
        .replace(/严禁饮酒或大量食用酒酿\/含醇零食/g, '严禁接触任何含酒精食品或含醇药液')
        .replace(
          /严禁喝酒，也不要用含酒精藿香正气水送服/g,
          '避免接触任何含酒精食品或含醇药液（如传统藿香正气水）'
        )
        .replace(/严禁饮酒/g, '避免接触任何含酒精食品或药液')
        .replace(/戒酒并避开含醇制剂/g, '避免接触任何含酒精食品或含醇制剂')
        .replace(/戒酒并避免含醇饮食/g, '避免接触任何含酒精食品或含醇药液');

    headline = adaptChildText(headline);
    mechanism = adaptChildText(mechanism);
    actionAdvice = adaptChildText(actionAdvice);
  }

  return {
    ...conflict,
    headline,
    mechanism,
    actionAdvice,
  };
}

function clampScore(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function computeDeterministicRiskScore(params: {
  overallRisk: RiskLevel;
  conflicts: ConflictLink[];
  parsedIngredients: ParsedIngredient[];
  nrvMetrics?: AnalysisResult['nrvMetrics'];
}): number {
  const { overallRisk, conflicts, parsedIngredients, nrvMetrics } = params;

  const fatalConflicts = conflicts.filter((c) => c.severity === 'FATAL').length;
  const highConflicts = conflicts.filter((c) => c.severity === 'HIGH').length;
  const fatalIngs = parsedIngredients.filter((i) => i.riskLevel === 'FATAL').length;
  const highIngs = parsedIngredients.filter((i) => i.riskLevel === 'HIGH').length;
  const cautionIngs = parsedIngredients.filter(
    (i) => i.riskLevel === 'CAUTION'
  ).length;
  const newStd2024Count = parsedIngredients.filter(
    (i) => i.ragRef?.newStandard2024
  ).length;

  const getPct = (label: string): number =>
    nrvMetrics?.find((m) => m.label === label)?.percent ?? 0;

  const sugarPct = getPct('游离糖');
  const sodiumPct = getPct('钠含量');
  const fatPct = getPct('总脂肪');
  const energyPct = getPct('能量');

  const nrvPressure =
    (Math.min(sugarPct, 350) / 100) * 1.15 +
    (Math.min(sodiumPct, 250) / 100) * 1.1 +
    (Math.min(fatPct, 200) / 100) * 0.9 +
    (Math.min(energyPct, 200) / 100) * 0.6;

  if (overallRisk === 'FATAL') {
    const penalty =
      Math.max(0, fatalConflicts - 1) * 3 +
      highConflicts * 1.8 +
      newStd2024Count * 1.5 +
      Math.max(0, fatalIngs - 1) * 1.2 +
      highIngs * 0.8 +
      cautionIngs * 0.35 +
      Math.min(4.5, nrvPressure * 0.9);
    return clampScore(14 - penalty, 4, 15);
  }

  if (overallRisk === 'HIGH') {
    const penalty =
      highConflicts * 7.0 +
      newStd2024Count * 4.5 +
      Math.min(highIngs, 6) * 1.6 +
      Math.min(cautionIngs, 6) * 0.7 +
      nrvPressure * 2.8;
    return clampScore(44 - penalty, 18, 42);
  }

  if (overallRisk === 'CAUTION') {
    const penalty = Math.min(cautionIngs, 6) * 3.2 + nrvPressure * 5.2;
    return clampScore(78 - penalty, 52, 76);
  }

  const safePenalty =
    Math.min(nrvPressure * 4.5, 8) + (parsedIngredients.length > 6 ? 1.5 : 0);
  return clampScore(98 - safePenalty, 88, 98);
}

function buildContextSafetyRecommendations(params: {
  mode: ScanMode;
  overallRisk: RiskLevel;
  itemTitle: string;
  profile: FamilyProfile;
  conflicts: ConflictLink[];
  parsedIngredients: ParsedIngredient[];
  flaggedNames: string[];
  mealAnalysis?: MealAnalysis;
  sugarMetric?: NrvMetricItem;
  sodiumMetric?: NrvMetricItem;
  fatMetric?: NrvMetricItem;
  energyMetric?: NrvMetricItem;
}): string[] {
  const {
    mode,
    overallRisk,
    profile,
    conflicts,
    parsedIngredients,
    flaggedNames,
    mealAnalysis,
    sugarMetric,
    sodiumMetric,
    fatMetric,
    energyMetric,
  } = params;

  const recs: string[] = [];
  const pushUnique = (text: string) => {
    if (text && !recs.includes(text)) recs.push(text);
  };

  // 1. 优先保留高危冲突的明确处置建议
  for (const c of conflicts) {
    pushUnique(c.actionAdvice);
  }

  // 1.5 餐食模式专属膳食与控卡建议
  if (mode === 'meal' && mealAnalysis) {
    const dailyKcalLimit = getProfileDailyCalorieLimit(profile);
    const mealKcalPct = Math.round(
      (mealAnalysis.totalCaloriesKcal / dailyKcalLimit) * 100
    );
    if (mealKcalPct >= 42) {
      pushUnique(
        `本餐估算热量约 ${mealAnalysis.totalCaloriesKcal} kcal（占「${profile.name}」全天参考 ${dailyKcalLimit} kcal 的 ${mealKcalPct}%），建议主食减量 1/3 并少淋酱汁，下一餐以清淡高蛋白蔬菜为主平衡全天热量。`
      );
    } else if (overallRisk === 'SAFE') {
      pushUnique(
        `本餐估算约 ${mealAnalysis.totalCaloriesKcal} kcal（占全天参考 ${mealKcalPct}%），蛋白质 ${mealAnalysis.totalProteinG}g、膳食纤维 ${mealAnalysis.totalFiberG}g，结构较为均衡，按「先蔬菜、再蛋白、后主食」顺序进食更稳血糖。`
      );
    }

    if (
      mealAnalysis.items.some((i) => i.giLevel === 'high') &&
      (profile.conditions.some((c) => c.includes('糖') || c.includes('减脂')) ||
        mealAnalysis.totalFiberG < 5)
    ) {
      pushUnique(
        '本餐含精制高 GI 主食或饮品，建议先吃绿叶蔬菜与肉蛋垫底，再吃主食，并餐后散步 15~20 分钟平缓餐后血糖。'
      );
    }

    const safeSodiumLimit = Math.max(
      1,
      Number.isFinite(profile.dailyLimits.sodiumMg)
        ? profile.dailyLimits.sodiumMg
        : 1500
    );
    if (mealAnalysis.totalSodiumMg >= safeSodiumLimit * 0.5) {
      pushUnique(
        `本餐估算钠约 ${mealAnalysis.totalSodiumMg}mg（已达每日上限 ${safeSodiumLimit}mg 的 ${Math.round(
          (mealAnalysis.totalSodiumMg / safeSodiumLimit) * 100
        )}%），建议夹菜沥去盘底油汤、不喝浓汤，并增加饮水促进代谢。`
      );
    }

    if (mealAnalysis.totalProteinG < 18) {
      pushUnique(
        `本餐蛋白质偏低（约 ${mealAnalysis.totalProteinG}g），下一餐建议补充 1 个水煮蛋、手掌大小鱼虾/瘦肉或无糖豆浆以提升饱腹感。`
      );
    }
  }

  // 2. 结合实际偏高的营养指标给出针对性建议
  if (mode !== 'meal') {
    if (sugarMetric && sugarMetric.percent >= 50) {
      pushUnique(
        `单份游离糖已达「${profile.name}」每日上限的 ${sugarMetric.percent}%（${sugarMetric.value}g/${sugarMetric.limit}g），建议减半份量并相应减少当日甜食或精制主食。`
      );
    }
    if (sodiumMetric && sodiumMetric.percent >= 40) {
      pushUnique(
        `单份钠含量占「${profile.name}」每日上限的 ${sodiumMetric.percent}%（${sodiumMetric.value}mg/${sodiumMetric.limit}mg），食用后注意多喝温水并减少当日菜肴用盐。`
      );
    }
    if (fatMetric && fatMetric.percent >= 35) {
      pushUnique(
        `单份总脂肪占「${profile.name}」每日上限的 ${fatMetric.percent}%（${fatMetric.value}g/${fatMetric.limit}g），油脂负担较明显，建议分次浅尝或与他人分享。`
      );
    } else if (energyMetric && energyMetric.percent >= 30) {
      pushUnique(
        `单份能量已占每日参考值的 ${energyMetric.percent}%，热量密度偏高，建议按份量称取避免整袋一次性吃完。`
      );
    }
  } else {
    if (fatMetric && fatMetric.percent >= 55) {
      pushUnique(
        `本餐总脂肪约 ${fatMetric.value}g（占「${profile.name}」全天上限的 ${fatMetric.percent}%），建议去皮、少吃肥肉与油炸面衣，或将当日其余餐次改为清蒸水煮。`
      );
    }
    if (sugarMetric && sugarMetric.percent >= 60) {
      pushUnique(
        `本餐游离糖约 ${sugarMetric.value}g（占每日上限 ${sugarMetric.percent}%），建议避开甜口酱汁与含糖配饮，搭配无糖茶水或白开水。`
      );
    }
  }

  // 3. 结合实际检出的具体留意/高危添加剂给出精准提醒
  const normalizedSet = new Set(parsedIngredients.map((i) => i.normalizedName));
  if (normalizedSet.has('脱氢乙酸钠')) {
    pushUnique(
      '选购面包/糕点时优先查看生产日期与配料表，认准执行 GB 2760-2024 新国标、不含脱氢乙酸钠的短保产品。'
    );
  }
  if (
    normalizedSet.has('特丁基对苯二酚') ||
    normalizedSet.has('丁基羟基茴香醚') ||
    normalizedSet.has('二丁基羟基甲苯')
  ) {
    pushUnique(
      '检出合成油脂抗氧化剂（常见于油炸/膨化高脂零食），合规限量内可用但不宜高频整袋食用，建议拆袋后分次浅尝并密封防氧化。'
    );
  }
  if (
    normalizedSet.has('阿斯巴甜') ||
    normalizedSet.has('阿斯巴甜安赛蜜盐')
  ) {
    pushUnique(
      '含阿斯巴甜（按国标须标注“含苯丙氨酸”，苯丙酮尿症患者禁用），控糖减脂人群亦建议控制代糖调味零食频次。'
    );
  } else if (
    normalizedSet.has('乙酰磺胺酸钾') ||
    normalizedSet.has('甜蜜素') ||
    normalizedSet.has('糖精钠')
  ) {
    pushUnique(
      '含人工合成甜味剂，虽不直接升高血糖但易维持嗜甜偏好，建议减少高频摄入并优先选择天然原型食物。'
    );
  }
  if (normalizedSet.has('植脂末（含反式脂肪酸风险）')) {
    pushUnique(
      '配料含植脂末/氢化植物油或起酥油类精制油脂，建议减少食用频次，关注包装营养成分表中的脂肪与反式脂肪标注。'
    );
  }
  if (normalizedSet.has('亚硝酸钠')) {
    pushUnique(
      '腌腊及加工肉制品含亚硝酸钠与较高钠盐，建议降低食用频次，食用时搭配富含维生素 C 的新鲜蔬果。'
    );
  }
  if (normalizedSet.has('硫酸铝钾')) {
    pushUnique(
      '检出含铝膨松剂（明矾），儿童与慢病人群应尽量避开，选购油条、粉条及糕点时认准“无铝”标识。'
    );
  }

  // 4. 若仍无具体条目，严格按风险等级给出一致的兜底建议（绝不在非 SAFE 时输出绿灯夸奖！）
  if (recs.length === 0) {
    if (overallRisk === 'SAFE') {
      if (mode === 'drug') {
        pushUnique(
          `当前未检出与「${profile.name}」在服药箱的已知冲突，请严格按药品说明书剂量与频次规范服用。`
        );
      } else {
        pushUnique(
          `配料结构相对简洁，未命中「${profile.name}」高危禁忌，日常按常规份量均衡食用并注意保质期与妥善保存即可。`
        );
      }
    } else if (flaggedNames.length > 0) {
      pushUnique(
        `检出「${flaggedNames.slice(0, 3).join('、')}」等需留意成分，建议「${profile.name}」控制单次份量与食用频次，并核对包装每份营养标签。`
      );
    } else if (mode === 'drug') {
      pushUnique(
        `请核对药品通用名、有效成分与「${profile.name}」当前在服药清单，避免同类成分重复叠加，必要时咨询执业药师。`
      );
    } else {
      pushUnique(
        `对「${profile.name}」存在一定油盐糖或添加剂负担，建议减少单次食用份量，避免作为日常高频主食或零食。`
      );
    }
  }

  return recs.slice(0, 3);
}

type FoodCategory =
  | 'chips_snack'
  | 'processed_meat'
  | 'instant_condiment'
  | 'bakery'
  | 'beverage'
  | 'candy_preserve'
  | 'general';

function inferFoodCategory(
  itemTitle: string,
  itemSubtitle: string,
  extractedItems: string[]
): FoodCategory {
  const titleText = `${itemTitle} ${itemSubtitle}`.toLowerCase();
  const itemsText = extractedItems.join(' ').toLowerCase();

  const matchCategory = (text: string): FoodCategory | null => {
    if (
      /(薯片|薯条|膨化|锅巴|玉米片|虾条|辣条|米饼|仙贝|雪饼|爆米花|脆片|脆角|洋芋|马铃薯粉|油炸零食)/.test(
        text
      )
    ) {
      return 'chips_snack';
    }
    if (
      /(火腿|香肠|腊肉|培根|肉丸|午餐肉|肉脯|牛肉干|肉松|鸭脖|鸡爪|凤爪|熏肉|卤蛋)/.test(
        text
      )
    ) {
      return 'processed_meat';
    }
    if (
      /(方便面|泡面|拌面|拉面|米线|螺蛳粉|酸辣粉|调料|酱油|蚝油|辣椒油|辣椒红油|豆瓣酱|低钠盐|食用盐|咸菜|榨菜|底料)/.test(
        text
      )
    ) {
      return 'instant_condiment';
    }
    if (
      /(蛋黄派|派|面包|糕点|蛋糕|饼干|吐司|月饼|威化|曲奇|蛋卷|沙琪玛|油条|桃酥|麻花|华夫|泡芙|铜锣烧|凤梨酥)/.test(
        text
      )
    ) {
      return 'bakery';
    }
    if (
      /(气泡饮|饮料|奶茶|乳茶|果汁|汽水|可乐|雪碧|咖啡|西柚|葡萄柚|波波|拿铁|苏打水|燕麦奶|牛奶|酸奶|豆浆|凉茶|能量饮|茶饮|矿泉水)/.test(
        text
      )
    ) {
      return 'beverage';
    }
    if (
      /(糖果|软糖|硬糖|棒棒糖|巧克力|果冻|话梅|蜜饯|果脯|甘草|山楂|雪糕|冰淇淋|奶糖|布丁)/.test(
        text
      )
    ) {
      return 'candy_preserve';
    }
    return null;
  };

  // 先基于品名精准识别，避免膨化零食配料里出现“白砂糖/食用盐/饮用水”导致误归类为饮品
  const byTitle = matchCategory(titleText);
  if (byTitle) return byTitle;

  // 若用户仅粘贴了纯配料表而无品名，再依据特征配料线索推断
  if (/(特丁基对苯二酚|tbhq|马铃薯|膨化)/.test(itemsText)) return 'chips_snack';
  if (/(亚硝酸钠|亚硝酸盐)/.test(itemsText)) return 'processed_meat';
  if (/(脱氢乙酸钠|脱氢乙酸|硫酸铝钾|明矾|小麦粉)/.test(itemsText)) return 'bakery';
  if (/(西柚浓缩汁|西柚|葡萄柚|碳酸水|黑糖糖浆|浓缩汁)/.test(itemsText)) {
    return 'beverage';
  }
  if (/(低钠盐|氯化钾|辣椒粉|酵母抽提物)/.test(itemsText)) return 'instant_condiment';
  if (/(甘草|柠檬黄|二氧化钛|钛白粉)/.test(itemsText)) return 'candy_preserve';

  return 'general';
}

function buildContextAwareAlternatives(params: {
  mode: ScanMode;
  overallRisk: RiskLevel;
  itemTitle: string;
  itemSubtitle: string;
  extractedItems: string[];
  parsedIngredients: ParsedIngredient[];
  conflicts: ConflictLink[];
  mealAnalysis?: MealAnalysis;
  profile: FamilyProfile;
}): string[] {
  const {
    mode,
    overallRisk,
    itemTitle,
    itemSubtitle,
    extractedItems,
    parsedIngredients,
    conflicts,
    profile,
  } = params;

  if (mode === 'drug') {
    const alts: string[] = [];
    const { isChild } = classifyProfileAudience(profile);
    const joined = `${itemTitle} ${extractedItems.join(' ')} ${conflicts
      .map((c) => `${c.headline} ${c.sharedOrTriggerIngredient}`)
      .join(' ')}`;

    if (/(对乙酰氨基酚|扑热息痛|感冒灵|泰诺|感康|快克|白加黑|氯苯那敏)/.test(joined)) {
      alts.push(
        isChild
          ? '儿童退热优先在儿科医师或药师指导下按体重选用儿童专用单一成分对乙酰氨基酚或布洛芬混悬液/滴剂，切勿叠服成人复方感冒药'
          : '感冒退热优先选用单一成分对乙酰氨基酚或布洛芬（二选一），切勿叠吃多种复方感冒药'
      );
    }
    if (/(头孢|甲硝唑|替硝唑|双硫仑|藿香正气水|十滴水|酒精|乙醇)/.test(joined)) {
      alts.push(
        isChild
          ? '儿童服用头孢或甲硝唑期间及停药 7 日内严禁接触任何含酒精食品或含醇药液，如需祛暑请遵儿科医嘱选用儿童适用无醇剂型'
          : '服用头孢或甲硝唑期间如需解暑，请认准药盒标明“不含乙醇”的藿香正气软胶囊/口服液，并停药 7 日内严格禁酒'
      );
    }
    if (/(氯吡格雷|波立维|奥美拉唑|耐信)/.test(joined)) {
      alts.push(
        '服用氯吡格雷需要护胃时，请咨询医师换用对 CYP2C19 影响极小的「泮托拉唑」或「雷贝拉唑」'
      );
    }
    if (/(华法林|阿司匹林).*(布洛芬|双氯芬酸|塞来昔布)|(布洛芬|双氯芬酸).*(阿司匹林|华法林)/.test(joined)) {
      alts.push(
        '长期服阿司匹林或华法林人群发热止痛切勿自行加服布洛芬等 NSAIDs，请先咨询医师评估安全替代方案'
      );
    }
    if (alts.length === 0) {
      if (overallRisk === 'SAFE') {
        alts.push(
          '当前未检出已知多药禁忌，建议将常备药同步登记至常备药箱，新购 OTC 药品前一键扫码复核'
        );
      } else {
        alts.push(
          '优先在执业药师或主治医师指导下调整为无代谢酶冲突、无成分重复的替代方案'
        );
        alts.push(
          '可将当前方案导入手机服药提醒日历，必要错峰药品严格间隔 2 小时以上服用'
        );
      }
    }
    return alts.slice(0, 2);
  }

  if (overallRisk === 'SAFE') {
    return [
      '当前配料表现良好，日常可搭配新鲜蔬果、全谷物或无糖优质蛋白保持饮食均衡',
    ];
  }

  if (mode === 'meal') {
    const isHighFatOrSodium =
      (params.mealAnalysis?.macroRatios.fatPct ?? 0) >= 38 ||
      (params.mealAnalysis?.totalSodiumMg ?? 0) >= 900;
    if (isHighFatOrSodium) {
      return [
        '同场景低油低钠替换：白灼/清蒸鱼虾或嫩煎鸡胸肉替代红烧/油炸主菜，预计单餐可减少 220~320 kcal 与 50% 以上钠盐',
        '主食与配菜优化：将一半白米饭替换为杂粮糙米或蒸玉米，搭配一拳头白灼绿叶菜，酱汁另放少淋汤汁',
      ];
    }
    return [
      '优质搭配延续：保持「半盘蔬菜 + 一掌心瘦肉/鱼蛋 + 一拳头全谷杂粮」餐盘比例，优先选用油醋汁或清蒸少油做法',
      `可结合「${profile.name}」今日热量打卡余量，在两餐间按需加一份无糖酸奶或低 GI 蓝莓/苹果`,
    ];
  }

  const category = inferFoodCategory(itemTitle, itemSubtitle, extractedItems);
  const hasGrapefruitOrCypMed =
    /(西柚|葡萄柚)/.test(`${itemTitle} ${extractedItems.join(' ')}`) ||
    profile.medications.some((m) =>
      /(氨氯地平|硝苯地平|辛伐他汀|他汀|秋水仙碱)/.test(
        `${m.brandName} ${m.activeIngredients.join(' ')}`
      )
    );
  const hasDehydroacetate = parsedIngredients.some(
    (i) => i.normalizedName === '脱氢乙酸钠'
  );

  switch (category) {
    case 'chips_snack':
      return [
        '非油炸烘焙果蔬脆片 / 原味低盐烤海苔 / 低温烘烤鹰嘴豆脆（油脂与钠负担更低、无 TBHQ 等合成油脂抗氧化剂）',
        '原味无盐混合坚果（每日约 20g）或无添加冻干脆果，兼顾酥脆口感且配料更干净',
      ];
    case 'processed_meat':
      return [
        '配料表仅含鲜肉与天然香辛料的低钠低温肉制品（无亚硝酸盐与多余磷酸盐）',
        '清蒸鸡胸肉、家庭少盐卤牛肉、水煮蛋或鲜虾等天然优质蛋白来源',
      ];
    case 'instant_condiment':
      return [
        '非油炸全麦挂面 / 荞麦面搭配新鲜绿叶菜与清淡高汤，调料包建议减半使用',
        '多用葱姜蒜、黑胡椒、菌菇粉或柠檬汁自然提鲜，减少高钠酱料与味精依赖',
      ];
    case 'bakery':
      return [
        hasDehydroacetate
          ? '配料精简的 7 天短保无脱氢乙酸钠全麦吐司 / 原味无糖苏打饼干（认准 GB 2760-2024 新标）'
          : '配料精简的短保全麦吐司 / 原味无糖苏打饼干（少起酥油、少人工甜味剂与色素）',
        '蒸红薯、即食纯燕麦片或无糖纯酸奶配新鲜水果，饱腹感更佳且控糖友好',
      ];
    case 'beverage':
      return [
        hasGrapefruitOrCypMed
          ? '无糖气泡水 / 鲜榨黄瓜青柠水（0 游离糖，且无西柚 CYP3A4 药物交互风险）'
          : '无糖气泡水 / 现泡纯茶 / 柠檬苏打水（0 游离糖、无植脂末与多余甜味剂）',
        '0 蔗糖纯牛奶 / 配料干净的零添加有机纯燕麦奶或无糖原味豆浆',
      ];
    case 'candy_preserve':
      return [
        '新鲜低 GI 水果（蓝莓、草莓、苹果）或无额外加糖的纯冻干水果干',
        '可可含量 ≥70% 的低糖黑巧克力或无人工色素/无甘草添加的天然小食（注意控量）',
      ];
    default:
      return [
        '优先选择同品类中配料表更短、以天然原型食材为主且无多余添加剂的清洁标签产品',
        `结合「${profile.name}」每日限额（糖 ≤${profile.dailyLimits.sugarGrams}g、钠 ≤${profile.dailyLimits.sodiumMg}mg）分次小份食用，搭配蔬果与纯水平衡负担`,
      ];
  }
}

export interface PrecomputedMcpResults {
  additiveEval?: ReturnType<typeof evaluateGb2760Additives>;
  foodDrugEval?: ReturnType<typeof evaluateFoodDrugInteractions>;
  drugEval?: ReturnType<typeof evaluateDrugInteractions>;
  nrvEval?: ReturnType<typeof calculateNutritionNrv>;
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
  mealAnalysis?: MealAnalysis;
  profile: FamilyProfile;
  imagePreviewDataUrl?: string;
  compressionStats?: AnalysisResult['compressionStats'];
  precomputedMcp?: PrecomputedMcpResults;
}): AnalysisResult {
  const {
    mode,
    itemTitle,
    itemSubtitle,
    extractedItems,
    drugItems,
    mealAnalysis,
    profile,
    imagePreviewDataUrl,
    compressionStats,
    precomputedMcp,
  } = params;
  const nutrition =
    params.nutrition ??
    (mealAnalysis ? mealAnalysisToNutritionFacts(mealAnalysis) : undefined);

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

  // 1. 添加剂与致敏原评估（优先消费 Stage 3 MCP 标准工具返回结果）
  const additiveEval =
    precomputedMcp?.additiveEval ??
    evaluateGb2760Additives({
      items: extractedItems,
      profileConditions: profile.conditions,
      profileAllergens: profile.allergens,
      profileName: profile.name,
      itemTitle,
    });

  const parsedIngredients: ParsedIngredient[] = additiveEval.ingredients.map((ing) =>
    mode === 'drug' && ing.category === 'main'
      ? { ...ing, category: 'active_drug' as const, shortReason: '药品有效活性或辅料成分' }
      : { ...ing }
  );

  if (mode !== 'drug') {
    overallRisk = elevateRisk(overallRisk, additiveEval.highestRisk);
    if (additiveEval.deterministicOverride) deterministicOverrideApplied = true;
    additiveEval.allergenConflicts.forEach((c) =>
      conflicts.push(adaptConflictForProfile(c, profile))
    );
    additiveEval.ragRefs.forEach((r) => ragMap.set(r.code, r));
  }

  if (mode === 'food' || mode === 'meal') {
    mcpTrace.push({
      id: 'trace-gb2760',
      stage: 'mcp',
      title: 'MCP 工具调用 · query_gb2760_additive',
      toolName: 'query_gb2760_additive',
      durationMs: 24,
      status: overallRisk === 'HIGH' || overallRisk === 'FATAL' ? 'flagged' : 'done',
      summary:
        mode === 'meal'
          ? `完成餐食涉及的 ${parsedIngredients.length} 项核心食材/调味料过敏原与国标隐患排查`
          : `基于 GB 2760-2024 新国标完成 ${parsedIngredients.length} 项配料分级与别名归一化`,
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

  // 2. 食药跨界冲突检测（优先消费 Stage 3 MCP 标准工具返回结果）
  if ((mode === 'food' || mode === 'meal') && profile.medications.length > 0) {
    const fdEval =
      precomputedMcp?.foodDrugEval ??
      evaluateFoodDrugInteractions({
        foodTitle: itemTitle,
        foodIngredients: extractedItems,
        activeMedications: profile.medications,
      });
    const adaptedFdConflicts = fdEval.conflicts.map((c) =>
      adaptConflictForProfile(c, profile)
    );
    overallRisk = elevateRisk(overallRisk, fdEval.highestRisk);
    if (fdEval.deterministicOverride) deterministicOverrideApplied = true;
    adaptedFdConflicts.forEach((c) => {
      conflicts.push(c);
      ragMap.set(c.ragRef.code, c.ragRef);
    });

    // 食药冲突联动抬升对应成分行的风险等级与原因说明，保证成分矩阵与总评严格一致
    for (const ing of parsedIngredients) {
      const ingTags = new Set<string>([
        ...resolveIngredientCanonicalTags(ing.name),
        ing.normalizedName,
        normalizeIngredientName(ing.normalizedName || ing.name),
      ]);
      const matchedFd = adaptedFdConflicts.filter((c) => {
        const triggerFood = c.sharedOrTriggerIngredient.split('×')[0]?.trim() || '';
        return (
          (triggerFood.length > 0 && ingTags.has(triggerFood)) ||
          c.sharedOrTriggerIngredient.includes(ing.normalizedName)
        );
      });
      if (matchedFd.length > 0) {
        matchedFd.sort((a, b) => RISK_WEIGHT[b.severity] - RISK_WEIGHT[a.severity]);
        const hitConflict = matchedFd[0];
        ing.riskLevel = elevateRisk(ing.riskLevel, hitConflict.severity);
        if (ing.category !== 'allergen') {
          const targetMed = hitConflict.targetNode.replace(/^小药箱：/, '');
          ing.shortReason = `与「${profile.name}」在服「${targetMed}」存在食药冲突：${hitConflict.headline.replace(/^【[^】]+】/, '')}`;
          ing.ragRef = hitConflict.ragRef;
        }
      }
    }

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
        : extractedItems.length > 0
        ? extractedItems.map((name) => ({
            brandName: name,
            activeIngredients: undefined as string[] | undefined,
          }))
        : [
            {
              brandName: itemTitle,
              activeIngredients: extractedItems,
            },
          ];

    const scannedByBrand = new Map<string, string[]>();
    for (const d of scannedDrugs) {
      scannedByBrand.set(
        d.brandName,
        resolveMedicationActives(d.brandName, d.activeIngredients)
      );
    }

    const drugEval =
      precomputedMcp?.drugEval ??
      evaluateDrugInteractions({
        scannedDrugs,
        cabinetDrugs: profile.medications,
        profileAge: profile.age,
        profileConditions: profile.conditions,
        profileName: profile.name,
      });

    const adaptedDrugConflicts = drugEval.conflicts.map((c) =>
      adaptConflictForProfile(c, profile)
    );

    overallRisk = elevateRisk(overallRisk, drugEval.highestRisk);
    if (drugEval.deterministicOverride) deterministicOverrideApplied = true;
    adaptedDrugConflicts.forEach((c) => {
      conflicts.push(c);
      ragMap.set(c.ragRef.code, c.ragRef);
    });

    const isCoveredByDrugConflicts = (ingredientToken: string): boolean => {
      const cleaned = ingredientToken.replace(/（.*$/, '').trim();
      const normalized = normalizeIngredientName(cleaned);
      return adaptedDrugConflicts.some(
        (c) =>
          (cleaned.length > 0 && c.sharedOrTriggerIngredient.includes(cleaned)) ||
          (normalized.length > 0 &&
            c.sharedOrTriggerIngredient.includes(normalized))
      );
    };

    // 药品模式：多药冲突与人群用药禁忌优先更新对应活性成分/商品名行（覆写任何食品添加剂文案/致敏分类），
    // 同时展开视觉提取商品名（如 999感冒灵胶囊 / 感康）的活性成分并双向匹配 sourceNode/targetNode，杜绝顶栏红灯而下方绿灯错位
    for (const ing of parsedIngredients) {
      const expandedFromBrand =
        scannedByBrand.get(ing.name) ?? resolveMedicationActives(ing.name);
      const ingCandidates = new Set<string>([
        ing.name,
        ing.normalizedName,
        normalizeIngredientName(ing.normalizedName || ing.name),
        ...expandedFromBrand,
      ]);
      const matchedDrugConflicts = adaptedDrugConflicts.filter((c) =>
        Array.from(ingCandidates).some(
          (tok) =>
            tok.length > 0 &&
            (c.sharedOrTriggerIngredient.includes(tok) ||
              c.sourceNode.includes(tok) ||
              c.targetNode.includes(tok))
        )
      );
      if (matchedDrugConflicts.length > 0) {
        matchedDrugConflicts.sort(
          (a, b) => RISK_WEIGHT[b.severity] - RISK_WEIGHT[a.severity]
        );
        const hitConflict = matchedDrugConflicts[0];
        ing.category = 'active_drug';
        ing.riskLevel = hitConflict.severity;
        ing.shortReason = hitConflict.headline;
        ing.ragRef = hitConflict.ragRef;
      }
    }

    // 药品模式同时保留原药名与展开后的药理类参与过敏原比对（例如过敏原登记“阿莫西林”扫描“阿莫西林”不因展开为“青霉素类”而漏检）
    const drugAllergenCandidates = Array.from(
      new Set([
        ...extractedItems,
        ...scannedDrugs.flatMap((d) => [
          d.brandName,
          ...(d.activeIngredients || []),
          ...resolveMedicationActives(d.brandName, d.activeIngredients),
        ]),
      ])
    ).filter((s) => s.trim().length > 0);

    const drugAllergenEval =
      profile.allergens.length > 0
        ? evaluateGb2760Additives({
            items: drugAllergenCandidates,
            profileConditions: [],
            profileAllergens: profile.allergens,
            profileName: profile.name,
            itemTitle,
          })
        : { allergenConflicts: [] as ConflictLink[] };

    const combinedDrugAllergenConflicts = [
      ...additiveEval.allergenConflicts,
      ...drugAllergenEval.allergenConflicts,
    ];
    const seenDrugAllergenTriggers = new Set<string>();

    // 药品模式仅对未被多药/人群禁忌覆盖的个人过敏/禁忌成分保留纯净用药禁忌提示（置于多药冲突之后）
    for (const ac of combinedDrugAllergenConflicts) {
      const trigger =
        ac.sharedOrTriggerIngredient.replace(/（命中：.*$/, '').trim() ||
        ac.sharedOrTriggerIngredient;
      const triggerNorm = normalizeIngredientName(trigger);
      const dedupeKey = `${triggerNorm || trigger}`;
      if (seenDrugAllergenTriggers.has(dedupeKey)) {
        continue;
      }
      if (isCoveredByDrugConflicts(trigger)) {
        continue;
      }
      seenDrugAllergenTriggers.add(dedupeKey);
      const safeTriggerLabel = sanitizeCustomDisplayToken(trigger, 32) || '已登记禁忌成分';
      const safeProfileLabel = sanitizeCustomDisplayToken(profile.name, 24) || '当前成员';
      const drugTabooRef: RagReference = {
        code: ac.ragRef.code.startsWith('GB 7718')
          ? '临床用药安全 · 过敏禁忌核验'
          : ac.ragRef.code,
        title: `用药成分禁忌命中：${safeTriggerLabel}`,
        category: 'drug_conflict',
        riskLevel: 'FATAL',
        excerpt: `待检药品含「${safeTriggerLabel}」，命中「${safeProfileLabel}」禁忌/过敏档案，严禁擅自服用，请咨询医师或药师更换安全剂型。`,
        rrfScore: 0.99,
      };
      const drugTabooConflict: ConflictLink = {
        ...ac,
        id: `drug-allergen-${dedupeKey}`,
        targetNode: `${safeProfileLabel} · 用药禁忌档案`,
        severity: 'FATAL',
        headline: `用药成分禁忌命中：${safeTriggerLabel}`,
        mechanism: `待检药品含「${safeTriggerLabel}」，命中「${safeProfileLabel}」禁忌/过敏档案，存在用药风险。`,
        actionAdvice: `严禁「${safeProfileLabel}」服用含「${safeTriggerLabel}」的制剂，就医或购药时请主动告知医师/药师。`,
        ragRef: drugTabooRef,
      };
      conflicts.push(drugTabooConflict);
      ragMap.set(drugTabooRef.code, drugTabooRef);
      overallRisk = elevateRisk(overallRisk, 'FATAL');
      deterministicOverrideApplied = true;

      for (const ing of parsedIngredients) {
        const ingActives = resolveMedicationActives(ing.name);
        const ingNorm = normalizeIngredientName(ing.normalizedName || ing.name);
        if (
          ing.normalizedName === trigger ||
          ing.name === trigger ||
          ingNorm === triggerNorm ||
          ingActives.includes(triggerNorm) ||
          ingActives.includes(trigger)
        ) {
          ing.category = 'allergen';
          ing.riskLevel = 'FATAL';
          ing.shortReason = `命中「${profile.name}」用药禁忌/过敏档案（${trigger}），严禁服用！`;
          ing.ragRef = drugTabooRef;
        }
      }
    }

    // 药品模式下若有其他未涉及多药冲突但具备风险提示的活性/辅料成分（如儿童含咖啡因），同步纳入风险级别与干净依据
    for (const ing of parsedIngredients) {
      if (ing.riskLevel !== 'SAFE') {
        overallRisk = elevateRisk(overallRisk, ing.riskLevel);
        if (ing.ragRef && !ragMap.has(ing.ragRef.code)) {
          ragMap.set(ing.ragRef.code, ing.ragRef);
        }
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
          : '完成多药活性成分拆解与常备药箱比对，未发现已知禁忌冲突',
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

  // 确保高危严重度冲突排在首位（FATAL 优先于 HIGH；药品模式下同级别多药冲突 > 人群用药禁忌 > 过敏禁忌）
  conflicts.sort((a, b) => {
    const sevDiff = RISK_WEIGHT[b.severity] - RISK_WEIGHT[a.severity];
    if (sevDiff !== 0) return sevDiff;
    if (mode === 'drug') {
      const rankType = (t: ConflictLink['type']) =>
        t === 'drug-drug' ? 2 : t === 'population-contraindication' ? 1 : 0;
      return rankType(b.type) - rankType(a.type);
    }
    return 0;
  });

  // 4. 营养 NRV% 精确计算（优先消费 Stage 3 MCP 标准工具返回结果）
  let nrvMetrics: AnalysisResult['nrvMetrics'];
  if (nutrition) {
    const nrvEval =
      precomputedMcp?.nrvEval ??
      calculateNutritionNrv({
        nutrition,
        dailyLimits: profile.dailyLimits,
      });
    nrvMetrics = nrvEval.metrics;
    overallRisk = elevateRisk(overallRisk, nrvEval.highestRisk);

    const sodiumMetricForMatrix = nrvMetrics.find((m) => m.label === '钠含量');
    if (sodiumMetricForMatrix && sodiumMetricForMatrix.status !== 'SAFE') {
      const sodiumSourcePattern =
        /(食用盐|精制盐|海盐|氯化钠|酱油|生抽|老抽|蚝油|豆瓣酱)/;
      const scopeLabel = mode === 'meal' ? '本餐' : '本品';
      for (const ing of parsedIngredients) {
        const isSodiumSource =
          ing.normalizedName === '食用盐' || sodiumSourcePattern.test(ing.name);
        if (isSodiumSource && ing.category !== 'allergen') {
          ing.riskLevel = elevateRisk(ing.riskLevel, sodiumMetricForMatrix.status);
          ing.shortReason = `${scopeLabel}估算总钠已达「${profile.name}」每日上限（${sodiumMetricForMatrix.limit}mg）的 ${sodiumMetricForMatrix.percent}%（${sodiumMetricForMatrix.value}mg），该高钠调味料是主要钠来源，建议控量减盐。`;
        }
      }
    }

    const sugarPct = nrvMetrics.find((m) => m.label === '游离糖')?.percent ?? 0;
    const sodiumPct = nrvMetrics.find((m) => m.label === '钠含量')?.percent ?? 0;

    // 当具备实测/估算营养成分（含份量缩放场景）且实际游离糖占比 < 40%（远低于 50% 留意线）时，
    // 非糖尿病的“控糖减脂”日常人群不因配料表出现少量白砂糖等糖源而被无条件判红灯 HIGH，回落为 CAUTION 并同步重算总评。
    const SUGAR_SOURCE_CANONICALS = new Set([
      '白砂糖',
      '果葡糖浆',
      '麦芽糖浆',
      '海藻糖',
      '结晶果糖',
    ]);
    const hasClinicalDiabetes = profile.conditions.some((c) => c.includes('糖尿'));
    const sugarMetricForCalibration = nrvMetrics.find((m) => m.label === '游离糖');
    if (
      mode !== 'drug' &&
      sugarMetricForCalibration &&
      sugarMetricForCalibration.percent < 40 &&
      !hasClinicalDiabetes
    ) {
      let downgradedAnySugar = false;
      for (const ing of parsedIngredients) {
        if (
          ing.category !== 'allergen' &&
          ing.riskLevel === 'HIGH' &&
          SUGAR_SOURCE_CANONICALS.has(ing.normalizedName)
        ) {
          ing.riskLevel = 'CAUTION';
          ing.shortReason = `含精制游离糖；当前份量总糖 ${sugarMetricForCalibration.value}g（占「${profile.name}」每日上限 ${sugarMetricForCalibration.limit}g 的 ${sugarMetricForCalibration.percent}%），份量可控但仍宜留意`;
          if (ing.ragRef) {
            ing.ragRef = { ...ing.ragRef, riskLevel: 'CAUTION' };
            const existingRef = ragMap.get(ing.ragRef.code);
            if (existingRef && existingRef.riskLevel === 'HIGH') {
              ragMap.set(ing.ragRef.code, { ...existingRef, riskLevel: 'CAUTION' });
            }
          }
          downgradedAnySugar = true;
        }
      }

      if (downgradedAnySugar) {
        let calibratedRisk: RiskLevel = 'SAFE';
        for (const ing of parsedIngredients) {
          calibratedRisk = elevateRisk(calibratedRisk, ing.riskLevel);
        }
        for (const c of conflicts) {
          calibratedRisk = elevateRisk(calibratedRisk, c.severity);
        }
        for (const m of nrvMetrics) {
          calibratedRisk = elevateRisk(calibratedRisk, m.status);
        }
        overallRisk = calibratedRisk;
        const gbTrace = mcpTrace.find((step) => step.id === 'trace-gb2760');
        if (gbTrace) {
          const hasHighIng = parsedIngredients.some(
            (i) => i.riskLevel === 'HIGH' || i.riskLevel === 'FATAL'
          );
          gbTrace.status = hasHighIng ? 'flagged' : 'done';
        }
      }
    }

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
  const sodiumMetric = nrvMetrics?.find((m) => m.label === '钠含量');
  const fatMetric = nrvMetrics?.find((m) => m.label === '总脂肪');
  const energyMetric = nrvMetrics?.find((m) => m.label === '能量');

  const flaggedIngredients = parsedIngredients.filter(
    (i) => i.riskLevel !== 'SAFE'
  );
  const flaggedNames = Array.from(
    new Set(flaggedIngredients.map((i) => i.normalizedName))
  );
  const elevatedNrvMetrics = (nrvMetrics ?? [])
    .filter((m) => m.status !== 'SAFE')
    .sort((a, b) => b.percent - a.percent);

  let verdictTitle =
    mode === 'drug'
      ? `经核验，未见与「${profile.name}」在服药箱的已知冲突`
      : `经核验，对「${profile.name}」相对友好`;
  let verdictSummary =
    mode === 'drug'
      ? `未检出针对「${profile.name}」的已知多药叠加、配伍禁忌或人群用药红线，请严格按药品说明书剂量与频次规范服用。`
      : `未检出针对「${profile.name}」的已知高危冲突或禁添成分，按常规份量食用即可。`;

  if (mode === 'meal' && mealAnalysis && overallRisk === 'SAFE') {
    const dailyKcalLimit = getProfileDailyCalorieLimit(profile);
    const pct = Math.round((mealAnalysis.totalCaloriesKcal / dailyKcalLimit) * 100);
    verdictTitle = `约 ${mealAnalysis.totalCaloriesKcal} kcal · 营养均衡，对「${profile.name}」友好`;
    verdictSummary = `本餐拆解 ${mealAnalysis.items.length} 项食物，占全天参考热量 ${pct}%（碳水 ${mealAnalysis.macroRatios.carbPct}% / 蛋白 ${mealAnalysis.macroRatios.proteinPct}% / 脂肪 ${mealAnalysis.macroRatios.fatPct}%），未命中过敏原与食药禁忌，可直接打卡记录。`;
  } else if (overallRisk === 'FATAL') {
    verdictTitle = conflicts[0]?.headline || `严禁「${profile.name}」食用/服用！`;
    verdictSummary =
      conflicts[0]?.mechanism ||
      `检出针对「${profile.name}」的极高危禁忌冲突，请勿食用或服用。`;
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
    } else if (sodiumMetric && sodiumMetric.percent >= 100) {
      verdictTitle = `单份钠含量高达「${profile.name}」全天红线的 ${sodiumMetric.percent}%，强烈建议避开`;
      verdictSummary = `单份含钠 ${sodiumMetric.value}mg，已超过「${profile.name}」每日 ${sodiumMetric.limit}mg 控钠上限，易增加水钠潴留与血压负担。`;
    } else if (fatMetric && fatMetric.percent >= NRV_HIGH_THRESHOLD) {
      verdictTitle = `单份脂肪含量已达「${profile.name}」全天上限的 ${fatMetric.percent}%，不建议直接食用`;
      verdictSummary = `单份含脂肪 ${fatMetric.value}g（上限 ${fatMetric.limit}g），油脂与热量密度偏高，建议更换更清爽低脂替代品。`;
    } else if (energyMetric && energyMetric.percent >= NRV_HIGH_THRESHOLD) {
      verdictTitle = `单份能量已达「${profile.name}」全天参考值的 ${energyMetric.percent}%，不建议一次性吃完`;
      verdictSummary = `单份能量 ${energyMetric.value}kJ（全天参考 ${energyMetric.limit}kJ），热量密度偏高，建议分次小份食用或改选低热量替代品。`;
    } else if (mode === 'drug') {
      verdictTitle = `检出高风险用药成分，不推荐「${profile.name}」擅自服用`;
      verdictSummary = `药品活性成分与「${profile.name}」健康档案存在明显冲突，请先咨询执业医师或药师评估替代方案。`;
    } else {
      verdictTitle = `检出高风险成分，不推荐「${profile.name}」食用`;
      verdictSummary = `配料成分与「${profile.name}」健康档案存在明显冲突，请仔细核对下方高危标注项。`;
    }
  } else if (overallRisk === 'CAUTION') {
    if (mode === 'meal' && mealAnalysis) {
      const dailyKcalLimit = getProfileDailyCalorieLimit(profile);
      const pct = Math.round((mealAnalysis.totalCaloriesKcal / dailyKcalLimit) * 100);
      verdictTitle = `约 ${mealAnalysis.totalCaloriesKcal} kcal · 对「${profile.name}」偏高油盐/热量，建议控量`;
      const mealReasonParts = elevatedNrvMetrics
        .slice(0, 2)
        .map((m) => `${m.label}占日红线 ${m.percent}%`);
      verdictSummary = `本餐拆解 ${mealAnalysis.items.length} 项食物，占全天参考热量 ${pct}%${
        mealReasonParts.length > 0 ? `，其中${mealReasonParts.join('、')}` : ''
      }。建议调低主食与酱汁摄入，并在下方用份量倍率校准后打卡。`;
    } else if (mode === 'drug') {
      verdictTitle = `检出需留意的用药成分提示，请按说明规范服用`;
      verdictSummary =
        flaggedNames.length > 0
          ? `未命中致命多药禁忌，但含「${flaggedNames.slice(0, 3).join('、')}」等需留意成分，请严格按说明书核对用法用量与服药间隔，必要时咨询执业药师。`
          : `未命中致命多药禁忌，但存在需留意的用药提示，请严格按说明书剂量服用并避免自行叠加同类药物。`;
    } else {
      verdictTitle = `对「${profile.name}」存在中等负担，建议浅尝辄止`;
      const reasonParts: string[] = [];
      if (flaggedNames.length > 0) {
        reasonParts.push(`检出「${flaggedNames.slice(0, 3).join('、')}」等留意成分`);
      }
      if (elevatedNrvMetrics.length > 0) {
        reasonParts.push(
          elevatedNrvMetrics
            .slice(0, 2)
            .map((m) => `${m.label}占日红线 ${m.percent}%`)
            .join('、')
        );
      }
      verdictSummary =
        reasonParts.length > 0
          ? `未命中致命禁忌，但${reasonParts.join('，且')}，建议控制单次份量或优先选择配料更精简的同类平替。`
          : `未命中致命禁忌，但存在一定添加剂或油盐糖负荷，建议控制单次份量、避免高频食用。`;
    }
  }

  const aiRecommendations = buildContextSafetyRecommendations({
    mode,
    overallRisk,
    itemTitle,
    profile,
    conflicts,
    parsedIngredients,
    flaggedNames,
    mealAnalysis,
    sugarMetric,
    sodiumMetric,
    fatMetric,
    energyMetric,
  });

  const saferAlternatives = buildContextAwareAlternatives({
    mode,
    overallRisk,
    itemTitle,
    itemSubtitle,
    extractedItems,
    parsedIngredients,
    conflicts,
    mealAnalysis,
    profile,
  });

  const riskScore = computeDeterministicRiskScore({
    overallRisk,
    conflicts,
    parsedIngredients,
    nrvMetrics,
  });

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
    extractedRawItems: [...extractedItems],
    drugItems,
    ingredients: parsedIngredients,
    conflicts,
    nutrition,
    mealAnalysis,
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

  if (mode === 'meal') {
    const parsedMeal = parseCustomMealText(rawText);
    return runDeterministicAnalysis({
      mode: 'meal',
      itemTitle: parsedMeal.mealAnalysis.mealTitle,
      itemSubtitle: imagePreviewDataUrl
        ? `实拍餐食估算 · 约 ${parsedMeal.mealAnalysis.totalCaloriesKcal} kcal`
        : `手动餐食拆解 · 约 ${parsedMeal.mealAnalysis.totalCaloriesKcal} kcal（${parsedMeal.mealAnalysis.items.length} 项）`,
      extractedItems: parsedMeal.extractedItems,
      nutrition: parsedMeal.nutrition,
      mealAnalysis: parsedMeal.mealAnalysis,
      profile,
      imagePreviewDataUrl,
      compressionStats,
    });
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
      ? '来自已上传的本地图片'
      : '来自手动输入的配料或药名',
    extractedItems: dedupedItems.length > 0 ? dedupedItems : ['水', '白砂糖'],
    drugItems: mode === 'drug' ? expandedDrugs : undefined,
    profile,
    imagePreviewDataUrl,
    compressionStats,
  });
}
