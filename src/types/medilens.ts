export type RiskLevel = 'SAFE' | 'CAUTION' | 'HIGH' | 'FATAL';

export type ScanMode = 'food' | 'meal' | 'drug';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface MealFoodItem {
  id: string;
  name: string;
  portionLabel: string;
  estimatedGrams: number;
  cookingMethod?: string;
  caloriesKcal: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  sugarG: number;
  sodiumMg: number;
  fiberG?: number;
  giLevel?: 'low' | 'medium' | 'high';
  riskNote?: string;
}

export interface MealAnalysis {
  mealTitle: string;
  mealSlotSuggested?: MealSlot;
  totalCaloriesKcal: number;
  totalEnergyKj: number;
  totalProteinG: number;
  totalFatG: number;
  totalCarbG: number;
  totalSugarG: number;
  totalSodiumMg: number;
  totalFiberG: number;
  macroRatios: {
    proteinPct: number;
    fatPct: number;
    carbPct: number;
  };
  items: MealFoodItem[];
  healthHighlights: string[];
  dietaryWarnings: string[];
  exerciseEquivalent: {
    briskWalkMin: number;
    joggingMin: number;
  };
  confidence: number;
  estimationNote: string;
  isEstimated: boolean;
}

export interface DailyMealLogEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD（本地/北京时间自然日）
  profileId: string;
  profileName: string;
  mealSlot: MealSlot;
  title: string;
  caloriesKcal: number;
  energyKj: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  sugarG: number;
  sodiumMg: number;
  fiberG: number;
  portionMultiplier: number;
  items: MealFoodItem[];
  overallRisk: RiskLevel;
  thumbnailDataUrl?: string; // 仅存本机 IndexedDB，绝不上传云端
  createdAt: number;
  source?: 'local' | 'cloud';
}

export interface ActiveMedication {
  id: string;
  brandName: string;
  activeIngredients: string[];
  dosageNote: string;
  scheduleHint: string;
}

export interface FamilyProfile {
  id: string;
  name: string;
  roleLabel: string;
  age: number;
  avatarEmoji: string;
  accentColor: string;
  conditions: string[]; // e.g., 高血压, 2型糖尿病, 控糖减脂, 痛风
  allergens: string[];  // e.g., 花生, 坚果, 牛奶, 酒精
  medications: ActiveMedication[]; // 家庭小药箱：当前在服药物
  dailyLimits: {
    sugarGrams: number;
    sodiumMg: number;
    fatGrams: number;
    energyKj: number;
  };
  summaryNote: string;
}

export interface RagReference {
  code: string; // e.g., GB 2760-2024, 中国药典-OTC-014
  title: string;
  category: 'additive' | 'drug_conflict' | 'food_drug' | 'nutrition_guideline';
  riskLevel: RiskLevel;
  excerpt: string;
  mechanism?: string;
  newStandard2024?: boolean; // 2025年实施 GB 2760-2024 新国标标记
  rrfScore: number;
}

export interface ParsedIngredient {
  name: string;
  normalizedName: string;
  category: 'main' | 'additive' | 'allergen' | 'active_drug' | 'excipient';
  riskLevel: RiskLevel;
  shortReason: string;
  ragRef?: RagReference;
}

export interface NutritionFacts {
  servingLabel: string;
  energyKj: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  sugarG: number;
  sodiumMg: number;
}

export interface ConflictLink {
  id: string;
  type: 'drug-drug' | 'food-drug' | 'allergen-profile' | 'population-contraindication';
  sourceNode: string;
  targetNode: string;
  sharedOrTriggerIngredient: string;
  severity: 'HIGH' | 'FATAL';
  headline: string;
  mechanism: string;
  actionAdvice: string;
  ragRef: RagReference;
}

export interface McpTraceStep {
  id: string;
  stage: 'guardrail' | 'vision' | 'planner' | 'mcp' | 'rag' | 'verdict';
  title: string;
  toolName?: string;
  durationMs: number;
  status: 'done' | 'flagged' | 'intercepted';
  summary: string;
  payloadPreview?: Record<string, unknown>;
}

export interface PresetSample {
  id: string;
  mode: ScanMode;
  title: string;
  subtitle: string;
  tag: string;
  badgeColor: 'emerald' | 'amber' | 'rose';
  assetFile: string; // remote object storage / CDN file, falls back to /samples/<file>
  palette: {
    from: string;
    to: string;
    ink: string;
    accent: string;
  };
  packagingMeta: {
    brandMark: string;
    netWeight: string;
    highlightLine: string;
    barcode: string;
  };
  extractedItems: string[]; // ingredients or drug names
  drugItems?: Array<{
    brandName: string;
    activeIngredients: string[];
    singleDoseMg?: number;
    dailyFreq?: number;
  }>;
  nutrition?: NutritionFacts;
  mealAnalysis?: MealAnalysis;
  defaultFocusProfileId?: string;
}

export type AiRuntimeMode = 'live-ai' | 'demo-protection' | 'guest-deterministic';

export interface QualityRejection {
  rejected: true;
  imageQuality: 'blurry' | 'glare' | 'irrelevant' | 'unreadable';
  reason: string;
  retakeTips: string[];
}

export interface AuthUser {
  id: string;
  username: string;
  email: string | null;
  displayName: string;
  role: 'user' | 'demo' | 'admin';
  dailyAiLimit: number;
  createdAt: number;
}

export interface UserQuotaInfo {
  usedToday: number;
  limit: number;
  remaining: number;
  globalUsedToday: number;
  globalLimit: number;
  dateKey: string;
}

export interface ExtractedAnalyzePayload {
  itemTitle: string;
  itemSubtitle?: string;
  extractedItems: string[];
  drugItems?: PresetSample['drugItems'];
  nutrition?: NutritionFacts;
  mealAnalysis?: MealAnalysis;
}

export interface AnalysisResult {
  id: string;
  timestamp: number;
  mode: ScanMode;
  itemTitle: string;
  itemSubtitle: string;
  profileId: string;
  profileSnapshotName: string;
  overallRisk: RiskLevel;
  riskScore: number; // 0-100 safety score (100 = safest)
  verdictTitle: string;
  verdictSummary: string;
  extractedRawItems?: string[];
  drugItems?: PresetSample['drugItems'];
  emergencyIntercept?: {
    triggered: boolean;
    headline: string;
    instructions: string[];
    hotline: string;
  };
  qualityRejection?: QualityRejection;
  ingredients: ParsedIngredient[];
  conflicts: ConflictLink[];
  nutrition?: NutritionFacts;
  mealAnalysis?: MealAnalysis;
  nrvMetrics?: Array<{
    label: string;
    value: number;
    unit: string;
    limit: number;
    percent: number;
    status: RiskLevel;
  }>;
  aiRecommendations: string[];
  saferAlternatives: string[];
  aiInsight?: string;
  runtimeMode?: AiRuntimeMode;
  runtimeNotice?: string;
  mcpTrace: McpTraceStep[];
  ragReferences: RagReference[];
  deterministicOverrideApplied: boolean;
  canExportSchedule: boolean;
  imagePreviewDataUrl?: string;
  compressionStats?: {
    originalBytes: number;
    compressedBytes: number;
    redacted: boolean;
  };
}

export interface LocalHistoryRecord {
  id: string;
  createdAt: number;
  mode: ScanMode;
  itemTitle: string;
  profileId?: string;
  profileName: string;
  overallRisk: RiskLevel;
  thumbnailDataUrl?: string; // 仅存本地 IndexedDB，绝不上传云端
  sampleId?: string;
  rawText?: string; // 手动输入原文，仅存本地便于回看与切换成员
  cacheKey?: string; // 关联本地 reportCache，实现 0ms 完整回看
  reportSnapshot?: AnalysisResult; // 完整报告快照仅存本地 IndexedDB，绝不上传云端
  summary?: string;
  source?: 'local' | 'cloud';
}
