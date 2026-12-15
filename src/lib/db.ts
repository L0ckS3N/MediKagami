import Dexie, { type Table } from 'dexie';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import type {
  AnalysisResult,
  DailyMealLogEntry,
  FamilyProfile,
  LocalHistoryRecord,
  McpTraceStep,
} from '@/types/medilens';

export const GUEST_OWNER_ID = 'guest';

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

type ScopedProfileRow = FamilyProfile & { ownerId: string };
type ScopedHistoryRow = LocalHistoryRecord & { ownerId: string };
type ScopedReportCacheRow = PersistedReportCacheRow & { ownerId: string };
type ScopedChatCacheRow = PersistedChatCacheRow & { ownerId: string };
type ScopedMealLogRow = DailyMealLogEntry & { ownerId: string };

const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 天自动过期清理
const MAX_CACHE_ENTRIES = 40;
const MEAL_LOG_RETENTION_MS = 1000 * 60 * 60 * 24 * 30; // 本地保留近 30 天饮食打卡

function normalizeOwnerId(ownerId?: string | null): string {
  const cleaned = ownerId?.trim();
  return cleaned && cleaned.length > 0 ? cleaned : GUEST_OWNER_ID;
}

function stripOwner<T extends { ownerId: string }>(row: T): Omit<T, 'ownerId'> {
  const { ownerId: _ignored, ...rest } = row;
  void _ignored;
  return rest;
}

class MediLensDatabase extends Dexie {
  scopedProfiles!: Table<ScopedProfileRow, [string, string]>;
  scopedHistory!: Table<ScopedHistoryRow, [string, string]>;
  scopedReportCache!: Table<ScopedReportCacheRow, [string, string]>;
  scopedChatCache!: Table<ScopedChatCacheRow, [string, string]>;
  scopedMealLogs!: Table<ScopedMealLogRow, [string, string]>;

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
    // version(4): 引入 ownerId 复合主键彻底隔离不同登录账号与访客本地隐私数据，
    // 同步清理旧版未分区全局表，防止跨账号数据串号泄露
    this.version(4).stores({
      profiles: null,
      history: null,
      reportCache: null,
      chatCache: null,
      mealLogs: null,
      scopedProfiles: '[ownerId+id], ownerId, name, age',
      scopedHistory: '[ownerId+id], ownerId, createdAt, mode, overallRisk',
      scopedReportCache: '[ownerId+key], ownerId, cachedAt',
      scopedChatCache: '[ownerId+key], ownerId, updatedAt',
      scopedMealLogs: '[ownerId+id], ownerId, dateKey, profileId, createdAt',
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

export async function ensureSeedProfiles(
  ownerId: string = GUEST_OWNER_ID
): Promise<FamilyProfile[]> {
  if (!db) return DEFAULT_FAMILY_PROFILES;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    const existing = await db.scopedProfiles
      .where('ownerId')
      .equals(scopedOwner)
      .toArray();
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
        await db.scopedProfiles.bulkPut(migrated);
      }
      return migrated.map(stripOwner);
    }
    const seeded: ScopedProfileRow[] = DEFAULT_FAMILY_PROFILES.map((p) => ({
      ...p,
      ownerId: scopedOwner,
    }));
    await db.scopedProfiles.bulkPut(seeded);
    return DEFAULT_FAMILY_PROFILES;
  } catch {
    return DEFAULT_FAMILY_PROFILES;
  }
}

export async function replaceProfilesInDb(
  ownerId: string,
  profiles: FamilyProfile[]
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    await db.transaction('rw', db.scopedProfiles, async () => {
      await db.scopedProfiles.where('ownerId').equals(scopedOwner).delete();
      if (profiles.length > 0) {
        await db.scopedProfiles.bulkPut(
          profiles.map((p) => ({ ...p, ownerId: scopedOwner }))
        );
      }
    });
  } catch {
    // 隐私无痕模式下优雅降级为内存态
  }
}

export async function saveProfileToDb(
  profile: FamilyProfile,
  ownerId: string = GUEST_OWNER_ID
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    await db.scopedProfiles.put({ ...profile, ownerId: scopedOwner });
  } catch {
    // 隐私无痕模式下优雅降级为内存态
  }
}

export async function deleteProfileFromDb(
  id: string,
  ownerId: string = GUEST_OWNER_ID
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    await db.scopedProfiles.delete([scopedOwner, id]);
  } catch {
    // ignore
  }
}

export async function saveHistoryToDb(
  record: LocalHistoryRecord,
  ownerId: string = GUEST_OWNER_ID
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    await db.scopedHistory.put({ ...record, ownerId: scopedOwner });
    // 每个账号仅保留最近 20 条本地记录，控制端侧空间
    const all = (
      await db.scopedHistory.where('ownerId').equals(scopedOwner).toArray()
    ).sort((a, b) => b.createdAt - a.createdAt);
    if (all.length > 20) {
      const toRemove: Array<[string, string]> = all
        .slice(20)
        .map((item) => [scopedOwner, item.id]);
      await db.scopedHistory.bulkDelete(toRemove);
    }
  } catch {
    // ignore
  }
}

export async function loadHistoryFromDb(
  ownerId: string = GUEST_OWNER_ID
): Promise<LocalHistoryRecord[]> {
  if (!db) return [];
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    const rows = await db.scopedHistory
      .where('ownerId')
      .equals(scopedOwner)
      .toArray();
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map(stripOwner);
  } catch {
    return [];
  }
}

export async function loadReportCacheFromDb(
  ownerId: string = GUEST_OWNER_ID
): Promise<
  Record<string, { result: AnalysisResult; steps: McpTraceStep[]; cachedAt: number }>
> {
  if (!db) return {};
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    const cutoff = Date.now() - CACHE_TTL_MS;
    const rows = await db.scopedReportCache
      .where('ownerId')
      .equals(scopedOwner)
      .toArray();
    const expiredKeys: Array<[string, string]> = [];
    const map: Record<
      string,
      { result: AnalysisResult; steps: McpTraceStep[]; cachedAt: number }
    > = {};

    for (const row of rows) {
      if (row.cachedAt < cutoff) {
        expiredKeys.push([scopedOwner, row.key]);
      } else {
        map[row.key] = {
          result: row.result,
          steps: row.steps,
          cachedAt: row.cachedAt,
        };
      }
    }

    if (expiredKeys.length > 0) {
      await db.scopedReportCache.bulkDelete(expiredKeys);
    }
    return map;
  } catch {
    return {};
  }
}

export async function saveReportCacheToDb(
  key: string,
  entry: { result: AnalysisResult; steps: McpTraceStep[]; cachedAt: number },
  ownerId: string = GUEST_OWNER_ID
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    await db.scopedReportCache.put({
      ownerId: scopedOwner,
      key,
      result: entry.result,
      steps: entry.steps,
      cachedAt: entry.cachedAt,
    });
    const ordered = (
      await db.scopedReportCache.where('ownerId').equals(scopedOwner).toArray()
    ).sort((a, b) => b.cachedAt - a.cachedAt);
    if (ordered.length > MAX_CACHE_ENTRIES) {
      await db.scopedReportCache.bulkDelete(
        ordered.slice(MAX_CACHE_ENTRIES).map((r) => [scopedOwner, r.key])
      );
    }
  } catch {
    // ignore in private mode
  }
}

export async function deleteReportCacheFromDb(
  key: string,
  ownerId: string = GUEST_OWNER_ID
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    await db.scopedReportCache.delete([scopedOwner, key]);
  } catch {
    // ignore
  }
}

export async function loadChatCacheFromDb(
  ownerId: string = GUEST_OWNER_ID
): Promise<Record<string, PersistedChatMessage[]>> {
  if (!db) return {};
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    const cutoff = Date.now() - CACHE_TTL_MS;
    const rows = await db.scopedChatCache
      .where('ownerId')
      .equals(scopedOwner)
      .toArray();
    const expiredKeys: Array<[string, string]> = [];
    const map: Record<string, PersistedChatMessage[]> = {};

    for (const row of rows) {
      if (row.updatedAt < cutoff) {
        expiredKeys.push([scopedOwner, row.key]);
      } else {
        // 清理意外刷新残留的 streaming 标志
        map[row.key] = row.messages.map((m) => ({ ...m, streaming: false }));
      }
    }

    if (expiredKeys.length > 0) {
      await db.scopedChatCache.bulkDelete(expiredKeys);
    }
    return map;
  } catch {
    return {};
  }
}

export async function saveChatCacheToDb(
  key: string,
  messages: PersistedChatMessage[],
  ownerId: string = GUEST_OWNER_ID
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    if (messages.length === 0) {
      await db.scopedChatCache.delete([scopedOwner, key]);
      return;
    }
    await db.scopedChatCache.put({
      ownerId: scopedOwner,
      key,
      messages: messages.map((m) => ({ ...m, streaming: false })),
      updatedAt: Date.now(),
    });
    const ordered = (
      await db.scopedChatCache.where('ownerId').equals(scopedOwner).toArray()
    ).sort((a, b) => b.updatedAt - a.updatedAt);
    if (ordered.length > MAX_CACHE_ENTRIES) {
      await db.scopedChatCache.bulkDelete(
        ordered.slice(MAX_CACHE_ENTRIES).map((r) => [scopedOwner, r.key])
      );
    }
  } catch {
    // ignore
  }
}

export async function loadMealLogsFromDb(
  ownerId: string = GUEST_OWNER_ID
): Promise<DailyMealLogEntry[]> {
  if (!db) return [];
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    const cutoff = Date.now() - MEAL_LOG_RETENTION_MS;
    const all = (
      await db.scopedMealLogs.where('ownerId').equals(scopedOwner).toArray()
    ).sort((a, b) => b.createdAt - a.createdAt);
    const expired: Array<[string, string]> = all
      .filter((row) => row.createdAt < cutoff)
      .map((r) => [scopedOwner, r.id]);
    if (expired.length > 0) {
      await db.scopedMealLogs.bulkDelete(expired);
    }
    return all
      .filter((row) => row.createdAt >= cutoff)
      .slice(0, 120)
      .map(stripOwner);
  } catch {
    return [];
  }
}

export async function saveMealLogToDb(
  entry: DailyMealLogEntry,
  ownerId: string = GUEST_OWNER_ID
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    await db.scopedMealLogs.put({ ...entry, ownerId: scopedOwner });
  } catch {
    // ignore in private mode
  }
}

export async function deleteMealLogFromDb(
  id: string,
  ownerId: string = GUEST_OWNER_ID
): Promise<void> {
  if (!db) return;
  const scopedOwner = normalizeOwnerId(ownerId);
  try {
    await db.scopedMealLogs.delete([scopedOwner, id]);
  } catch {
    // ignore
  }
}
