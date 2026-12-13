import Dexie, { type Table } from 'dexie';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import type {
  AnalysisResult,
  DailyMealLogEntry,
  FamilyProfile,
  LocalHistoryRecord,
  McpTraceStep,
} from '@/types/medilens';

export interface PersistedChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  streaming?: boolean;
  emergency?: boolean;
  citations?: Array<{ code: string; title: string }>;
  ics?: {
    filename: string;
    icsContent: string;
  } | null;
}

export interface PersistedReportCacheRow {
  key: string;
  result: AnalysisResult;
  steps: McpTraceStep[];
  cachedAt: number;
}

export interface PersistedChatCacheRow {
  key: string;
  messages: PersistedChatMessage[];
  updatedAt: number;
}

const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 天自动过期清理
const MAX_CACHE_ENTRIES = 40;

class MediLensDatabase extends Dexie {
  profiles!: Table<FamilyProfile, string>;
  history!: Table<LocalHistoryRecord, string>;
  reportCache!: Table<PersistedReportCacheRow, string>;
  chatCache!: Table<PersistedChatCacheRow, string>;
  mealLogs!: Table<DailyMealLogEntry, string>;

  constructor() {
    super('MediKagamiLocalPrivacyDB');
    this.version(1).stores({
      profiles: 'id, name, age',
      history: 'id, createdAt, mode, overallRisk',
    });
    this.version(2).stores({
      profiles: 'id, name, age',
      history: 'id, createdAt, mode, overallRisk',
      reportCache: 'key, cachedAt',
      chatCache: 'key, updatedAt',
    });
    this.version(3).stores({
      profiles: 'id, name, age',
      history: 'id, createdAt, mode, overallRisk',
      reportCache: 'key, cachedAt',
      chatCache: 'key, updatedAt',
      mealLogs: 'id, dateKey, profileId, [profileId+dateKey], createdAt',
    });
  }
}

export const db = typeof window !== 'undefined' ? new MediLensDatabase() : null;

const LEGACY_PROFILE_MIGRATION: Record<
  string,
  { oldName: string; name: string; roleLabel: string }
> = {
  'profile-self': {
    oldName: '控糖减脂的我',
    name: '青年',
    roleLabel: '青年 · 控糖减脂',
  },
  'profile-grandpa': {
    oldName: '慢病爷爷',
    name: '老人',
    roleLabel: '老人 · 慢病在服药',
  },
  'profile-baby': {
    oldName: '花生过敏宝宝',
    name: '儿童',
    roleLabel: '儿童 · 过敏防护',
  },
};

export async function ensureSeedProfiles(): Promise<FamilyProfile[]> {
  if (!db) return DEFAULT_FAMILY_PROFILES;
  try {
    const existing = await db.profiles.toArray();
    if (existing.length > 0) {
      let dirty = false;
      const migrated = existing.map((profile) => {
        const rule = LEGACY_PROFILE_MIGRATION[profile.id];
        if (rule && profile.name === rule.oldName) {
          dirty = true;
          return { ...profile, name: rule.name, roleLabel: rule.roleLabel };
        }
        return profile;
      });
      if (dirty) {
        await db.profiles.bulkPut(migrated);
      }
      return migrated;
    }
    await db.profiles.bulkPut(DEFAULT_FAMILY_PROFILES);
    return DEFAULT_FAMILY_PROFILES;
  } catch {
    return DEFAULT_FAMILY_PROFILES;
  }
}

export async function saveProfileToDb(profile: FamilyProfile): Promise<void> {
  if (!db) return;
  try {
    await db.profiles.put(profile);
  } catch {
    // 隐私无痕模式下优雅降级为内存态
  }
}

export async function deleteProfileFromDb(id: string): Promise<void> {
  if (!db) return;
  try {
    await db.profiles.delete(id);
  } catch {
    // ignore
  }
}

export async function saveHistoryToDb(record: LocalHistoryRecord): Promise<void> {
  if (!db) return;
  try {
    await db.history.put(record);
    // 仅保留最近 20 条本地记录，控制端侧空间
    const all = await db.history.orderBy('createdAt').reverse().toArray();
    if (all.length > 20) {
      const toRemove = all.slice(20).map((item) => item.id);
      await db.history.bulkDelete(toRemove);
    }
  } catch {
    // ignore
  }
}

export async function loadHistoryFromDb(): Promise<LocalHistoryRecord[]> {
  if (!db) return [];
  try {
    return await db.history.orderBy('createdAt').reverse().limit(12).toArray();
  } catch {
    return [];
  }
}

export async function loadReportCacheFromDb(): Promise<
  Record<string, { result: AnalysisResult; steps: McpTraceStep[]; cachedAt: number }>
> {
  if (!db) return {};
  try {
    const cutoff = Date.now() - CACHE_TTL_MS;
    const rows = await db.reportCache.toArray();
    const expiredKeys: string[] = [];
    const map: Record<
      string,
      { result: AnalysisResult; steps: McpTraceStep[]; cachedAt: number }
    > = {};

    for (const row of rows) {
      if (row.cachedAt < cutoff) {
        expiredKeys.push(row.key);
      } else {
        map[row.key] = {
          result: row.result,
          steps: row.steps,
          cachedAt: row.cachedAt,
        };
      }
    }

    if (expiredKeys.length > 0) {
      await db.reportCache.bulkDelete(expiredKeys);
    }
    return map;
  } catch {
    return {};
  }
}

export async function saveReportCacheToDb(
  key: string,
  entry: { result: AnalysisResult; steps: McpTraceStep[]; cachedAt: number }
): Promise<void> {
  if (!db) return;
  try {
    await db.reportCache.put({
      key,
      result: entry.result,
      steps: entry.steps,
      cachedAt: entry.cachedAt,
    });
    const ordered = await db.reportCache.orderBy('cachedAt').reverse().toArray();
    if (ordered.length > MAX_CACHE_ENTRIES) {
      await db.reportCache.bulkDelete(
        ordered.slice(MAX_CACHE_ENTRIES).map((r) => r.key)
      );
    }
  } catch {
    // ignore in private mode
  }
}

export async function deleteReportCacheFromDb(key: string): Promise<void> {
  if (!db) return;
  try {
    await db.reportCache.delete(key);
  } catch {
    // ignore
  }
}

export async function loadChatCacheFromDb(): Promise<
  Record<string, PersistedChatMessage[]>
> {
  if (!db) return {};
  try {
    const cutoff = Date.now() - CACHE_TTL_MS;
    const rows = await db.chatCache.toArray();
    const expiredKeys: string[] = [];
    const map: Record<string, PersistedChatMessage[]> = {};

    for (const row of rows) {
      if (row.updatedAt < cutoff) {
        expiredKeys.push(row.key);
      } else {
        // 清理意外刷新残留的 streaming 标志
        map[row.key] = row.messages.map((m) => ({ ...m, streaming: false }));
      }
    }

    if (expiredKeys.length > 0) {
      await db.chatCache.bulkDelete(expiredKeys);
    }
    return map;
  } catch {
    return {};
  }
}

export async function saveChatCacheToDb(
  key: string,
  messages: PersistedChatMessage[]
): Promise<void> {
  if (!db) return;
  try {
    if (messages.length === 0) {
      await db.chatCache.delete(key);
      return;
    }
    await db.chatCache.put({
      key,
      messages: messages.map((m) => ({ ...m, streaming: false })),
      updatedAt: Date.now(),
    });
    const ordered = await db.chatCache.orderBy('updatedAt').reverse().toArray();
    if (ordered.length > MAX_CACHE_ENTRIES) {
      await db.chatCache.bulkDelete(
        ordered.slice(MAX_CACHE_ENTRIES).map((r) => r.key)
      );
    }
  } catch {
    // ignore
  }
}

const MEAL_LOG_RETENTION_MS = 1000 * 60 * 60 * 24 * 30; // 本地保留近 30 天饮食打卡

export async function loadMealLogsFromDb(): Promise<DailyMealLogEntry[]> {
  if (!db) return [];
  try {
    const cutoff = Date.now() - MEAL_LOG_RETENTION_MS;
    const all = await db.mealLogs.orderBy('createdAt').reverse().toArray();
    const expired = all.filter((row) => row.createdAt < cutoff).map((r) => r.id);
    if (expired.length > 0) {
      await db.mealLogs.bulkDelete(expired);
    }
    return all.filter((row) => row.createdAt >= cutoff).slice(0, 120);
  } catch {
    return [];
  }
}

export async function saveMealLogToDb(entry: DailyMealLogEntry): Promise<void> {
  if (!db) return;
  try {
    await db.mealLogs.put(entry);
  } catch {
    // ignore in private mode
  }
}

export async function deleteMealLogFromDb(id: string): Promise<void> {
  if (!db) return;
  try {
    await db.mealLogs.delete(id);
  } catch {
    // ignore
  }
}
