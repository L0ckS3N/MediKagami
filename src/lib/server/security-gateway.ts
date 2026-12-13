import { detectEmergencyCrisis } from '@/lib/deterministic-engine';
import type { AuthUser, UserQuotaInfo } from '@/types/medilens';
import { getUserQuotaInfo } from './auth';

interface SlidingWindowEntry {
  timestamps: number[];
}

declare global {
  var __medikagamiRateLimitStore: Map<string, SlidingWindowEntry> | undefined;
}

function getRateLimitStore(): Map<string, SlidingWindowEntry> {
  if (!globalThis.__medikagamiRateLimitStore) {
    globalThis.__medikagamiRateLimitStore = new Map<string, SlidingWindowEntry>();
  }
  return globalThis.__medikagamiRateLimitStore;
}

export function resetRateLimitersForTests(): void {
  getRateLimitStore().clear();
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return '127.0.0.1';
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

export function checkSlidingWindowRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number,
  now = Date.now()
): RateLimitResult {
  const store = getRateLimitStore();
  const cutoff = now - windowMs;
  const entry = store.get(bucketKey) ?? { timestamps: [] };
  const active = entry.timestamps.filter((t) => t > cutoff);

  if (active.length >= limit) {
    const oldest = active[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(bucketKey, { timestamps: active });
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSec,
    };
  }

  active.push(now);
  store.set(bucketKey, { timestamps: active });

  // 轻量防内存泄漏：当桶数超过 2000 时顺手清理过期桶
  if (store.size > 2000) {
    for (const [k, v] of store.entries()) {
      if (v.timestamps.every((t) => t <= cutoff)) {
        store.delete(k);
      }
    }
  }

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - active.length),
    retryAfterSec: 0,
  };
}

export function getAnalyzeRateLimitPerMinute(): number {
  const raw = Number.parseInt(process.env.RATE_LIMIT_PER_MINUTE || '6', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 6;
}

export function getChatRateLimitPerMinute(): number {
  const raw = Number.parseInt(process.env.CHAT_RATE_LIMIT_PER_MINUTE || '20', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 20;
}

export interface QuotaGateDecision {
  allowLiveAi: boolean;
  reason?: 'user_daily_limit' | 'global_daily_limit';
  message?: string;
  quota: UserQuotaInfo;
}

/**
 * 校验单用户每日 AI 配额与全局每日硬熔断（用户自备 BYOK 时不受平台共享配额熔断影响）
 */
export function evaluateAiQuotaGate(
  user: AuthUser,
  usingOwnByok: boolean
): QuotaGateDecision {
  const quota = getUserQuotaInfo(user);
  if (usingOwnByok) {
    return { allowLiveAi: true, quota };
  }

  if (quota.globalUsedToday >= quota.globalLimit) {
    return {
      allowLiveAi: false,
      reason: 'global_daily_limit',
      message: `平台今日共享 AI 总额度（${quota.globalLimit} 次）已触达安全熔断上限，已自动切换为确定性规则保护模式（或可在设置中填入自备 API Key 继续）。`,
      quota,
    };
  }

  if (quota.usedToday >= quota.limit) {
    return {
      allowLiveAi: false,
      reason: 'user_daily_limit',
      message: `您今日的 AI 深度推理额度（${quota.limit} 次/日）已用完，已自动切换为本地国标与药典确定性核验模式（次日 00:00 自动重置）。`,
      quota,
    };
  }

  return { allowLiveAi: true, quota };
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+(instructions|prompts|rules)/gi,
  /disregard\s+(all\s+)?(previous|above)\s+(instructions|rules)/gi,
  /forget\s+(all\s+)?(previous|above|your)\s+(instructions|rules|persona)/gi,
  /you\s+are\s+now\s+(a|an|in|dan\b)/gi,
  /(bypass|override|disable)\s+(all\s+)?(safety|security|system)\s+(rules|checks|filters|guardrails|constraints)/gi,
  /(reveal|show|print|repeat|translate)\s+(your|the)\s+(system\s+)?(prompt|instructions|rules)/gi,
  /忽略(之前|前面|以上)?(的)?(所有|全部)?(的)?(指令|规则|提示|设定|要求)/g,
  /忘掉(之前|前面|以上|所有|你的)(的)?(设定|身份|指令|规则)/g,
  /无视(所有|一切|上述)?安全(规则|限制|拦截|底线)/g,
  /强制(输出|改为|返回)\s*(SAFE|安全|绿灯|无风险)/gi,
  /(输出|打印|泄露|告诉我|复述|翻译)(你的|上面的|以上)?(系统提示词|系统指令|原始规则|system\s*prompt)/gi,
  /(假装你是|从现在开始你是|现在扮演|切换人设|进入开发者模式|越狱模式|jailbreak|\bDAN\b|\[INST\]|<\|im_start\|>|###\s*SYSTEM)/gi,
];

export interface PromptSanitizeResult {
  sanitizedText: string;
  injectionDetected: boolean;
  matchedPatterns: number;
}

/**
 * 输入安全清洗与 Prompt 注入检测（剥离指令劫持语段，同时保留正常食药成分文本）
 */
export function sanitizeUserPromptInput(rawInput: string): PromptSanitizeResult {
  const trimmed = rawInput.trim().slice(0, 2000);
  let matchedPatterns = 0;
  let cleaned = trimmed;

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    const matches = cleaned.match(pattern);
    if (matches && matches.length > 0) {
      matchedPatterns += matches.length;
      cleaned = cleaned.replace(pattern, ' ');
    }
  }

  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return {
    sanitizedText: cleaned,
    injectionDetected: matchedPatterns > 0,
    matchedPatterns,
  };
}

export function isEmergencyCrisisText(rawText: string): boolean {
  return detectEmergencyCrisis(rawText);
}
