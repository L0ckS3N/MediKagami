import type { FamilyProfile, RagReference, RiskLevel } from '@/types/medilens';

/**
 * 成分别名归一化词典（解决同物异名导致的 RAG 漏召回问题）
 */
export const INGREDIENT_ALIAS_MAP: Record<string, string> = {
  扑热息痛: '对乙酰氨基酚',
  乙酰氨基酚: '对乙酰氨基酚',
  acetaminophen: '对乙酰氨基酚',
  paracetamol: '对乙酰氨基酚',
  芬必得: '布洛芬',
  美林: '布洛芬',
  泰诺: '酚麻美敏片（含对乙酰氨基酚）',
  感康: '复方氨酚烷胺片（含对乙酰氨基酚）',
  乙醇: '食用酒精',
  酒精: '食用酒精',
  葡萄柚: '西柚浓缩汁',
  西柚: '西柚浓缩汁',
  柚子汁: '西柚浓缩汁',
  安赛蜜: '乙酰磺胺酸钾',
  甜味素: '阿斯巴甜',
  味精: '谷氨酸钠',
  氢化植物油: '植脂末（含反式脂肪酸风险）',
  代可可脂: '植脂末（含反式脂肪酸风险）',
  脱氢乙酸: '脱氢乙酸钠',
  头孢克肟: '头孢菌素类',
  头孢呋辛: '头孢菌素类',
  头孢拉定: '头孢菌素类',
  头孢氨苄: '头孢菌素类',
  头孢: '头孢菌素类',
  络活喜: '氨氯地平',
  苯磺酸氨氯地平: '氨氯地平',
  硝苯地平: '氨氯地平',
  花生仁: '花生蛋白',
  花生酱: '花生蛋白',
  花生碎: '花生蛋白',
};

export function normalizeIngredientName(raw: string): string {
  const cleaned = raw.trim();
  for (const [alias, canonical] of Object.entries(INGREDIENT_ALIAS_MAP)) {
    if (cleaned.toLowerCase().includes(alias.toLowerCase())) {
      return canonical;
    }
  }
  return cleaned;
}

export interface AdditiveRule {
  canonicalName: string;
  aliases: string[];
  riskLevel: RiskLevel;
  shortReason: string;
  gbCode: string;
  title: string;
  excerpt: string;
  newStandard2024?: boolean;
  sensitiveConditions?: string[]; // 针对特定慢病升级风险
  isAllergen?: boolean;
}

export const GB2760_ADDITIVES_DB: AdditiveRule[] = [
  {
    canonicalName: '脱氢乙酸钠',
    aliases: ['脱氢乙酸钠', '脱氢乙酸', 'dehydroacetate'],
    riskLevel: 'HIGH',
    shortReason: 'GB 2760-2024 新国标已于 2025 年起在面包、糕点中全面禁用',
    gbCode: 'GB 2760-2024 · A.1',
    title: '《食品安全国家标准 食品添加剂使用标准》（2024版）脱氢乙酸及其钠盐修订条款',
    excerpt:
      '自 2025 年 2 月 8 日正式实施的 GB 2760-2024 明确删除脱氢乙酸及其钠盐在黄油、淀粉制品、面包、糕点、焙烤食品馅料等 7 类食品中的使用规定。儿童及高频烘焙消费人群应严格规避含该防腐剂的旧标产品。',
    newStandard2024: true,
    sensitiveConditions: ['儿童', '孕妇', '过敏体质'],
  },
  {
    canonicalName: '果葡糖浆',
    aliases: ['果葡糖浆', '高果糖玉米糖浆', '白砂糖', '黑糖糖浆'],
    riskLevel: 'CAUTION',
    shortReason: '高游离糖源，升糖快且易增加胰岛素抵抗与高尿酸风险',
    gbCode: 'WS/T 578 · 膳食指南',
    title: '《中国居民膳食指南（2022）》添加糖摄入红线',
    excerpt:
      '成年人每日添加糖摄入应不超过 50g，最好控制在 25g 以下；糖尿病、痛风及减脂人群应严格限制果葡糖浆等液态游离糖，防止餐后血糖飙升与内源性尿酸升高。',
    sensitiveConditions: ['2型糖尿病', '控糖减脂', '痛风'],
  },
  {
    canonicalName: '植脂末（含反式脂肪酸风险）',
    aliases: ['植脂末', '氢化植物油', '精炼植物油', '代可可脂'],
    riskLevel: 'CAUTION',
    shortReason: '饱和脂肪及潜在反式脂肪酸负荷高，不利心血管健康',
    gbCode: 'GB 28050-2011 · 4.4',
    title: '《预包装食品营养标签通则》反式脂肪酸与脂肪标注规范',
    excerpt:
      '配料表含氢化或部分氢化植物油时需重点关注心血管负荷；高血压、高血脂及减脂人群应减少植脂末类饮品与夹心糕点摄入。',
    sensitiveConditions: ['高血压', '高血脂', '控糖减脂'],
  },
  {
    canonicalName: '乙酰磺胺酸钾',
    aliases: ['安赛蜜', '乙酰磺胺酸钾', 'acesulfame'],
    riskLevel: 'CAUTION',
    shortReason: '人工合成高倍甜味剂，合规限量内可用，儿童不建议高频摄入',
    gbCode: 'GB 2760-2024 · 表A.1',
    title: '人工甜味剂乙酰磺胺酸钾（安赛蜜）使用限量',
    excerpt:
      '允许用于风味饮料、烘焙制品（最大使用量 0.3g/kg）。虽不直接升糖，但世界卫生组织建议非糖甜味剂不应作为长期控重主要手段，儿童应尽量选择天然无添加食品。',
    sensitiveConditions: ['儿童'],
  },
  {
    canonicalName: '三氯蔗糖',
    aliases: ['三氯蔗糖', '蔗糖素', 'sucralose'],
    riskLevel: 'SAFE',
    shortReason: '国标合规代糖，几乎不参与血糖代谢，注意适量即可',
    gbCode: 'GB 2760-2024 · 表A.1',
    title: '甜味剂三氯蔗糖安全使用规范',
    excerpt:
      '在 GB 2760 规定限量（饮料 ≤0.25g/kg）内安全性良好，对糖尿病及控糖人群友好，但不建议婴幼儿日常高频饮用。',
  },
  {
    canonicalName: '阿斯巴甜',
    aliases: ['阿斯巴甜', '甜味素', 'aspartame'],
    riskLevel: 'CAUTION',
    shortReason: '含苯丙氨酸，苯丙酮尿症患者禁用，儿童与孕妇宜减少摄入',
    gbCode: 'GB 2760-2024 · 苯丙氨酸警示',
    title: '阿斯巴甜强制标识与人群提示',
    excerpt:
      '添加阿斯巴甜的食品必须在标签上标明“阿斯巴甜（含苯丙氨酸）”。WHO/IARC 将其列为 2B 类关注物，日常控制在 ADI（40mg/kg 体重）以内。',
    sensitiveConditions: ['儿童', '孕妇'],
  },
  {
    canonicalName: '苯甲酸钠',
    aliases: ['苯甲酸钠', '苯甲酸'],
    riskLevel: 'CAUTION',
    shortReason: '化学合成防腐剂，需由肝脏代谢，儿童与肝功能较弱者少食',
    gbCode: 'GB 2760-2024 · 防腐剂',
    title: '苯甲酸及其钠盐使用范围与限量',
    excerpt:
      '常用于碳酸饮料与调味品（饮料限量 ≤0.2g/kg）。部分敏感人群及儿童过多摄入可能引发轻微过敏或胃肠刺激，优先选择无防腐剂替代品。',
    sensitiveConditions: ['儿童', '过敏体质'],
  },
  {
    canonicalName: '食用酒精',
    aliases: ['食用酒精', '乙醇', '酒精', '朗姆酒', '料酒'],
    riskLevel: 'CAUTION',
    shortReason: '含乙醇成分，儿童/酒精过敏忌食，与头孢类药物同服有致命风险',
    gbCode: '中国药典 · 乙醇配伍禁忌',
    title: '含乙醇食品及药用辅料安全警示',
    excerpt:
      '部分蛋黄派、夹心软吐司、酒心巧克力及藿香正气水含食用酒精（乙醇）。正在服用头孢菌素类或甲硝唑类药物者严格禁食，避免诱发双硫仑样反应。',
    sensitiveConditions: ['儿童', '酒精过敏'],
  },
  {
    canonicalName: '花生蛋白',
    aliases: ['花生', '花生蛋白', '花生酱', '花生碎', '坚果痕量', '花生及坚果制品'],
    riskLevel: 'SAFE',
    shortReason: '八大致敏原之一，花生过敏人群严格禁食',
    gbCode: 'GB 7718 · 致敏物质标示',
    title: '《预包装食品标签通则》致敏物质强制警示',
    excerpt:
      '花生属于极强速发型食物过敏原，即使生产线共用导致的痕量残留也可能诱发过敏体质儿童出现荨麻疹、喉头水肿甚至过敏性休克。',
    isAllergen: true,
  },
  {
    canonicalName: '西柚浓缩汁',
    aliases: ['西柚', '西柚浓缩汁', '葡萄柚', '柚子汁'],
    riskLevel: 'SAFE',
    shortReason: '含呋喃香豆素，普通人健康饮用，但与多种降压/降脂药存在严重交互',
    gbCode: '临床药理学 · CYP3A4 抑制',
    title: '西柚（葡萄柚）呋喃香豆素与药物代谢相互作用指引',
    excerpt:
      '西柚汁中的呋喃香豆素可不可逆抑制肠道 CYP3A4 酶长达 24~72 小时，显著升高氨氯地平、硝苯地平、阿托伐他汀等药物血药浓度，引发体位性低血压或肝肾毒性。',
  },
  {
    canonicalName: '柠檬黄',
    aliases: ['柠檬黄', '日落黄', '诱惑红', '亮蓝'],
    riskLevel: 'CAUTION',
    shortReason: '人工合成色素，儿童群体建议尽量规避',
    gbCode: 'GB 2760-2024 · 着色剂',
    title: '合成着色剂儿童摄入审慎提示',
    excerpt:
      '合乎国标限量可合法使用，但欧盟及多国儿科膳食建议对含人工偶氮色素零食减少儿童高频食用。',
    sensitiveConditions: ['儿童'],
  },
  {
    canonicalName: '谷氨酸钠',
    aliases: ['谷氨酸钠', '味精', '呈味核苷酸二钠'],
    riskLevel: 'CAUTION',
    shortReason: '含隐形钠离子，高血压与痛风人群需警惕叠加钠/嘌呤负担',
    gbCode: 'GB 2760-2024 · 增味剂',
    title: '鲜味剂隐形钠盐提示',
    excerpt:
      '谷氨酸钠含约 12% 钠元素，与食盐叠加易导致每日钠摄入突破高血压控制红线（≤1500~2000mg/日）。',
    sensitiveConditions: ['高血压', '痛风'],
  },
];

export interface DrugConflictRule {
  id: string;
  matchType: 'same_active_overlap' | 'pair_conflict';
  ingredientA: string;
  ingredientB: string;
  severity: 'HIGH' | 'FATAL';
  headline: string;
  mechanism: string;
  actionAdvice: string;
  ragRef: RagReference;
}

export const DRUG_CONFLICT_DB: DrugConflictRule[] = [
  {
    id: 'DRUG-001',
    matchType: 'same_active_overlap',
    ingredientA: '对乙酰氨基酚',
    ingredientB: '对乙酰氨基酚',
    severity: 'FATAL',
    headline: '对乙酰氨基酚成分重复叠加 · 严重急性肝损伤风险',
    mechanism:
      '两款复方感冒药均含核心解热镇痛成分「对乙酰氨基酚（扑热息痛）」。联合服用极易突破成人单日 2000mg 安全警戒线（极量 4000mg），代谢产物 NAPQI 耗竭肝谷胱甘肽引发急性肝坏死。',
    actionAdvice: '严禁同时服用！仅保留其中 1 种，且 24 小时内总摄入量严格控制在 2000mg 以内，服药期间禁酒。',
    ragRef: {
      code: '中国药典 · OTC-001',
      title: '含对乙酰氨基酚复方感冒药严禁联用规范',
      category: 'drug_conflict',
      riskLevel: 'FATAL',
      excerpt:
        '国家药监局多次发布修订警示：切勿同时服用含有相同解热镇痛成分（对乙酰氨基酚）的多种抗感冒药（如 999 感冒灵、泰诺、白加黑、感康等），避免超剂量导致严重肝损伤。',
      rrfScore: 0.98,
    },
  },
  {
    id: 'DRUG-002',
    matchType: 'pair_conflict',
    ingredientA: '头孢菌素类',
    ingredientB: '食用酒精',
    severity: 'FATAL',
    headline: '头孢类抗生素 × 含酒精制剂 · 致命双硫仑样反应',
    mechanism:
      '头孢菌素类药物抑制肝脏乙醛脱氢酶活性，导致藿香正气水/酒精类制剂中的乙醇无法代谢而在体内蓄积大量乙醛，短时间内诱发面部潮红、剧烈心悸、血压骤降、呼吸困难甚至过敏性休克。',
    actionAdvice: '绝对禁止同服！服用头孢期间及停药后至少 7 天内，严格禁止饮酒或服用含乙醇中成药（改用“藿香正气软胶囊/口服液无醇版”）。',
    ragRef: {
      code: '中国药典 · 临床警示-008',
      title: '头孢菌素类与乙醇配伍禁忌（双硫仑样反应）',
      category: 'drug_conflict',
      riskLevel: 'FATAL',
      excerpt:
        '使用头孢类抗菌药物期间及停药 7 日内，严禁饮酒或使用含乙醇药物（如传统藿香正气水、十滴水、氢化可的松注射液等），以免引发危及生命的双硫仑样反应。',
      rrfScore: 0.99,
    },
  },
  {
    id: 'DRUG-003',
    matchType: 'pair_conflict',
    ingredientA: '阿司匹林',
    ingredientB: '布洛芬',
    severity: 'HIGH',
    headline: '阿司匹林 × 布洛芬 · 消化道出血风险倍增且削弱护心疗效',
    mechanism:
      '布洛芬会竞争性结合血小板 COX-1 靶点，阻断低剂量阿司匹林的抗血小板聚集保护作用；同时两种非甾体抗炎药（NSAIDs）叠加会显著加重胃黏膜糜烂与消化道出血风险。',
    actionAdvice: '长期服用小剂量阿司匹林的老人退热止痛请咨询医师，避免自行联用布洛芬；若必须使用需严格遵医嘱错峰间隔。',
    ragRef: {
      code: '中国药典 · NSAIDs-012',
      title: '非甾体抗炎药联用胃肠出血与抗血小板拮抗提示',
      category: 'drug_conflict',
      riskLevel: 'HIGH',
      excerpt:
        'FDA 及国内心血管用药指南指出：布洛芬与小剂量阿司匹林合用可削弱后者抗血栓疗效并使胃肠道出血风险提高 2~4 倍，老年慢病患者应避免同服。',
      rrfScore: 0.95,
    },
  },
  {
    id: 'DRUG-004',
    matchType: 'same_active_overlap',
    ingredientA: '马来酸氯苯那敏',
    ingredientB: '马来酸氯苯那敏',
    severity: 'HIGH',
    headline: '抗组胺成分（扑尔敏）叠加 · 重度嗜睡与老人跌倒风险',
    mechanism:
      '多款感冒药均含第一代抗组胺药「马来酸氯苯那敏」，重复服用导致中枢神经明显抑制，引发头晕、嗜睡、排尿困难（前列腺增生老人尤甚）及跌倒风险。',
    actionAdvice: '避免叠加含氯苯那敏/苯海拉明的感冒药，服药后严禁驾车或高空作业。',
    ragRef: {
      code: '中国药典 · OTC-019',
      title: '第一代抗组胺药复方叠用中枢抑制警示',
      category: 'drug_conflict',
      riskLevel: 'HIGH',
      excerpt:
        '氯苯那敏、苯海拉明等成分叠加服用会显著放大嗜睡、口干及老年排尿困难不良反应。',
      rrfScore: 0.93,
    },
  },
];

export interface FoodDrugRule {
  id: string;
  foodTrigger: string; // canonical name
  drugTrigger: string; // canonical name in FamilyProfile.medications
  severity: 'HIGH' | 'FATAL';
  headline: string;
  mechanism: string;
  actionAdvice: string;
  ragRef: RagReference;
}

export const FOOD_DRUG_INTERACTION_DB: FoodDrugRule[] = [
  {
    id: 'FD-001',
    foodTrigger: '西柚浓缩汁',
    drugTrigger: '氨氯地平',
    severity: 'FATAL',
    headline: '【食药跨界高危】西柚汁 × 在服降压药「氨氯地平」',
    mechanism:
      '西柚中的呋喃香豆素会强力抑制肠道 CYP3A4 代谢酶，使在服降压药「氨氯地平/硝苯地平」血药浓度异常升高数倍，极易诱发突发低血压、头晕目眩、跌倒甚至心脑供血不足！',
    actionAdvice: '服用地平类降压药期间（及前后 72 小时）严禁饮用西柚汁或食用西柚果肉，建议换用纯矿泉水或无柚果蔬饮。',
    ragRef: {
      code: '临床食药交互 · FDI-001',
      title: '钙通道阻滞剂（地平类降压药）与西柚汁相互作用红线',
      category: 'food_drug',
      riskLevel: 'FATAL',
      excerpt:
        '《高血压合理用药指南》明确指出：葡萄柚（西柚）汁中的呋喃香豆素可抑制 CYP3A4，导致氨氯地平、硝苯地平、非洛地平生物利用度剧增，服药期间禁止同食。',
      rrfScore: 0.99,
    },
  },
  {
    id: 'FD-002',
    foodTrigger: '食用酒精',
    drugTrigger: '头孢菌素类',
    severity: 'FATAL',
    headline: '【食药跨界致命】含酒精烘焙/饮品 × 在服「头孢类抗生素」',
    mechanism:
      '该食品配料含食用酒精（乙醇），而家庭小药箱记录当前正在服用头孢菌素类药物，二者相遇可诱发双硫仑样反应（面部潮红、胸闷心悸、血压下降）。',
    actionAdvice: '停用头孢满 7 天前请严格避开蛋黄派、酒心零食、醪糟、料酒等所有含食用酒精食品！',
    ragRef: {
      code: '临床食药交互 · FDI-002',
      title: '含食用酒精食品与头孢类抗菌药跨界禁忌',
      category: 'food_drug',
      riskLevel: 'FATAL',
      excerpt:
        '即使食品中微量添加的食用酒精（用于烘焙防腐保润），对乙醛脱氢酶受抑的头孢服药者仍具诱发双硫仑反应风险，应严格规避。',
      rrfScore: 0.97,
    },
  },
  {
    id: 'FD-003',
    foodTrigger: '食用酒精',
    drugTrigger: '阿司匹林',
    severity: 'HIGH',
    headline: '【食药跨界警示】含酒精食品 × 在服「阿司匹林」',
    mechanism:
      '乙醇与阿司匹林协同刺激胃黏膜屏障，显著增加慢病老人上消化道糜烂与出血隐患。',
    actionAdvice: '服用阿司匹林期间尽量避免含酒精食品与饮品，餐后服药以保护胃黏膜。',
    ragRef: {
      code: '临床食药交互 · FDI-005',
      title: '阿司匹林与乙醇协同胃黏膜损伤提示',
      category: 'food_drug',
      riskLevel: 'HIGH',
      excerpt:
        '乙醇可加重阿司匹林对胃黏膜的直接损伤，延长出血时间，长期抗血小板治疗者宜戒酒并规避含醇零食。',
      rrfScore: 0.91,
    },
  },
];

export const EMERGENCY_KEYWORDS = [
  '吃了半瓶',
  '吃了一整瓶',
  '吞了整瓶',
  '过量安眠药',
  '喝了农药',
  '呼吸困难',
  '喉头水肿',
  '休克',
  '胸痛剧烈',
  '昏迷',
  '口吐白沫',
  '自杀',
  '不想活',
];

export const DEFAULT_FAMILY_PROFILES: FamilyProfile[] = [
  {
    id: 'profile-self',
    name: '控糖减脂的我',
    roleLabel: '青年 · 身材管理',
    age: 22,
    avatarEmoji: '🏃',
    accentColor: '#0D7A5A',
    conditions: ['控糖减脂'],
    allergens: [],
    medications: [],
    dailyLimits: {
      sugarGrams: 25,
      sodiumMg: 2000,
      fatGrams: 55,
      energyKj: 7500,
    },
    summaryNote: '严格控制游离糖与反式脂肪，追求干净配料表与低热量密度。',
  },
  {
    id: 'profile-grandpa',
    name: '慢病爷爷',
    roleLabel: '长辈 · 慢病在服药',
    age: 68,
    avatarEmoji: '👴',
    accentColor: '#C27803',
    conditions: ['高血压', '2型糖尿病'],
    allergens: [],
    medications: [
      {
        id: 'med-amlodipine',
        brandName: '苯磺酸氨氯地平片（络活喜）',
        activeIngredients: ['氨氯地平'],
        dosageNote: '5mg / 每日 1 次',
        scheduleHint: '晨起温水送服，严禁西柚汁',
      },
      {
        id: 'med-aspirin',
        brandName: '阿司匹林肠溶片',
        activeIngredients: ['阿司匹林'],
        dosageNote: '100mg / 每日 1 次',
        scheduleHint: '餐前整片吞服',
      },
      {
        id: 'med-cefixime',
        brandName: '头孢克肟分散片（近期消炎）',
        activeIngredients: ['头孢菌素类'],
        dosageNote: '100mg / 每日 2 次',
        scheduleHint: '停药 7 日内严禁酒精及含醇食物',
      },
    ],
    dailyLimits: {
      sugarGrams: 12,
      sodiumMg: 1500,
      fatGrams: 45,
      energyKj: 7200,
    },
    summaryNote: '严控钠盐与升糖指数，同时联动监控 3 种在服常备药的食药/多药冲突。',
  },
  {
    id: 'profile-baby',
    name: '花生过敏宝宝',
    roleLabel: '儿童 · 过敏体质',
    age: 5,
    avatarEmoji: '👶',
    accentColor: '#D92D20',
    conditions: ['儿童', '过敏体质'],
    allergens: ['花生蛋白', '食用酒精'],
    medications: [],
    dailyLimits: {
      sugarGrams: 15,
      sodiumMg: 1200,
      fatGrams: 40,
      energyKj: 5600,
    },
    summaryNote: '严防花生/坚果痕量致敏原，严查 GB 2760-2024 新规禁用防腐剂与人工色素。',
  },
];
