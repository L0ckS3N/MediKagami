import type {
  AnalysisResult,
  FamilyProfile,
  ScanMode,
} from '@/types/medilens';
import type { CachedChatMessage } from '@/store/useMediLensStore';

export const MAX_PROFILES_PER_ACCOUNT = 12;
export const MAX_PROFILE_NAME_LENGTH = 24;
export const MAX_PROFILE_ROLE_LENGTH = 32;
export const MAX_PROFILE_TAG_COUNT = 12;
export const MAX_PROFILE_TAG_LENGTH = 32;
export const MAX_PROFILE_MEDICATIONS = 20;
export const MAX_MED_BRAND_LENGTH = 48;
export const MAX_MED_ACTIVE_COUNT = 12;
export const MAX_MED_ACTIVE_LENGTH = 40;
export const MAX_MED_NOTE_LENGTH = 64;

export const MAX_CHAT_QUESTION_LENGTH = 800;
export const MAX_CHAT_HISTORY_ITEMS = 12;
export const MAX_CHAT_HISTORY_TEXT_LENGTH = 1500;
export const MAX_CHAT_MEAL_SUMMARY_LENGTH = 600;
export const MAX_CHAT_LIST_ITEMS = 16;
export const MAX_CHAT_MEDICATIONS_ITEMS = 20;
export const MAX_CHAT_LIST_TEXT_LENGTH = 200;

/**
 * 确定性 32 位 FNV-1a 十六进制摘要（用于稳定生成短 ASCII recordId，避免长文本截断冲突）
 */
function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * 为自定义文本与实拍图片生成前后端一致的规范历史 recordId（<= 64 字符 ASCII），
 * 消除「我的上传」云端与本地双写及切换人群产生的孤儿记录。
 */
export function buildStableUploadRecordId(params: {
  kind: 'custom' | 'image';
  mode: ScanMode;
  rawText?: string;
  imageDataUrl?: string;
}): string {
  if (params.kind === 'custom') {
    const normalized = (params.rawText ?? '').trim();
    const h1 = fnv1aHex(normalized);
    const h2 = fnv1aHex(`${params.mode}:${normalized.length}:${normalized}`);
    return `custom-${params.mode}-${h1}${h2}`;
  }

  const dataUrl = params.imageDataUrl ?? '';
  const head = dataUrl.slice(0, 128);
  const midStart = Math.max(0, Math.floor(dataUrl.length / 2) - 64);
  const mid = dataUrl.slice(midStart, midStart + 128);
  const tail = dataUrl.slice(-128);
  const fingerprint = `${params.mode}:${dataUrl.length}:${head}:${mid}:${tail}`;
  const h1 = fnv1aHex(fingerprint);
  const h2 = fnv1aHex(dataUrl);
  return `image-${params.mode}-${dataUrl.length}-${h1}${h2}`;
}

/**
 * 估算 Base64 Data URL 解码后的真实字节数
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const payload = commaIdx === -1 ? dataUrl : dataUrl.slice(commaIdx + 1);
  return Math.max(0, Math.round((payload.length * 3) / 4));
}

/**
 * 清洗浏览器下载文件名，剔除 Windows/macOS/Linux 路径分隔符与非法控制字符
 */
export function sanitizeDownloadFilename(
  rawName: string,
  fallbackBase = 'medikagami-report'
): string {
  const cleaned = rawName
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-{2,}/g, '-')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .trim();

  if (!cleaned) return fallbackBase;
  return cleaned.slice(0, 96);
}

/**
 * 严格按 /api/profiles Zod Schema 裁剪档案数据，防止本地写入超限字段导致云同步永久 400
 */
export function sanitizeProfileForSync(profile: FamilyProfile): FamilyProfile {
  const safeAge = Number.isFinite(profile.age)
    ? Math.max(0, Math.min(120, Math.round(profile.age)))
    : 30;

  const cleanTags = (list: string[]): string[] =>
    Array.from(
      new Set(
        list
          .map((item) => item.trim().slice(0, MAX_PROFILE_TAG_LENGTH))
          .filter((item) => item.length > 0)
      )
    ).slice(0, MAX_PROFILE_TAG_COUNT);

  const cleanMeds = profile.medications
    .slice(0, MAX_PROFILE_MEDICATIONS)
    .map((med, idx) => {
      const brandName =
        med.brandName.trim().slice(0, MAX_MED_BRAND_LENGTH) ||
        `常备药${idx + 1}`;
      const actives = Array.from(
        new Set(
          (med.activeIngredients || [])
            .map((a) => a.trim().slice(0, MAX_MED_ACTIVE_LENGTH))
            .filter((a) => a.length > 0)
        )
      ).slice(0, MAX_MED_ACTIVE_COUNT);

      return {
        id: (med.id || `med-${idx + 1}`).trim().slice(0, 64) || `med-${idx + 1}`,
        brandName,
        activeIngredients:
          actives.length > 0
            ? actives
            : [brandName.slice(0, MAX_MED_ACTIVE_LENGTH)],
        dosageNote: (med.dosageNote || '').trim().slice(0, MAX_MED_NOTE_LENGTH),
        scheduleHint: (med.scheduleHint || '').trim().slice(0, MAX_MED_NOTE_LENGTH),
      };
    });

  const clampNum = (val: number, min: number, max: number, fallback: number) =>
    Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fallback;

  return {
    ...profile,
    id: profile.id.trim().slice(0, 64) || `profile-${Date.now()}`,
    name: profile.name.trim().slice(0, MAX_PROFILE_NAME_LENGTH) || '家庭成员',
    roleLabel:
      profile.roleLabel.trim().slice(0, MAX_PROFILE_ROLE_LENGTH) || '健康档案',
    age: safeAge,
    avatarEmoji: (profile.avatarEmoji || '🙂').slice(0, 8),
    accentColor: (profile.accentColor || '#0D7A5A').slice(0, 24),
    conditions: cleanTags(profile.conditions || []),
    allergens: cleanTags(profile.allergens || []),
    medications: cleanMeds,
    dailyLimits: {
      sugarGrams: clampNum(profile.dailyLimits?.sugarGrams, 1, 200, 25),
      sodiumMg: clampNum(profile.dailyLimits?.sodiumMg, 100, 10000, 2000),
      fatGrams: clampNum(profile.dailyLimits?.fatGrams, 5, 300, 55),
      energyKj: clampNum(profile.dailyLimits?.energyKj, 1000, 25000, 7500),
    },
    summaryNote: (profile.summaryNote || '').trim().slice(0, 120),
  };
}

/**
 * 严格按 /api/chat ChatRequestSchema 切片并截断追问负载，
 * 避免第 8 轮追问、17~20 种在服药或长餐食摘要触发 HTTP 400。
 */
export function buildSanitizedChatRequestPayload(params: {
  question: string;
  history: CachedChatMessage[];
  displayResult: AnalysisResult;
  activeProfile: FamilyProfile;
}) {
  const { question, history, displayResult, activeProfile } = params;

  const cleanQuestion = question.trim().slice(0, MAX_CHAT_QUESTION_LENGTH);

  const sanitizedHistory = history
    .filter((m) => !m.streaming && typeof m.text === 'string' && m.text.trim().length > 0)
    .slice(-MAX_CHAT_HISTORY_ITEMS)
    .map((m) => ({
      role: m.role,
      text: m.text.slice(0, MAX_CHAT_HISTORY_TEXT_LENGTH),
    }));

  const rawMealSummary = displayResult.mealAnalysis
    ? `估算总热量 ${displayResult.mealAnalysis.totalCaloriesKcal} kcal（蛋白 ${displayResult.mealAnalysis.totalProteinG}g、碳水 ${displayResult.mealAnalysis.totalCarbG}g、脂肪 ${displayResult.mealAnalysis.totalFatG}g、钠 ${displayResult.mealAnalysis.totalSodiumMg}mg），包含：${displayResult.mealAnalysis.items
        .map((i) => `${i.name}(${i.portionLabel},${i.caloriesKcal}kcal)`)
        .join('、')}`
    : undefined;

  const safePositive = (val: number, fallback: number): number =>
    Number.isFinite(val) && val > 0 ? Math.min(100000, val) : fallback;

  const safeAge = Number.isFinite(activeProfile.age)
    ? Math.max(0, Math.min(130, activeProfile.age))
    : 30;

  return {
    question: cleanQuestion,
    history: sanitizedHistory,
    reportContext: {
      itemTitle: (displayResult.itemTitle || '检测报告').slice(0, 120),
      mode: displayResult.mode,
      overallRisk: displayResult.overallRisk,
      verdictTitle: (displayResult.verdictTitle || '').slice(0, 160),
      verdictSummary: (displayResult.verdictSummary || '').slice(0, 400),
      profileName: (activeProfile.name || '当前成员').slice(0, 60),
      profileAge: safeAge,
      conditions: activeProfile.conditions
        .slice(0, MAX_CHAT_LIST_ITEMS)
        .map((c) => c.slice(0, MAX_CHAT_LIST_TEXT_LENGTH)),
      allergens: activeProfile.allergens
        .slice(0, MAX_CHAT_LIST_ITEMS)
        .map((a) => a.slice(0, MAX_CHAT_LIST_TEXT_LENGTH)),
      medications: activeProfile.medications
        .slice(0, MAX_CHAT_MEDICATIONS_ITEMS)
        .map((m) =>
          `${m.brandName}(${m.activeIngredients.join('/')})`.slice(
            0,
            MAX_CHAT_LIST_TEXT_LENGTH
          )
        ),
      dailySugarLimit: safePositive(activeProfile.dailyLimits?.sugarGrams, 25),
      dailySodiumLimit: safePositive(activeProfile.dailyLimits?.sodiumMg, 2000),
      ...(rawMealSummary
        ? { mealSummary: rawMealSummary.slice(0, MAX_CHAT_MEAL_SUMMARY_LENGTH) }
        : {}),
      conflicts: displayResult.conflicts
        .slice(0, MAX_CHAT_LIST_ITEMS)
        .map((c) =>
          `[${c.severity}] ${c.headline}：${c.actionAdvice}`.slice(
            0,
            MAX_CHAT_LIST_TEXT_LENGTH
          )
        ),
      recommendations: displayResult.aiRecommendations
        .slice(0, MAX_CHAT_LIST_ITEMS)
        .map((r) => r.slice(0, MAX_CHAT_LIST_TEXT_LENGTH)),
      saferAlternatives: displayResult.saferAlternatives
        .slice(0, MAX_CHAT_LIST_ITEMS)
        .map((a) => a.slice(0, MAX_CHAT_LIST_TEXT_LENGTH)),
    },
  };
}
