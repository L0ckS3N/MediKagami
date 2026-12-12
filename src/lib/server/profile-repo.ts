import type {
  ActiveMedication,
  FamilyProfile,
  LocalHistoryRecord,
  RiskLevel,
  ScanMode,
} from '@/types/medilens';
import { getDb, seedStarterProfilesForUser } from './db';

interface ProfileRow {
  id: string;
  name: string;
  role_label: string;
  age: number;
  avatar_emoji: string;
  accent_color: string;
  conditions_json: string;
  allergens_json: string;
  daily_limits_json: string;
  summary_note: string;
  sort_order: number;
}

interface MedRow {
  id: string;
  profile_id: string;
  brand_name: string;
  active_ingredients_json: string;
  dosage_note: string;
  schedule_hint: string;
}

interface HistoryRow {
  id: string;
  mode: ScanMode;
  item_title: string;
  profile_name: string;
  overall_risk: RiskLevel;
  sample_id: string | null;
  summary: string | null;
  created_at: number;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function listUserProfiles(userId: string): FamilyProfile[] {
  const db = getDb();
  seedStarterProfilesForUser(db, userId);

  const profileRows = db
    .prepare(`
      SELECT id, name, role_label, age, avatar_emoji, accent_color,
             conditions_json, allergens_json, daily_limits_json, summary_note, sort_order
      FROM family_profiles
      WHERE user_id = ?
      ORDER BY sort_order ASC, created_at ASC
    `)
    .all(userId) as unknown as ProfileRow[];

  const medRows = db
    .prepare(`
      SELECT id, profile_id, brand_name, active_ingredients_json, dosage_note, schedule_hint
      FROM medications
      WHERE user_id = ?
      ORDER BY created_at ASC
    `)
    .all(userId) as unknown as MedRow[];

  const medsByProfile = new Map<string, ActiveMedication[]>();
  for (const m of medRows) {
    const list = medsByProfile.get(m.profile_id) ?? [];
    list.push({
      id: m.id,
      brandName: m.brand_name,
      activeIngredients: safeJsonParse<string[]>(m.active_ingredients_json, []),
      dosageNote: m.dosage_note,
      scheduleHint: m.schedule_hint,
    });
    medsByProfile.set(m.profile_id, list);
  }

  return profileRows.map((p) => ({
    id: p.id,
    name: p.name,
    roleLabel: p.role_label,
    age: p.age,
    avatarEmoji: p.avatar_emoji,
    accentColor: p.accent_color,
    conditions: safeJsonParse<string[]>(p.conditions_json, []),
    allergens: safeJsonParse<string[]>(p.allergens_json, []),
    medications: medsByProfile.get(p.id) ?? [],
    dailyLimits: safeJsonParse(p.daily_limits_json, {
      sugarGrams: 25,
      sodiumMg: 2000,
      fatGrams: 60,
      energyKj: 8400,
    }),
    summaryNote: p.summary_note,
  }));
}

export function upsertUserProfile(userId: string, profile: FamilyProfile): FamilyProfile[] {
  const db = getDb();
  const now = Date.now();

  const existing = db
    .prepare('SELECT sort_order, created_at FROM family_profiles WHERE user_id = ? AND id = ?')
    .get(userId, profile.id) as { sort_order: number; created_at: number } | undefined;

  const nextOrder =
    existing?.sort_order ??
    ((
      db
        .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 as next_order FROM family_profiles WHERE user_id = ?')
        .get(userId) as { next_order: number }
    ).next_order ?? 0);

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO family_profiles (
        id, user_id, name, role_label, age, avatar_emoji, accent_color,
        conditions_json, allergens_json, daily_limits_json, summary_note,
        sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, id) DO UPDATE SET
        name = excluded.name,
        role_label = excluded.role_label,
        age = excluded.age,
        avatar_emoji = excluded.avatar_emoji,
        accent_color = excluded.accent_color,
        conditions_json = excluded.conditions_json,
        allergens_json = excluded.allergens_json,
        daily_limits_json = excluded.daily_limits_json,
        summary_note = excluded.summary_note,
        updated_at = excluded.updated_at
    `).run(
      profile.id,
      userId,
      profile.name.trim().slice(0, 24),
      profile.roleLabel.trim().slice(0, 32),
      Math.max(0, Math.min(120, Math.round(profile.age))),
      profile.avatarEmoji || '🙂',
      profile.accentColor || '#0F766E',
      JSON.stringify(profile.conditions.slice(0, 12)),
      JSON.stringify(profile.allergens.slice(0, 12)),
      JSON.stringify(profile.dailyLimits),
      profile.summaryNote.slice(0, 120),
      nextOrder,
      existing?.created_at ?? now,
      now
    );

    db.prepare('DELETE FROM medications WHERE user_id = ? AND profile_id = ?').run(
      userId,
      profile.id
    );

    const insertMed = db.prepare(`
      INSERT INTO medications (
        id, profile_id, user_id, brand_name, active_ingredients_json,
        dosage_note, schedule_hint, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const med of profile.medications.slice(0, 20)) {
      insertMed.run(
        med.id,
        profile.id,
        userId,
        med.brandName.trim().slice(0, 48),
        JSON.stringify(med.activeIngredients.slice(0, 12)),
        med.dosageNote.slice(0, 64),
        med.scheduleHint.slice(0, 64),
        now
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return listUserProfiles(userId);
}

export function deleteUserProfile(
  userId: string,
  profileId: string
): { deleted: boolean; profiles: FamilyProfile[] } {
  const db = getDb();
  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM family_profiles WHERE user_id = ?')
    .get(userId) as { cnt: number };

  if (countRow.cnt <= 1) {
    return { deleted: false, profiles: listUserProfiles(userId) };
  }

  db.prepare('DELETE FROM family_profiles WHERE user_id = ? AND id = ?').run(
    userId,
    profileId
  );

  return { deleted: true, profiles: listUserProfiles(userId) };
}

export function listUserScanHistory(userId: string, limit = 15): LocalHistoryRecord[] {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT id, mode, item_title, profile_name, overall_risk, sample_id, summary, created_at
      FROM scan_history
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `)
    .all(userId, limit) as unknown as HistoryRow[];

  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    mode: r.mode,
    itemTitle: r.item_title,
    profileName: r.profile_name,
    overallRisk: r.overall_risk,
    sampleId: r.sample_id ?? undefined,
    summary: r.summary ?? undefined,
    source: 'cloud',
  }));
}

/**
 * 隐私分级存储：云端数据库仅保存检测摘要与结果标签，绝不保存任何用户实拍原图！
 */
export function saveUserScanHistory(
  userId: string,
  record: {
    id: string;
    mode: ScanMode;
    itemTitle: string;
    profileName: string;
    overallRisk: RiskLevel;
    sampleId?: string;
    summary?: string;
    createdAt?: number;
  }
): LocalHistoryRecord[] {
  const db = getDb();
  const createdAt = record.createdAt ?? Date.now();

  db.prepare(`
    INSERT INTO scan_history (
      id, user_id, mode, item_title, profile_name, overall_risk, sample_id, summary, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, id) DO UPDATE SET
      item_title = excluded.item_title,
      profile_name = excluded.profile_name,
      overall_risk = excluded.overall_risk,
      summary = excluded.summary,
      created_at = excluded.created_at
  `).run(
    record.id,
    userId,
    record.mode,
    record.itemTitle.slice(0, 80),
    record.profileName.slice(0, 32),
    record.overallRisk,
    record.sampleId ?? null,
    record.summary?.slice(0, 240) ?? null,
    createdAt
  );

  // 每位用户云端最多保留最近 30 条摘要，控制轻量存储
  db.prepare(`
    DELETE FROM scan_history
    WHERE user_id = ? AND id NOT IN (
      SELECT id FROM scan_history
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 30
    )
  `).run(userId, userId);

  return listUserScanHistory(userId);
}
