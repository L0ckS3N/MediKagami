import Dexie, { type Table } from 'dexie';
import type { FamilyProfile, LocalHistoryRecord } from '@/types/medilens';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';

class MediLensDatabase extends Dexie {
  profiles!: Table<FamilyProfile, string>;
  history!: Table<LocalHistoryRecord, string>;

  constructor() {
    super('MediKagamiLocalPrivacyDB');
    this.version(1).stores({
      profiles: 'id, name, age',
      history: 'id, createdAt, mode, overallRisk',
    });
  }
}

export const db = typeof window !== 'undefined' ? new MediLensDatabase() : null;

export async function ensureSeedProfiles(): Promise<FamilyProfile[]> {
  if (!db) return DEFAULT_FAMILY_PROFILES;
  try {
    const existing = await db.profiles.toArray();
    if (existing.length > 0) return existing;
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
