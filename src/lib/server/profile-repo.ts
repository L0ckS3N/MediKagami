import type {
  ActiveMedication,
  DailyMealLogEntry,
  FamilyProfile,
  LocalHistoryRecord,
  MealFoodItem,
  MealSlot,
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

interface MealLogRow {
  id: string;
  date_key: string;
  profile_id: string;
  profile_name: string;
  meal_slot: MealSlot;
  title: string;
  calories_kcal: number;
  energy_kj: number;
  protein_g: number;
  fat_g: number;
  carb_g: number;
  sugar_g: number;
  sodium_mg: number;
  fiber_g: number;
  portion_multiplier: number;
  items_json: string;
  overall_risk: RiskLevel;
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

export const MAX_USER_PROFILES = 12;

export class ProfileLimitExceededError extends Error {
  public readonly maxProfiles: number;

  constructor(maxProfiles = MAX_USER_PROFILES) {
    super(`每位用户最多支持保存 ${maxProfiles} 个家庭健康档案`);
    this.name = 'ProfileLimitExceededError';
    this.maxProfiles = maxProfiles;
  }
}

export function upsertUserProfile(userId: string, profile: FamilyProfile): FamilyProfile[] {
  const db = getDb();
  const now = Date.now();

  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare('SELECT sort_order, created_at FROM family_profiles WHERE user_id = ? AND id = ?')
      .get(userId, profile.id) as { sort_order: number; created_at: number } | undefined;

    if (!existing) {
      const countRow = db
        .prepare('SELECT COUNT(*) as cnt FROM family_profiles WHERE user_id = ?')
        .get(userId) as { cnt: number };
      if (countRow.cnt >= MAX_USER_PROFILES) {
        throw new ProfileLimitExceededError(MAX_USER_PROFILES);
      }
    }

    const nextOrder =
      existing?.sort_order ??
      ((
        db
          .prepare(
            'SELECT COALESCE(MAX(sort_order), -1) + 1 as next_order FROM family_profiles WHERE user_id = ?'
          )
          .get(userId) as { next_order: number }
      ).next_order ?? 0);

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

    // 按药箱条目 id 去重，避免单次提交重复 id 触发主键约束 500
    const seenMedIds = new Set<string>();
    const uniqueMeds: ActiveMedication[] = [];
    for (const med of profile.medications) {
      const normalizedId = med.id.trim();
      if (!normalizedId || seenMedIds.has(normalizedId)) continue;
      seenMedIds.add(normalizedId);
      uniqueMeds.push({ ...med, id: normalizedId });
      if (uniqueMeds.length >= 20) break;
    }

    for (const med of uniqueMeds) {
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
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure if no transaction is active
    }
    throw err;
  }

  return listUserProfiles(userId);
}

export function deleteUserProfile(
  userId: string,
  profileId: string
): { deleted: boolean; reason?: 'not_found' | 'last_profile'; profiles: FamilyProfile[] } {
  const db = getDb();
  let deleted = false;
  let reason: 'not_found' | 'last_profile' | undefined;

  db.exec('BEGIN IMMEDIATE');
  try {
    const targetRow = db
      .prepare('SELECT id FROM family_profiles WHERE user_id = ? AND id = ?')
      .get(userId, profileId) as { id: string } | undefined;

    if (!targetRow) {
      reason = 'not_found';
    } else {
      const countRow = db
        .prepare('SELECT COUNT(*) as cnt FROM family_profiles WHERE user_id = ?')
        .get(userId) as { cnt: number };

      if (countRow.cnt <= 1) {
        reason = 'last_profile';
      } else {
        const result = db
          .prepare('DELETE FROM family_profiles WHERE user_id = ? AND id = ?')
          .run(userId, profileId);
        if (Number(result.changes) > 0) {
          deleted = true;
        } else {
          reason = 'not_found';
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure if no transaction is active
    }
    throw err;
  }

  return {
    deleted,
    ...(reason ? { reason } : {}),
    profiles: listUserProfiles(userId),
  };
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

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO scan_history (
        id, user_id, mode, item_title, profile_name, overall_risk, sample_id, summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, id) DO UPDATE SET
        mode = excluded.mode,
        item_title = excluded.item_title,
        profile_name = excluded.profile_name,
        overall_risk = excluded.overall_risk,
        sample_id = COALESCE(excluded.sample_id, scan_history.sample_id),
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

    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }

  return listUserScanHistory(userId);
}

export function listUserMealLogs(
  userId: string,
  dateKey?: string,
  limit = 80
): DailyMealLogEntry[] {
  const db = getDb();
  const rows = (
    dateKey
      ? db
          .prepare(`
            SELECT id, date_key, profile_id, profile_name, meal_slot, title,
                   calories_kcal, energy_kj, protein_g, fat_g, carb_g, sugar_g,
                   sodium_mg, fiber_g, portion_multiplier, items_json, overall_risk, created_at
            FROM daily_meal_logs
            WHERE user_id = ? AND date_key = ?
            ORDER BY created_at DESC
            LIMIT ?
          `)
          .all(userId, dateKey, limit)
      : db
          .prepare(`
            SELECT id, date_key, profile_id, profile_name, meal_slot, title,
                   calories_kcal, energy_kj, protein_g, fat_g, carb_g, sugar_g,
                   sodium_mg, fiber_g, portion_multiplier, items_json, overall_risk, created_at
            FROM daily_meal_logs
            WHERE user_id = ?
            ORDER BY created_at DESC
            LIMIT ?
          `)
          .all(userId, limit)
  ) as unknown as MealLogRow[];

  return rows.map((r) => ({
    id: r.id,
    dateKey: r.date_key,
    profileId: r.profile_id,
    profileName: r.profile_name,
    mealSlot: r.meal_slot,
    title: r.title,
    caloriesKcal: r.calories_kcal,
    energyKj: r.energy_kj,
    proteinG: r.protein_g,
    fatG: r.fat_g,
    carbG: r.carb_g,
    sugarG: r.sugar_g,
    sodiumMg: r.sodium_mg,
    fiberG: r.fiber_g,
    portionMultiplier: r.portion_multiplier,
    items: safeJsonParse<MealFoodItem[]>(r.items_json, []),
    overallRisk: r.overall_risk,
    createdAt: r.created_at,
    source: 'cloud',
  }));
}

/**
 * 保存每日饮食热量打卡摘要（遵循隐私分级：绝不保存用户实拍原图）
 */
export function saveUserMealLog(
  userId: string,
  entry: Omit<DailyMealLogEntry, 'thumbnailDataUrl' | 'source'>
): DailyMealLogEntry[] {
  const db = getDb();
  const createdAt = entry.createdAt ?? Date.now();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO daily_meal_logs (
        id, user_id, date_key, profile_id, profile_name, meal_slot, title,
        calories_kcal, energy_kj, protein_g, fat_g, carb_g, sugar_g,
        sodium_mg, fiber_g, portion_multiplier, items_json, overall_risk, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, id) DO UPDATE SET
        date_key = excluded.date_key,
        profile_id = excluded.profile_id,
        profile_name = excluded.profile_name,
        meal_slot = excluded.meal_slot,
        title = excluded.title,
        calories_kcal = excluded.calories_kcal,
        energy_kj = excluded.energy_kj,
        protein_g = excluded.protein_g,
        fat_g = excluded.fat_g,
        carb_g = excluded.carb_g,
        sugar_g = excluded.sugar_g,
        sodium_mg = excluded.sodium_mg,
        fiber_g = excluded.fiber_g,
        portion_multiplier = excluded.portion_multiplier,
        items_json = excluded.items_json,
        overall_risk = excluded.overall_risk,
        created_at = excluded.created_at
    `).run(
      entry.id,
      userId,
      entry.dateKey.slice(0, 16),
      entry.profileId.slice(0, 64),
      entry.profileName.slice(0, 32),
      entry.mealSlot,
      entry.title.slice(0, 80),
      Math.max(0, Math.round(entry.caloriesKcal)),
      Math.max(0, Math.round(entry.energyKj)),
      Math.max(0, Number(entry.proteinG) || 0),
      Math.max(0, Number(entry.fatG) || 0),
      Math.max(0, Number(entry.carbG) || 0),
      Math.max(0, Number(entry.sugarG) || 0),
      Math.max(0, Number(entry.sodiumMg) || 0),
      Math.max(0, Number(entry.fiberG) || 0),
      Math.max(0.1, Math.min(5, Number(entry.portionMultiplier) || 1)),
      JSON.stringify((entry.items ?? []).slice(0, 20)),
      entry.overallRisk,
      createdAt
    );

    // 每位用户云端最多保留最近 120 条打卡记录
    db.prepare(`
      DELETE FROM daily_meal_logs
      WHERE user_id = ? AND id NOT IN (
        SELECT id FROM daily_meal_logs
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 120
      )
    `).run(userId, userId);

    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }

  return listUserMealLogs(userId);
}

export function deleteUserMealLog(
  userId: string,
  logId: string
): DailyMealLogEntry[] {
  const db = getDb();
  db.prepare('DELETE FROM daily_meal_logs WHERE user_id = ? AND id = ?').run(
    userId,
    logId
  );
  return listUserMealLogs(userId);
}
