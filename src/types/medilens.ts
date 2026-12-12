export type RiskLevel = 'SAFE' | 'CAUTION' | 'HIGH' | 'FATAL';

export type ScanMode = 'food' | 'drug';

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
  type: 'drug-drug' | 'food-drug' | 'allergen-profile';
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
  edgeOneFile: string; // hosted on EdgeOne Makers, falls back to /samples/<file>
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

export interface ByokConfig {
  baseUrl: string;
  apiKey: string;
  visionModel?: string;
  chatModel?: string;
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
  profileName: string;
  overallRisk: RiskLevel;
  thumbnailDataUrl?: string; // 仅存本地 IndexedDB，绝不上传云端
  sampleId?: string;
  summary?: string;
  source?: 'local' | 'cloud';
}
