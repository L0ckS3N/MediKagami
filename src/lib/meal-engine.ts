import type {
  FamilyProfile,
  MealAnalysis,
  MealFoodItem,
  MealSlot,
  NutritionFacts,
} from '@/types/medilens';

export const KCAL_TO_KJ = 4.184;

export function kjToKcal(kj: number): number {
  if (!Number.isFinite(kj)) return 0;
  return Math.max(0, Math.round(kj / KCAL_TO_KJ));
}

export function kcalToKj(kcal: number): number {
  if (!Number.isFinite(kcal)) return 0;
  return Math.max(0, Math.round(kcal * KCAL_TO_KJ));
}

export function round1(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function safeNonNegative(n: number | undefined | null, fallback = 0): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : fallback;
}

const DEFAULT_SERVER_TIMEZONE = 'Asia/Shanghai';

function resolveDefaultTimeZone(explicitTimeZone?: string): string {
  if (explicitTimeZone && explicitTimeZone.trim().length > 0) {
    return explicitTimeZone.trim();
  }
  if (typeof window !== 'undefined') {
    try {
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (browserTz) return browserTz;
    } catch {
      // ignore and fall back
    }
    return DEFAULT_SERVER_TIMEZONE;
  }
  const envTz =
    typeof process !== 'undefined' && process.env?.TZ?.trim()
      ? process.env.TZ.trim()
      : '';
  return envTz || DEFAULT_SERVER_TIMEZONE;
}

function formatDateKeyInZone(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (year && month && day) {
    return `${year}-${month}-${day}`;
  }
  return formatter.format(date);
}

function getHourInZone(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    hour12: false,
    hourCycle: 'h23',
  }).formatToParts(date);
  const hourStr = parts.find((p) => p.type === 'hour')?.value;
  const parsed = Number.parseInt(hourStr ?? '', 10);
  if (Number.isFinite(parsed)) {
    return parsed % 24;
  }
  return date.getHours();
}

export function getLocalDateKey(
  now: Date = new Date(),
  timeZone?: string
): string {
  const tz = resolveDefaultTimeZone(timeZone);
  try {
    return formatDateKeyInZone(now, tz);
  } catch {
    try {
      return formatDateKeyInZone(now, DEFAULT_SERVER_TIMEZONE);
    } catch {
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
}

export function suggestMealSlotByHour(
  now: Date = new Date(),
  timeZone?: string
): MealSlot {
  const tz = resolveDefaultTimeZone(timeZone);
  let hour: number;
  try {
    hour = getHourInZone(now, tz);
  } catch {
    try {
      hour = getHourInZone(now, DEFAULT_SERVER_TIMEZONE);
    } catch {
      hour = now.getHours();
    }
  }
  if (hour >= 5 && hour < 10) return 'breakfast';
  if (hour >= 10 && hour < 14) return 'lunch';
  if (hour >= 17 && hour < 21) return 'dinner';
  return 'snack';
}

export const MEAL_SLOT_META: Record<
  MealSlot,
  { label: string; shortLabel: string; targetPctHint: string; order: number }
> = {
  breakfast: {
    label: '早餐',
    shortLabel: '早',
    targetPctHint: '建议占全天 25%~30%',
    order: 0,
  },
  lunch: {
    label: '午餐',
    shortLabel: '午',
    targetPctHint: '建议占全天 35%~40%',
    order: 1,
  },
  dinner: {
    label: '晚餐',
    shortLabel: '晚',
    targetPctHint: '建议占全天 25%~30%',
    order: 2,
  },
  snack: {
    label: '加餐',
    shortLabel: '加',
    targetPctHint: '建议 ≤ 全天 10%',
    order: 3,
  },
};

export function getProfileDailyCalorieLimit(profile: FamilyProfile): number {
  const energyKj = profile?.dailyLimits?.energyKj;
  if (typeof energyKj !== 'number' || !Number.isFinite(energyKj) || energyKj <= 0) {
    return 1800;
  }
  return Math.max(800, kjToKcal(energyKj));
}

/**
 * 宏量供能比计算（采用最大余数法 / Hamilton 配额分配，彻底杜绝零碳水边界 51%+50%=101% 溢出与 NaN 传播）
 */
export function computeMacroRatios(params: {
  proteinG: number;
  fatG: number;
  carbG: number;
}): { proteinPct: number; fatPct: number; carbPct: number } {
  const pKcal = safeNonNegative(params.proteinG) * 4;
  const fKcal = safeNonNegative(params.fatG) * 9;
  const cKcal = safeNonNegative(params.carbG) * 4;
  const sum = pKcal + fKcal + cKcal;

  if (!Number.isFinite(sum) || sum <= 0) {
    return { proteinPct: 0, fatPct: 0, carbPct: 0 };
  }

  const raw = [(pKcal / sum) * 100, (fKcal / sum) * 100, (cKcal / sum) * 100];
  const floors = raw.map((v) => Math.floor(v));
  let remainder = 100 - (floors[0] + floors[1] + floors[2]);

  const order = [0, 1, 2]
    .filter((i) => raw[i] > 0)
    .sort((a, b) => {
      const fracDiff = raw[b] - floors[b] - (raw[a] - floors[a]);
      if (Math.abs(fracDiff) > 1e-9) return fracDiff;
      return raw[b] - raw[a];
    });

  for (let i = 0; i < order.length && remainder > 0; i++) {
    floors[order[i]] += 1;
    remainder -= 1;
  }

  return {
    proteinPct: floors[0],
    fatPct: floors[1],
    carbPct: floors[2],
  };
}

export function estimateExerciseEquivalent(caloriesKcal: number): {
  briskWalkMin: number;
  joggingMin: number;
} {
  const kcal = safeNonNegative(caloriesKcal);
  return {
    briskWalkMin: Math.max(1, Math.round(kcal / 4.5)),
    joggingMin: Math.max(1, Math.round(kcal / 9.5)),
  };
}

export function scaleMealItem(
  item: MealFoodItem,
  multiplier: number
): MealFoodItem {
  const factor = Number.isFinite(multiplier) ? Math.max(0.1, multiplier) : 1;
  const baseGrams = safeNonNegative(item.estimatedGrams, 100);
  const scaledGrams = Math.max(1, Math.round(baseGrams * factor));
  return {
    ...item,
    estimatedGrams: scaledGrams,
    portionLabel:
      factor === 1
        ? item.portionLabel
        : `约 ${scaledGrams}g（${factor}× 份量）`,
    caloriesKcal: Math.max(0, Math.round(safeNonNegative(item.caloriesKcal) * factor)),
    proteinG: round1(safeNonNegative(item.proteinG) * factor),
    fatG: round1(safeNonNegative(item.fatG) * factor),
    carbG: round1(safeNonNegative(item.carbG) * factor),
    sugarG: round1(safeNonNegative(item.sugarG) * factor),
    sodiumMg: Math.max(0, Math.round(safeNonNegative(item.sodiumMg) * factor)),
    fiberG:
      item.fiberG !== undefined
        ? round1(safeNonNegative(item.fiberG) * factor)
        : undefined,
  };
}

/**
 * 确定性汇总单餐所有菜品的热量、宏量供能比与运动换算（彻底消除大模型算术幻觉）
 */
export function summarizeMealAnalysis(params: {
  mealTitle: string;
  mealSlotSuggested?: MealSlot;
  items: MealFoodItem[];
  healthHighlights?: string[];
  dietaryWarnings?: string[];
  confidence?: number;
  estimationNote?: string;
  isEstimated?: boolean;
}): MealAnalysis {
  const normalizedItems: MealFoodItem[] = params.items.map((item, idx) => {
    const proteinG = round1(safeNonNegative(item.proteinG));
    const fatG = round1(safeNonNegative(item.fatG));
    const carbG = round1(safeNonNegative(item.carbG));
    const macroKcal = Math.round(proteinG * 4 + fatG * 9 + carbG * 4);
    const rawKcal = safeNonNegative(item.caloriesKcal);
    const caloriesKcal = rawKcal > 0 ? Math.round(rawKcal) : macroKcal;
    const rawGrams =
      typeof item.estimatedGrams === 'number' &&
      Number.isFinite(item.estimatedGrams) &&
      item.estimatedGrams > 0
        ? Math.max(1, Math.round(item.estimatedGrams))
        : 100;

    return {
      ...item,
      id: item.id || `dish-${idx + 1}`,
      estimatedGrams: rawGrams,
      caloriesKcal,
      proteinG,
      fatG,
      carbG,
      sugarG: round1(safeNonNegative(item.sugarG)),
      sodiumMg: Math.max(0, Math.round(safeNonNegative(item.sodiumMg))),
      fiberG:
        item.fiberG !== undefined
          ? round1(safeNonNegative(item.fiberG))
          : undefined,
    };
  });

  const totalCaloriesKcal = normalizedItems.reduce(
    (sum, item) => sum + item.caloriesKcal,
    0
  );
  const totalEnergyKj = kcalToKj(totalCaloriesKcal);
  const totalProteinG = round1(
    normalizedItems.reduce((sum, item) => sum + item.proteinG, 0)
  );
  const totalFatG = round1(
    normalizedItems.reduce((sum, item) => sum + item.fatG, 0)
  );
  const totalCarbG = round1(
    normalizedItems.reduce((sum, item) => sum + item.carbG, 0)
  );
  const totalSugarG = round1(
    normalizedItems.reduce((sum, item) => sum + item.sugarG, 0)
  );
  const totalSodiumMg = Math.round(
    normalizedItems.reduce((sum, item) => sum + item.sodiumMg, 0)
  );
  const totalFiberG = round1(
    normalizedItems.reduce((sum, item) => sum + (item.fiberG ?? 0), 0)
  );

  const macroRatios = computeMacroRatios({
    proteinG: totalProteinG,
    fatG: totalFatG,
    carbG: totalCarbG,
  });

  const autoHighlights: string[] = [...(params.healthHighlights ?? [])];
  const autoWarnings: string[] = [...(params.dietaryWarnings ?? [])];

  if (autoHighlights.length === 0) {
    if (totalProteinG >= 15) {
      autoHighlights.push(`优质蛋白约 ${totalProteinG}g，有助于饱腹感与肌肉维持`);
    }
    if (totalFiberG >= 4.5) {
      autoHighlights.push(`膳食纤维约 ${totalFiberG}g，有助延缓餐后血糖上升`);
    }
    if (
      macroRatios.fatPct > 0 &&
      macroRatios.fatPct <= 35 &&
      totalSodiumMg <= 800 &&
      totalCaloriesKcal <= 850
    ) {
      autoHighlights.push(
        `当前份量约 ${totalCaloriesKcal} kcal、钠约 ${totalSodiumMg}mg，热量与钠盐负担较轻`
      );
    }
  }

  if (autoWarnings.length === 0) {
    if (totalSodiumMg >= 1000) {
      autoWarnings.push(`单餐估算钠约 ${totalSodiumMg}mg，注意少蘸酱汁与菜汤`);
    } else if (totalSodiumMg >= 750) {
      autoWarnings.push(`当前份量估算钠约 ${totalSodiumMg}mg，控压人群仍需少蘸酱汁与菜汤`);
    }
    if (macroRatios.fatPct >= 40) {
      autoWarnings.push(`脂肪供能占比约 ${macroRatios.fatPct}%，油脂密度偏高`);
    }
    if (totalSugarG >= 15) {
      autoWarnings.push(`游离糖约 ${totalSugarG}g，控糖人群建议减量或替换为无糖饮品`);
    }
    if (
      normalizedItems.some((i) => i.giLevel === 'high') &&
      totalFiberG < 5
    ) {
      autoWarnings.push('精制碳水偏高且蔬果纤维不足，建议先吃蔬菜再吃主食');
    }
  }

  return {
    mealTitle: params.mealTitle || '实拍餐食热量评估',
    mealSlotSuggested: params.mealSlotSuggested,
    totalCaloriesKcal,
    totalEnergyKj,
    totalProteinG,
    totalFatG,
    totalCarbG,
    totalSugarG,
    totalSodiumMg,
    totalFiberG,
    macroRatios,
    items: normalizedItems,
    healthHighlights: Array.from(new Set(autoHighlights)).slice(0, 4),
    dietaryWarnings: Array.from(new Set(autoWarnings)).slice(0, 4),
    exerciseEquivalent: estimateExerciseEquivalent(totalCaloriesKcal),
    confidence: Math.min(1, Math.max(0.3, params.confidence ?? 0.82)),
    estimationNote:
      params.estimationNote ||
      '热量与营养素为视觉/常模估算参考值，受隐形烹调油、调味酱汁与餐具深度影响存在约 ±15%~25% 误差，可点击份量倍率快速校准。',
    isEstimated: params.isEstimated ?? true,
  };
}

export function scaleMealAnalysis(
  meal: MealAnalysis,
  multiplier: number
): MealAnalysis {
  if (multiplier === 1) return meal;
  return summarizeMealAnalysis({
    mealTitle: meal.mealTitle,
    mealSlotSuggested: meal.mealSlotSuggested,
    items: meal.items.map((item) => scaleMealItem(item, multiplier)),
    healthHighlights: undefined,
    dietaryWarnings: undefined,
    confidence: meal.confidence,
    estimationNote: meal.estimationNote,
    isEstimated: meal.isEstimated,
  });
}

export function mealAnalysisToNutritionFacts(
  meal: MealAnalysis,
  portionMultiplier = 1
): NutritionFacts {
  const scaled = scaleMealAnalysis(meal, portionMultiplier);
  return {
    servingLabel:
      portionMultiplier === 1
        ? `整餐估算（约 ${scaled.totalCaloriesKcal} kcal）`
        : `${portionMultiplier}× 份量估算（约 ${scaled.totalCaloriesKcal} kcal）`,
    energyKj: scaled.totalEnergyKj,
    proteinG: scaled.totalProteinG,
    fatG: scaled.totalFatG,
    carbG: scaled.totalCarbG,
    sugarG: scaled.totalSugarG,
    sodiumMg: scaled.totalSodiumMg,
  };
}

// ============================================================================
// 常见中式与日常餐食营养常模数据库（供手动输入餐食 & 离线确定性估算使用）
// ============================================================================

interface FoodCatalogEntry {
  keywords: string[];
  canonicalName: string;
  defaultGrams: number;
  /** 按量词单件折算克重（如 1 个包子 ≈ 90g、1 个水饺 ≈ 22g、1 片吐司 ≈ 40g），避免按整份翻倍失真 */
  unitGrams?: Partial<Record<string, number>>;
  portionLabel: string;
  cookingMethod: string;
  /** 每 100g 营养常模（依据《中国食物成分表》标准版常用均值） */
  per100g: {
    kcal: number;
    protein: number;
    fat: number;
    carb: number;
    sugar: number;
    sodium: number;
    fiber: number;
  };
  giLevel: 'low' | 'medium' | 'high';
  riskNote: string;
  linkedIngredients: string[];
}

const COMMON_FOOD_CATALOG: FoodCatalogEntry[] = [
  {
    keywords: ['红烧肉', '五花肉', '东坡肉', '扣肉'],
    canonicalName: '红烧五花肉',
    defaultGrams: 120,
    portionLabel: '约 120g（5~6 块）',
    cookingMethod: '红烧重油糖汁',
    per100g: { kcal: 332, protein: 12.7, fat: 26.5, carb: 10.5, sugar: 8.2, sodium: 600, fiber: 0.2 },
    giLevel: 'medium',
    riskNote: '饱和脂肪与酱汁糖钠偏高，建议去皮控量',
    linkedIngredients: ['五花肉', '白砂糖', '酱油', '食用盐'],
  },
  {
    keywords: ['白米饭', '大米饭', '米饭', '盖饭', '盖浇饭'],
    canonicalName: '蒸白米饭',
    defaultGrams: 200,
    portionLabel: '约 200g（一碗）',
    cookingMethod: '蒸煮',
    per100g: { kcal: 116, protein: 2.6, fat: 0.3, carb: 25.6, sugar: 0.2, sodium: 2, fiber: 0.3 },
    giLevel: 'high',
    riskNote: '精制碳水升糖较快，建议搭配绿叶菜并先菜后饭',
    linkedIngredients: ['大米'],
  },
  {
    keywords: ['糙米饭', '藜麦', '杂粮饭', '黑米饭', '二米饭'],
    canonicalName: '杂粮藜麦饭',
    defaultGrams: 150,
    portionLabel: '约 150g（一小碗）',
    cookingMethod: '蒸煮',
    per100g: { kcal: 120, protein: 3.8, fat: 1.4, carb: 23.0, sugar: 0.5, sodium: 8, fiber: 2.9 },
    giLevel: 'low',
    riskNote: '低 GI 复合碳水，饱腹感强且血糖曲线平稳',
    linkedIngredients: ['藜麦', '糙米'],
  },
  {
    keywords: ['西兰花', '花椰菜', '绿叶菜', '青菜', '油麦菜', '生菜', '空心菜'],
    canonicalName: '清炒时蔬（西兰花/绿叶菜）',
    defaultGrams: 150,
    portionLabel: '约 150g（一盘）',
    cookingMethod: '少油清炒',
    per100g: { kcal: 56, protein: 2.6, fat: 3.0, carb: 5.5, sugar: 1.4, sodium: 260, fiber: 2.4 },
    giLevel: 'low',
    riskNote: '富含膳食纤维与钾镁，沥去底部菜油更佳',
    linkedIngredients: ['绿叶蔬菜', '植物油', '食用盐'],
  },
  {
    keywords: ['菠菜'],
    canonicalName: '蒜蓉炒菠菜',
    defaultGrams: 150,
    portionLabel: '约 150g（一盘）',
    cookingMethod: '清炒',
    per100g: { kcal: 52, protein: 2.8, fat: 2.8, carb: 4.8, sugar: 0.6, sodium: 290, fiber: 2.2 },
    giLevel: 'low',
    riskNote: '富含维生素 K 与叶酸（服华法林需保持每日摄入恒定）',
    linkedIngredients: ['菠菜', '植物油', '食用盐'],
  },
  {
    keywords: ['番茄炒蛋', '西红柿炒鸡蛋', '西红柿炒蛋'],
    canonicalName: '番茄炒蛋',
    defaultGrams: 180,
    portionLabel: '约 180g（一份）',
    cookingMethod: '家常炒制',
    per100g: { kcal: 112, protein: 5.8, fat: 7.4, carb: 5.6, sugar: 3.4, sodium: 340, fiber: 0.9 },
    giLevel: 'low',
    riskNote: '餐馆版常加较多炒油与白糖，家常少油少糖更健康',
    linkedIngredients: ['鸡蛋', '番茄', '植物油', '白砂糖', '食用盐'],
  },
  {
    keywords: ['鸡胸肉', '鸡胸', '轻食鸡肉', '鸡肉沙拉'],
    canonicalName: '嫩煎鸡胸肉',
    defaultGrams: 130,
    portionLabel: '约 130g（一块）',
    cookingMethod: '少油香煎/水煮',
    per100g: { kcal: 136, protein: 24.0, fat: 3.4, carb: 1.4, sugar: 0.3, sodium: 190, fiber: 0 },
    giLevel: 'low',
    riskNote: '高蛋白低脂优质主菜，减脂增肌友好',
    linkedIngredients: ['鸡胸肉', '黑胡椒'],
  },
  {
    keywords: ['炸鸡', '鸡腿堡', '鸡块', '麦乐鸡', '脆皮鸡', '盐酥鸡'],
    canonicalName: '油炸脆皮鸡肉',
    defaultGrams: 150,
    portionLabel: '约 150g（一份）',
    cookingMethod: '高温油炸',
    per100g: { kcal: 292, protein: 17.5, fat: 18.8, carb: 13.2, sugar: 1.5, sodium: 640, fiber: 0.5 },
    giLevel: 'medium',
    riskNote: '油炸面衣油脂与钠含量双高，去皮可大幅降脂',
    linkedIngredients: ['鸡肉', '小麦粉', '植物油', '食用盐'],
  },
  {
    keywords: ['煎蛋', '荷包蛋', '炒蛋'],
    canonicalName: '油煎荷包蛋',
    defaultGrams: 60,
    portionLabel: '约 60g（1 个）',
    cookingMethod: '平底锅煎制',
    per100g: { kcal: 196, protein: 13.4, fat: 15.2, carb: 1.2, sugar: 0.4, sodium: 220, fiber: 0 },
    giLevel: 'low',
    riskNote: '优质蛋白，注意少油煎制以控制额外油脂',
    linkedIngredients: ['鸡蛋', '植物油'],
  },
  {
    keywords: ['水煮蛋', '鸡蛋', '卤蛋', '茶叶蛋'],
    canonicalName: '水煮鸡蛋',
    defaultGrams: 55,
    portionLabel: '约 55g（1 个）',
    cookingMethod: '水煮',
    per100g: { kcal: 144, protein: 12.8, fat: 9.5, carb: 1.1, sugar: 0.4, sodium: 135, fiber: 0 },
    giLevel: 'low',
    riskNote: '高吸收率完全蛋白，早餐优选',
    linkedIngredients: ['鸡蛋'],
  },
  {
    keywords: ['全麦吐司', '全麦面包', '吐司', '切片面包'],
    canonicalName: '全麦吐司面包',
    defaultGrams: 80,
    portionLabel: '约 80g（2 片）',
    cookingMethod: '烘焙',
    per100g: { kcal: 248, protein: 9.5, fat: 3.4, carb: 44.5, sugar: 5.2, sodium: 390, fiber: 6.2 },
    giLevel: 'low',
    riskNote: '全谷物膳食纤维较丰富，留意包装隐形钠与糖',
    linkedIngredients: ['全麦粉', '酵母', '食用盐'],
  },
  {
    keywords: ['美式咖啡', '冰美式', '热美式', '美式', '黑咖啡', '冷萃咖啡', '冷萃', '意式浓缩'],
    canonicalName: '无糖美式 / 黑咖啡',
    defaultGrams: 350,
    portionLabel: '约 350mL（中杯）',
    cookingMethod: '现磨纯萃取',
    per100g: { kcal: 2, protein: 0.1, fat: 0, carb: 0.3, sugar: 0, sodium: 2, fiber: 0 },
    giLevel: 'low',
    riskNote: '几乎零热量且不含乳蛋白，但含咖啡因，服左甲状腺素钠需错峰 1 小时以上',
    linkedIngredients: ['咖啡因'],
  },
  {
    keywords: ['拿铁', '卡布奇诺', '澳白', '摩卡', '奶咖', '咖啡'],
    canonicalName: '无糖冰/热拿铁咖啡',
    defaultGrams: 350,
    portionLabel: '约 350mL（中杯）',
    cookingMethod: '现磨萃取配鲜奶',
    per100g: { kcal: 38, protein: 2.1, fat: 1.9, carb: 3.1, sugar: 2.9, sodium: 30, fiber: 0 },
    giLevel: 'low',
    riskNote: '含咖啡因与鲜奶，服左甲状腺素钠或左氧氟沙星需错峰 2 小时',
    linkedIngredients: ['咖啡因', '牛奶蛋白'],
  },
  {
    keywords: ['西柚果茶', '满杯西柚', '西柚绿茶', '西柚茶', '西柚气泡饮', '西柚苏打'],
    canonicalName: '含糖西柚果茶 / 西柚饮',
    defaultGrams: 450,
    portionLabel: '约 450mL（中杯）',
    cookingMethod: '鲜榨西柚配茶底调糖',
    per100g: { kcal: 56, protein: 0.4, fat: 0.1, carb: 13.2, sugar: 10.5, sodium: 20, fiber: 0.6 },
    giLevel: 'high',
    riskNote: '含西柚呋喃香豆素与较高游离糖，服地平类降压药/他汀类降脂药严禁饮用！',
    linkedIngredients: ['西柚浓缩汁', '白砂糖', '果葡糖浆'],
  },
  {
    keywords: ['果茶', '水果茶', '柠檬茶'],
    canonicalName: '常规含糖水果茶',
    defaultGrams: 450,
    portionLabel: '约 450mL（中杯）',
    cookingMethod: '茶底配水果与糖浆',
    per100g: { kcal: 54, protein: 0.2, fat: 0.1, carb: 13.0, sugar: 10.2, sodium: 18, fiber: 0.3 },
    giLevel: 'high',
    riskNote: '液态游离糖较高，建议选不另外加糖版以控糖控热量',
    linkedIngredients: ['白砂糖', '果葡糖浆', '咖啡因'],
  },
  {
    keywords: ['奶茶', '波波', '芝士茶', '乳茶'],
    canonicalName: '常规含糖奶茶',
    defaultGrams: 450,
    portionLabel: '约 450mL（中杯）',
    cookingMethod: '茶底调制配奶基底',
    per100g: { kcal: 82, protein: 0.7, fat: 3.6, carb: 11.8, sugar: 8.2, sodium: 55, fiber: 0.2 },
    giLevel: 'high',
    riskNote: '液态游离糖与脂肪热量密度高，建议改选不另外加糖纯茶/鲜奶版',
    linkedIngredients: ['白砂糖', '果葡糖浆', '咖啡因', '牛奶蛋白'],
  },
  {
    keywords: ['宫保鸡丁'],
    canonicalName: '宫保鸡丁',
    defaultGrams: 180,
    portionLabel: '约 180g（一份）',
    cookingMethod: '滑油爆炒配花生米',
    per100g: { kcal: 215, protein: 14.5, fat: 13.0, carb: 10.2, sugar: 5.5, sodium: 620, fiber: 1.4 },
    giLevel: 'medium',
    riskNote: '勾芡汁隐形油糖钠高，且含花生米致敏原，花生过敏人群严禁食用',
    linkedIngredients: ['鸡肉', '花生蛋白', '白砂糖', '酱油', '淀粉'],
  },
  {
    keywords: ['鱼香肉丝', '糖醋排骨', '糖醋里脊', '糖醋肉'],
    canonicalName: '糖醋 / 鱼香类家常炒菜',
    defaultGrams: 180,
    portionLabel: '约 180g（一份）',
    cookingMethod: '滑油勾芡炒制',
    per100g: { kcal: 220, protein: 12.8, fat: 12.4, carb: 13.5, sugar: 8.2, sodium: 610, fiber: 1.0 },
    giLevel: 'medium',
    riskNote: '糖醋与鱼香勾芡汁隐形糖油钠均偏高，控糖减脂建议少蘸汁',
    linkedIngredients: ['猪肉', '白砂糖', '酱油', '淀粉', '植物油'],
  },
  {
    keywords: ['牛肉面', '拉面', '拌面', '炸酱面', '面条', '热干面'],
    canonicalName: '中式面食（牛肉面/拌面）',
    defaultGrams: 380,
    portionLabel: '约 380g（一大碗）',
    cookingMethod: '水煮配高汤/酱料',
    per100g: { kcal: 148, protein: 6.2, fat: 4.5, carb: 21.0, sugar: 1.2, sodium: 420, fiber: 1.1 },
    giLevel: 'high',
    riskNote: '主食碳水占比较高且汤底钠重，建议加份青菜鸡蛋且少喝面汤',
    linkedIngredients: ['小麦粉', '牛肉', '食用盐', '酱油', '味精'],
  },
  {
    keywords: ['麻辣烫', '冒菜', '火锅'],
    canonicalName: '麻辣烫 / 冒菜组合',
    defaultGrams: 450,
    portionLabel: '约 450g（一大碗）',
    cookingMethod: '汤底煮制配麻酱',
    per100g: { kcal: 132, protein: 6.4, fat: 7.2, carb: 10.5, sugar: 1.1, sodium: 460, fiber: 1.8 },
    giLevel: 'medium',
    riskNote: '红油与麻酱热量钠盐极高，建议清汤/番茄底且少喝汤、少放麻酱',
    linkedIngredients: ['植物油', '花生蛋白', '食用盐', '味精', '辣椒精'],
  },
  {
    keywords: ['汉堡', '麦当劳', '肯德基', '芝士堡'],
    canonicalName: '牛肉/鸡肉汉堡',
    defaultGrams: 210,
    portionLabel: '约 210g（1 个）',
    cookingMethod: '煎烤配沙拉酱',
    per100g: { kcal: 256, protein: 12.2, fat: 11.4, carb: 26.2, sugar: 4.8, sodium: 490, fiber: 1.4 },
    giLevel: 'high',
    riskNote: '精制面包胚配高脂酱料热量偏高，建议去掉多余沙拉酱并配无糖饮品',
    linkedIngredients: ['小麦粉', '牛肉', '食用盐', '植物油'],
  },
  {
    keywords: ['薯条'],
    canonicalName: '油炸薯条',
    defaultGrams: 110,
    portionLabel: '约 110g（中份）',
    cookingMethod: '深油炸',
    per100g: { kcal: 312, protein: 3.4, fat: 15.0, carb: 41.0, sugar: 0.4, sodium: 240, fiber: 3.6 },
    giLevel: 'high',
    riskNote: '高油高 GI 碳水叠加，减脂与控糖期尽量浅尝',
    linkedIngredients: ['马铃薯', '植物油', '食用盐'],
  },
  {
    keywords: ['沙拉', '蔬菜沙拉', '轻食'],
    canonicalName: '混合时蔬沙拉',
    defaultGrams: 180,
    portionLabel: '约 180g（一碗）',
    cookingMethod: '鲜切拌油醋汁',
    per100g: { kcal: 68, protein: 2.2, fat: 4.0, carb: 6.2, sugar: 2.6, sodium: 180, fiber: 2.6 },
    giLevel: 'low',
    riskNote: '优先选油醋汁替代千岛酱/蛋黄酱，可省下约 150 kcal 油脂',
    linkedIngredients: ['生菜', '圣女果', '黄瓜', '橄榄油'],
  },
  {
    keywords: ['玉米', '甜玉米', '糯玉米'],
    canonicalName: '水煮甜玉米',
    defaultGrams: 180,
    portionLabel: '约 180g（1 根）',
    cookingMethod: '蒸煮',
    per100g: { kcal: 96, protein: 3.4, fat: 1.2, carb: 19.5, sugar: 4.5, sodium: 15, fiber: 2.7 },
    giLevel: 'medium',
    riskNote: '优质粗粮主食替代，糖尿病建议选甜玉米并控制半根~1根',
    linkedIngredients: ['玉米'],
  },
  {
    keywords: ['红薯', '紫薯', '地瓜'],
    canonicalName: '蒸红薯 / 紫薯',
    defaultGrams: 160,
    portionLabel: '约 160g（中等 1 个）',
    cookingMethod: '蒸煮',
    per100g: { kcal: 90, protein: 1.8, fat: 0.2, carb: 20.5, sugar: 4.2, sodium: 36, fiber: 3.0 },
    giLevel: 'medium',
    riskNote: '膳食纤维丰富、脂肪极低，蒸煮比烤制升糖更慢',
    linkedIngredients: ['红薯'],
  },
  {
    keywords: ['牛奶', '鲜奶', '酸奶'],
    canonicalName: '纯牛奶 / 无糖酸奶',
    defaultGrams: 250,
    portionLabel: '约 250mL（一杯）',
    cookingMethod: '巴氏杀菌/发酵',
    per100g: { kcal: 62, protein: 3.3, fat: 3.4, carb: 4.8, sugar: 4.6, sodium: 45, fiber: 0 },
    giLevel: 'low',
    riskNote: '优质钙与蛋白来源，服喹诺酮或优甲乐需错开 2 小时',
    linkedIngredients: ['牛奶蛋白'],
  },
  {
    keywords: ['豆浆'],
    canonicalName: '无糖原味豆浆',
    defaultGrams: 280,
    portionLabel: '约 280mL（一杯）',
    cookingMethod: '现磨煮沸',
    per100g: { kcal: 33, protein: 3.0, fat: 1.6, carb: 1.8, sugar: 0.6, sodium: 18, fiber: 0.8 },
    giLevel: 'low',
    riskNote: '低脂植物蛋白饮品，服优甲乐建议与豆浆错开时段',
    linkedIngredients: ['大豆蛋白'],
  },
  {
    keywords: ['三文鱼', '清蒸鱼', '鲈鱼', '鳕鱼', '鱼肉', '虾仁', '大虾'],
    canonicalName: '清蒸鱼 / 鲜虾优质蛋白',
    defaultGrams: 130,
    portionLabel: '约 130g（一份）',
    cookingMethod: '清蒸/白灼',
    per100g: { kcal: 142, protein: 20.5, fat: 6.2, carb: 0.6, sugar: 0.2, sodium: 210, fiber: 0 },
    giLevel: 'low',
    riskNote: '富含优质蛋白与 Omega-3 脂肪酸，心血管友好',
    linkedIngredients: ['鱼虾', '微量海盐'],
  },
  {
    keywords: ['牛排', '卤牛肉', '酱牛肉', '牛肉'],
    canonicalName: '嫩煎/少盐卤牛肉',
    defaultGrams: 130,
    portionLabel: '约 130g（一份）',
    cookingMethod: '少油煎/卤制',
    per100g: { kcal: 175, protein: 24.5, fat: 8.0, carb: 1.0, sugar: 0.2, sodium: 380, fiber: 0 },
    giLevel: 'low',
    riskNote: '富含血红素铁与高蛋白，卤制版本注意控制钠盐',
    linkedIngredients: ['牛肉', '食用盐'],
  },
  {
    keywords: ['西柚', '葡萄柚'],
    canonicalName: '鲜切西柚 / 西柚汁',
    defaultGrams: 180,
    portionLabel: '约 180g（半个）',
    cookingMethod: '鲜食',
    per100g: { kcal: 42, protein: 0.8, fat: 0.1, carb: 10.7, sugar: 6.9, sodium: 1, fiber: 1.6 },
    giLevel: 'low',
    riskNote: '低卡维 C 水果，但与地平类降压药/他汀类降脂药存在严重 CYP3A4 冲突！',
    linkedIngredients: ['西柚浓缩汁'],
  },
  {
    keywords: ['啤酒', '红酒', '白酒', '黄酒', '米酒', '醪糟'],
    canonicalName: '含酒精饮品 / 醪糟',
    defaultGrams: 330,
    portionLabel: '约 330mL（一罐）',
    cookingMethod: '发酵酿造',
    per100g: { kcal: 43, protein: 0.5, fat: 0, carb: 3.6, sugar: 0.8, sodium: 4, fiber: 0 },
    giLevel: 'medium',
    riskNote: '空热量且抑制脂肪分解，服用头孢/甲硝唑/降压药/降糖药期间严禁饮用！',
    linkedIngredients: ['食用酒精'],
  },
  {
    keywords: ['燕麦', '燕麦粥', '麦片'],
    canonicalName: '纯燕麦粥',
    defaultGrams: 220,
    portionLabel: '约 220g（一碗）',
    cookingMethod: '水煮',
    per100g: { kcal: 71, protein: 2.5, fat: 1.4, carb: 12.0, sugar: 0.6, sodium: 10, fiber: 2.1 },
    giLevel: 'low',
    riskNote: '富含 β-葡聚糖，有助稳糖降胆固醇',
    linkedIngredients: ['有机燕麦'],
  },
  {
    keywords: ['苹果', '香蕉', '蓝莓', '草莓', '水果', '橙子'],
    canonicalName: '新鲜时令水果',
    defaultGrams: 150,
    portionLabel: '约 150g（一份）',
    cookingMethod: '鲜食',
    per100g: { kcal: 58, protein: 0.7, fat: 0.2, carb: 14.2, sugar: 10.2, sodium: 2, fiber: 2.2 },
    giLevel: 'low',
    riskNote: '原型水果优于果汁，糖尿病建议放在两餐间少量食用',
    linkedIngredients: ['新鲜水果'],
  },
  {
    keywords: ['水饺', '饺子', '煎饺', '锅贴'],
    canonicalName: '肉菜水饺 / 煎饺',
    defaultGrams: 180,
    unitGrams: { 个: 22, 枚: 22, 只: 22, 颗: 22, 份: 180, 碗: 180, 盘: 200 },
    portionLabel: '约 180g（约 8 个）',
    cookingMethod: '水煮/煎制',
    per100g: { kcal: 218, protein: 8.6, fat: 7.4, carb: 29.2, sugar: 1.5, sodium: 410, fiber: 1.4 },
    giLevel: 'medium',
    riskNote: '肉馅隐形肥肉与钠盐较多，建议搭配一份凉拌蔬菜',
    linkedIngredients: ['小麦粉', '猪肉', '食用盐'],
  },
  {
    keywords: ['小笼包', '生煎包', '汤包'],
    canonicalName: '鲜肉小笼包 / 生煎包',
    defaultGrams: 175,
    unitGrams: { 个: 25, 枚: 25, 只: 25, 颗: 25, 笼: 175, 份: 175 },
    portionLabel: '约 175g（约 7 个/一笼）',
    cookingMethod: '蒸/生煎',
    per100g: { kcal: 235, protein: 8.8, fat: 9.2, carb: 28.8, sugar: 1.8, sodium: 430, fiber: 1.1 },
    giLevel: 'medium',
    riskNote: '汤汁含油脂与钠盐偏高，建议搭配清淡绿叶菜',
    linkedIngredients: ['小麦粉', '猪肉', '食用盐'],
  },
  {
    keywords: ['馄饨', '云吞', '抄手'],
    canonicalName: '鲜肉馄饨 / 抄手',
    defaultGrams: 180,
    unitGrams: { 个: 18, 枚: 18, 只: 18, 颗: 18, 碗: 180, 份: 180 },
    portionLabel: '约 180g（约 10 个/一碗）',
    cookingMethod: '水煮配高汤',
    per100g: { kcal: 196, protein: 8.2, fat: 6.4, carb: 26.2, sugar: 1.2, sodium: 440, fiber: 1.0 },
    giLevel: 'medium',
    riskNote: '馄饨汤底钠盐偏高，建议少喝汤并加一份青菜',
    linkedIngredients: ['小麦粉', '猪肉', '食用盐'],
  },
  {
    keywords: ['包子', '肉包', '菜包', '馒头'],
    canonicalName: '肉菜包子 / 馒头',
    defaultGrams: 180,
    unitGrams: { 个: 90, 枚: 90, 只: 90, 笼: 180, 份: 180 },
    portionLabel: '约 180g（约 2 个）',
    cookingMethod: '蒸制',
    per100g: { kcal: 218, protein: 8.4, fat: 6.2, carb: 32.0, sugar: 1.8, sodium: 380, fiber: 1.4 },
    giLevel: 'medium',
    riskNote: '精制面皮加肉馅油脂与钠盐较多，建议搭配无糖豆浆和青菜',
    linkedIngredients: ['小麦粉', '猪肉', '食用盐'],
  },
  {
    keywords: ['油条', '煎饼果子', '手抓饼', '烧饼', '烤冷面'],
    canonicalName: '中式煎炸早点（油条/手抓饼/煎饼）',
    defaultGrams: 140,
    portionLabel: '约 140g（一份）',
    cookingMethod: '油炸/铁板煎',
    per100g: { kcal: 328, protein: 7.4, fat: 16.8, carb: 36.8, sugar: 2.1, sodium: 560, fiber: 1.3 },
    giLevel: 'high',
    riskNote: '精制面粉叠加高油高盐酱料，易致上午血糖先冲高后犯困',
    linkedIngredients: ['小麦粉', '植物油', '食用盐'],
  },
  {
    keywords: ['酸辣土豆丝', '土豆丝', '土豆', '薯泥'],
    canonicalName: '炒土豆丝 / 土豆类配菜',
    defaultGrams: 160,
    portionLabel: '约 160g（一份）',
    cookingMethod: '快炒',
    per100g: { kcal: 118, protein: 2.1, fat: 4.8, carb: 17.2, sugar: 0.8, sodium: 340, fiber: 1.6 },
    giLevel: 'high',
    riskNote: '土豆属淀粉类高碳水食材，吃了土豆丝应适当减少半碗米饭',
    linkedIngredients: ['马铃薯', '植物油', '食用盐'],
  },
  {
    keywords: ['黄瓜', '拍黄瓜', '凉拌菜', '木耳'],
    canonicalName: '凉拌爽口蔬菜',
    defaultGrams: 140,
    portionLabel: '约 140g（一小盘）',
    cookingMethod: '凉拌少油',
    per100g: { kcal: 38, protein: 1.2, fat: 2.0, carb: 4.1, sugar: 1.6, sodium: 280, fiber: 1.4 },
    giLevel: 'low',
    riskNote: '极低热量且补水补纤维，注意凉拌汁控盐',
    linkedIngredients: ['黄瓜', '食用盐'],
  },
  {
    keywords: ['紫菜蛋花汤'],
    canonicalName: '紫菜蛋花汤',
    defaultGrams: 220,
    portionLabel: '约 220mL（一碗）',
    cookingMethod: '滚水冲蛋煮制',
    per100g: { kcal: 26, protein: 2.2, fat: 1.2, carb: 1.8, sugar: 0.3, sodium: 250, fiber: 0.5 },
    giLevel: 'low',
    riskNote: '清淡低脂，含鸡蛋致敏原与高钾紫菜，服螺内酯/保钾利尿剂人群需留意',
    linkedIngredients: ['鸡蛋', '紫菜', '食用盐'],
  },
  {
    keywords: ['番茄蛋花汤', '西红柿蛋花汤', '西红柿蛋汤', '番茄蛋汤', '蛋花汤', '蛋汤'],
    canonicalName: '清淡蛋花汤',
    defaultGrams: 220,
    portionLabel: '约 220mL（一碗）',
    cookingMethod: '滚水冲蛋煮制',
    per100g: { kcal: 28, protein: 2.0, fat: 1.4, carb: 1.8, sugar: 0.4, sodium: 230, fiber: 0.3 },
    giLevel: 'low',
    riskNote: '清淡低脂补水，含鸡蛋致敏原，注意餐馆例汤钠盐控制',
    linkedIngredients: ['鸡蛋', '食用盐'],
  },
  {
    keywords: ['味增汤', '味噌汤'],
    canonicalName: '日式味噌汤',
    defaultGrams: 220,
    portionLabel: '约 220mL（一碗）',
    cookingMethod: '发酵大豆酱冲煮',
    per100g: { kcal: 32, protein: 2.1, fat: 1.0, carb: 3.4, sugar: 0.6, sodium: 340, fiber: 0.6 },
    giLevel: 'low',
    riskNote: '大豆发酵制品含大豆蛋白，且汤底偏咸需留意钠摄入',
    linkedIngredients: ['大豆蛋白', '食用盐'],
  },
  {
    keywords: ['排骨汤', '鸡汤', '老鸭汤', '骨头汤', '肉汤', '例汤', '浓汤'],
    canonicalName: '配餐例汤 / 肉汤',
    defaultGrams: 220,
    portionLabel: '约 220mL（一碗）',
    cookingMethod: '炖煮',
    per100g: { kcal: 36, protein: 2.1, fat: 2.2, carb: 1.8, sugar: 0.4, sodium: 250, fiber: 0.3 },
    giLevel: 'low',
    riskNote: '餐馆肉汤普遍含钠偏高，痛风人群需避开久炖浓肉汤',
    linkedIngredients: ['食用盐', '高嘌呤提取物'],
  },
];

const STANDALONE_QUANTITY_TOKEN_RE =
  /^(?:\d+(?:\.\d+)?\s*(?:g|克|ml|毫升)|(?:半|\d{1,2}|两|二|三|四|五|六|七|八|九|十)\s*(?:个|枚|只|颗|片|碗|杯|根|块|份|笼|盘))$/i;

const MEAL_ALCOHOL_NEGATION_RE =
  /(?:无|不含|零|0(?:\.0+)?%?度?|脱)(?:酒精|醇)|无醇/;
const MEAL_SUGAR_NEGATION_RE =
  /(?:无|不含|零|0(?:\.0+)?%?|不加)(?:蔗糖|白砂糖|砂糖|添加糖|糖)/;
const MEAL_PEANUT_NEGATION_RE = /(?:无|不含|零|不加|去)花生/;
const MEAL_MILK_NEGATION_RE = /(?:无|不含|零|不加)(?:牛奶|乳蛋白|奶)/;
const MEAL_EGG_NEGATION_RE = /(?:无|不含|零|不加)(?:鸡蛋|全蛋|蛋)/;

/**
 * 餐食输入智能分词：
 * 1) 支持空白符、顿号、逗号、加号、斜杠与换行分隔；
 * 2) 拆分“与/搭配”及独立连接用法的“和/配”，同时保护“和牛/和风/配菜/配餐/配料”等整词；
 * 3) 将紧随其后的独立克重/份量词（如 "红烧肉 150g"）自动并回菜名。
 */
function tokenizeMealInput(rawText: string): string[] {
  // 先黏合数字与单位间的空白（如 "150 g" -> "150g"）
  const normalized = rawText
    .trim()
    .replace(
      /(\d+(?:\.\d+)?)\s+(g|克|ml|毫升|个|枚|片|碗|杯|根|块|份)/gi,
      '$1$2'
    );
  if (!normalized) return [];

  const coarseParts = normalized
    .split(/[、,，+＋/；;\r\n\t ]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // 将独立的份量词并回前一个菜名（如 ["红烧肉", "150g", "西兰花"] -> ["红烧肉150g", "西兰花"]）
  const mergedParts: string[] = [];
  for (const part of coarseParts) {
    if (STANDALONE_QUANTITY_TOKEN_RE.test(part) && mergedParts.length > 0) {
      mergedParts[mergedParts.length - 1] = `${mergedParts[mergedParts.length - 1]}${part}`;
    } else {
      mergedParts.push(part);
    }
  }

  const finalTokens: string[] = [];
  for (const part of mergedParts) {
    // 保护常见整词不被“和/配”劈裂（如 和牛汉堡、和风沙拉、配菜、配餐、配料）
    const subParts = part
      .split(/(?:搭配|配以|以及|与)/)
      .flatMap((seg) =>
        seg.split(/(?<=[\u4e00-\u9fa5A-Za-z0-9])(?:和(?!牛|风|面|味|菜)|配(?!菜|餐|料|方|比))(?=[\u4e00-\u9fa5A-Za-z0-9])/)
      )
      .map((s) => s.trim())
      .filter(Boolean);
    finalTokens.push(...subParts);
  }

  return finalTokens.slice(0, 16);
}

/**
 * 在单条词段内按最长关键词优先收集全部非重叠菜品（例如“宫保鸡丁盖饭”同时命中“宫保鸡丁”+“盖饭”，不丢失花生蛋白）
 */
function findNonOverlappingCatalogMatches(token: string): FoodCatalogEntry[] {
  interface SpanCandidate {
    entry: FoodCatalogEntry;
    start: number;
    end: number;
    len: number;
  }

  const candidates: SpanCandidate[] = [];
  for (const entry of COMMON_FOOD_CATALOG) {
    for (const kw of entry.keywords) {
      let from = 0;
      while (from < token.length) {
        const idx = token.indexOf(kw, from);
        if (idx === -1) break;
        candidates.push({
          entry,
          start: idx,
          end: idx + kw.length,
          len: kw.length,
        });
        from = idx + kw.length;
      }
    }
  }

  if (candidates.length === 0) return [];

  // 关键词越长越优先，相同长度按出现位置从左到右
  candidates.sort((a, b) => b.len - a.len || a.start - b.start);

  const occupied = new Array<boolean>(token.length).fill(false);
  const picked: Array<{ entry: FoodCatalogEntry; start: number }> = [];
  const seenEntries = new Set<FoodCatalogEntry>();

  for (const cand of candidates) {
    let overlaps = false;
    for (let pos = cand.start; pos < cand.end; pos++) {
      if (occupied[pos]) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    for (let pos = cand.start; pos < cand.end; pos++) {
      occupied[pos] = true;
    }
    if (!seenEntries.has(cand.entry)) {
      seenEntries.add(cand.entry);
      picked.push({ entry: cand.entry, start: cand.start });
    }
  }

  picked.sort((a, b) => a.start - b.start);
  return picked.map((p) => p.entry);
}

function extractExplicitGramsOrCount(
  token: string,
  entry: FoodCatalogEntry
): { grams: number; customLabel?: string } {
  // 匹配 "150g" / "200克" / "300ml"（严格保持展示克重与参与计算克重一致，并防止 0.1g 四舍五入为 0 触发 || 100 篡改）
  const gramMatch = token.match(/(\d+(?:\.\d+)?)\s*(g|克|ml|毫升)/i);
  if (gramMatch) {
    const val = Number.parseFloat(gramMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      const unitLabel = gramMatch[2].toLowerCase().includes('m') ? 'mL' : 'g';
      const clamped = Math.min(1500, Math.max(1, Math.round(val)));
      return {
        grams: clamped,
        customLabel:
          val > 1500
            ? `约 ${clamped}${unitLabel}（单品上限）`
            : `约 ${clamped}${unitLabel}`,
      };
    }
  }

  // 匹配 "半碗" / "半份"
  if (/半(碗|份|根|个|片|杯|笼|盘)/.test(token)) {
    const half = Math.max(20, Math.round(entry.defaultGrams * 0.5));
    return { grams: half, customLabel: `约 ${half}g（半份）` };
  }

  // 匹配 "2个" / "5个水饺" / "两片" / "2碗"
  const countMatch = token.match(
    /(\d{1,2}|两|二|三|四|五|六|七|八|九|十)\s*(个|枚|只|颗|片|碗|杯|根|块|份|笼|盘)/
  );
  if (countMatch) {
    const numMap: Record<string, number> = {
      两: 2,
      二: 2,
      三: 3,
      四: 4,
      五: 5,
      六: 6,
      七: 7,
      八: 8,
      九: 9,
      十: 10,
    };
    const unit = countMatch[2];
    const maxCount = ['个', '枚', '只', '颗', '片', '块'].includes(unit) ? 20 : 5;
    const rawCount = numMap[countMatch[1]] ?? Number.parseInt(countMatch[1], 10);
    if (Number.isFinite(rawCount) && rawCount >= 1) {
      const count = Math.min(maxCount, rawCount);
      const baseUnit =
        entry.unitGrams?.[unit] ??
        (entry.portionLabel.includes('2 片') && unit === '片'
          ? entry.defaultGrams / 2
          : entry.defaultGrams);
      const g = Math.min(1500, Math.max(1, Math.round(baseUnit * count)));
      return { grams: g, customLabel: `约 ${g}g（${count}${unit}）` };
    }
  }

  return { grams: entry.defaultGrams };
}

/**
 * 解析用户手动输入的餐食描述，确定性生成逐菜品热量/营养拆解 + 关联风险配料
 */
export function parseCustomMealText(rawText: string): {
  mealAnalysis: MealAnalysis;
  nutrition: NutritionFacts;
  extractedItems: string[];
} {
  const tokens = tokenizeMealInput(rawText);

  const items: MealFoodItem[] = [];
  const linkedIngredients: string[] = [];

  tokens.forEach((tok) => {
    if (items.length >= 20) return;

    const matchedEntries = findNonOverlappingCatalogMatches(tok);
    const isAlcoholFree = MEAL_ALCOHOL_NEGATION_RE.test(tok);
    const isSugarFree = MEAL_SUGAR_NEGATION_RE.test(tok);
    const isPeanutFree = MEAL_PEANUT_NEGATION_RE.test(tok);
    const isMilkFree = MEAL_MILK_NEGATION_RE.test(tok);
    const isEggFree = MEAL_EGG_NEGATION_RE.test(tok);

    if (matchedEntries.length > 0) {
      const isSingleHit = matchedEntries.length === 1;
      for (const matched of matchedEntries) {
        if (items.length >= 20) break;

        const { grams, customLabel } = isSingleHit
          ? extractExplicitGramsOrCount(tok, matched)
          : { grams: matched.defaultGrams, customLabel: undefined };
        const ratio = grams / 100;
        const proteinG = round1(matched.per100g.protein * ratio);
        const fatG = round1(matched.per100g.fat * ratio);
        const rawSugarG = round1(matched.per100g.sugar * ratio);
        const sugarG = isSugarFree ? 0 : rawSugarG;
        const rawCarbG = round1(matched.per100g.carb * ratio);
        const carbG = isSugarFree ? round1(Math.max(0, rawCarbG - rawSugarG)) : rawCarbG;
        const sodiumMg = Math.round(matched.per100g.sodium * ratio);
        const fiberG = round1(matched.per100g.fiber * ratio);
        const rawCalories = Math.round(matched.per100g.kcal * ratio);
        const caloriesKcal = isSugarFree
          ? Math.max(0, Math.round(rawCalories - rawSugarG * 4))
          : rawCalories;

        const isAlcoholEntry = matched.linkedIngredients.includes('食用酒精');
        const filteredLinked = matched.linkedIngredients.filter((ing) => {
          if (isAlcoholFree && ing === '食用酒精') return false;
          if (isSugarFree && (ing === '白砂糖' || ing === '果葡糖浆')) return false;
          if (isPeanutFree && ing === '花生蛋白') return false;
          if (isMilkFree && ing === '牛奶蛋白') return false;
          if (isEggFree && (ing === '鸡蛋' || ing === '鸡蛋蛋白')) return false;
          return true;
        });
        if (isAlcoholEntry && isAlcoholFree) {
          filteredLinked.push(tok);
        }

        const displayName =
          isSingleHit && tok.length <= 16 ? tok : matched.canonicalName;
        const riskNote =
          isAlcoholEntry && isAlcoholFree
            ? '标注无酒精/无醇饮品，未按含醇饮品计入，请核对包装酒精度确为 0.0% vol'
            : matched.riskNote;

        items.push({
          id: `custom-dish-${items.length + 1}`,
          name: displayName,
          portionLabel: customLabel || matched.portionLabel,
          estimatedGrams: grams,
          cookingMethod: matched.cookingMethod,
          caloriesKcal,
          proteinG,
          fatG,
          carbG,
          sugarG,
          sodiumMg,
          fiberG,
          giLevel: matched.giLevel,
          riskNote,
        });
        linkedIngredients.push(...filteredLinked);
      }
    } else {
      // 未命中常模时，按常规家常菜 150g 温和估算并如实标注
      const gramMatch = tok.match(/(\d+(?:\.\d+)?)\s*(g|克|ml|毫升)/i);
      const grams = gramMatch
        ? Math.min(1000, Math.max(20, Math.round(Number.parseFloat(gramMatch[1]))))
        : 150;
      const ratio = grams / 100;
      items.push({
        id: `custom-dish-${items.length + 1}`,
        name: tok.slice(0, 20),
        portionLabel: `约 ${grams}g（常规估算）`,
        estimatedGrams: grams,
        cookingMethod: '家常烹调',
        caloriesKcal: Math.round(135 * ratio),
        proteinG: round1(6.5 * ratio),
        fatG: round1(5.8 * ratio),
        carbG: round1(14.0 * ratio),
        sugarG: round1(2.2 * ratio),
        sodiumMg: Math.round(310 * ratio),
        fiberG: round1(1.5 * ratio),
        giLevel: 'medium',
        riskNote: '按常见中式菜品均值估算，拍照可由视觉大模型进一步细化份量与用油',
      });
      linkedIngredients.push(tok);
    }
  });

  if (items.length === 0) {
    items.push({
      id: 'custom-dish-fallback',
      name: '日常简餐',
      portionLabel: '约 350g（标准 1 份）',
      estimatedGrams: 350,
      cookingMethod: '常规烹调',
      caloriesKcal: 520,
      proteinG: 22,
      fatG: 16,
      carbG: 68,
      sugarG: 6,
      sodiumMg: 780,
      fiberG: 4.5,
      giLevel: 'medium',
      riskNote: '建议输入具体菜名或直接拍照获取更精准拆解',
    });
  }

  const mealTitle =
    rawText.trim().length > 26
      ? `${rawText.trim().slice(0, 26)}…`
      : rawText.trim() || '自定义餐食热量估算';

  const mealAnalysis = summarizeMealAnalysis({
    mealTitle,
    mealSlotSuggested: suggestMealSlotByHour(),
    items,
    confidence: 0.78,
    estimationNote:
      '依据《中国食物成分表》常模与输入份量估算，上传实拍餐盘照片可结合视觉大模型识别隐形用油与实际分量。',
    isEstimated: true,
  });

  return {
    mealAnalysis,
    nutrition: mealAnalysisToNutritionFacts(mealAnalysis),
    extractedItems: Array.from(new Set(linkedIngredients.length > 0 ? linkedIngredients : tokens)),
  };
}
