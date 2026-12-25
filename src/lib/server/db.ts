import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';

declare global {
  var __medikagamiSqliteDb: DatabaseSync | undefined;
  var __medikagamiSqlitePath: string | undefined;
  var __medikagamiDemoSeedSignature: string | undefined;
}

const DEFAULT_DEMO_USER_ID = 'user-demo-judge';

const LEGACY_SQLITE_PROFILE_RENAMES: Array<{
  id: string;
  oldName: string;
  newName: string;
  newRoleLabel: string;
}> = [
  {
    id: 'profile-self',
    oldName: '控糖减脂的我',
    newName: '青年',
    newRoleLabel: '青年 · 控糖减脂',
  },
  {
    id: 'profile-grandpa',
    oldName: '慢病爷爷',
    newName: '老人',
    newRoleLabel: '老人 · 慢病在服药',
  },
  {
    id: 'profile-baby',
    oldName: '花生过敏宝宝',
    newName: '儿童',
    newRoleLabel: '儿童 · 过敏防护',
  },
];

export function getTodayDateKey(now: Date = new Date()): string {
  // 按 UTC+8（北京时间）自然日统计每日调用额度
  const cstMs = now.getTime() + 8 * 60 * 60 * 1000;
  const cstDate = new Date(cstMs);
  const y = cstDate.getUTCFullYear();
  const m = String(cstDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(cstDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const expectedBuf = Buffer.from(hashHex, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function resolveDatabasePath(): string {
  if (globalThis.__medikagamiSqlitePath) {
    return globalThis.__medikagamiSqlitePath;
  }
  const envPath = process.env.DATABASE_PATH?.trim();
  if (envPath) return envPath;
  return path.join(process.cwd(), 'data', 'medikagami.db');
}

function initializeSchema(db: DatabaseSync, isMemory: boolean): void {
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      daily_ai_limit INTEGER NOT NULL DEFAULT 20,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      user_agent TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS family_profiles (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      role_label TEXT NOT NULL,
      age INTEGER NOT NULL,
      avatar_emoji TEXT NOT NULL DEFAULT '🙂',
      accent_color TEXT NOT NULL DEFAULT '#0F766E',
      conditions_json TEXT NOT NULL DEFAULT '[]',
      allergens_json TEXT NOT NULL DEFAULT '[]',
      daily_limits_json TEXT NOT NULL,
      summary_note TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS medications (
      id TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      brand_name TEXT NOT NULL,
      active_ingredients_json TEXT NOT NULL DEFAULT '[]',
      dosage_note TEXT NOT NULL DEFAULT '',
      schedule_hint TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, profile_id, id),
      FOREIGN KEY (user_id, profile_id) REFERENCES family_profiles(user_id, id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_medications_profile ON medications(user_id, profile_id);

    CREATE TABLE IF NOT EXISTS scan_history (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      mode TEXT NOT NULL,
      item_title TEXT NOT NULL,
      profile_name TEXT NOT NULL,
      overall_risk TEXT NOT NULL,
      sample_id TEXT,
      summary TEXT,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_scan_history_user_time ON scan_history(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      ip_address TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      runtime_mode TEXT NOT NULL,
      date_key TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_usage_user_date ON ai_usage_logs(user_id, date_key);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_date ON ai_usage_logs(date_key);

    CREATE TABLE IF NOT EXISTS daily_meal_logs (
      id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      date_key TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      profile_name TEXT NOT NULL,
      meal_slot TEXT NOT NULL,
      title TEXT NOT NULL,
      calories_kcal INTEGER NOT NULL,
      energy_kj INTEGER NOT NULL,
      protein_g REAL NOT NULL,
      fat_g REAL NOT NULL,
      carb_g REAL NOT NULL,
      sugar_g REAL NOT NULL,
      sodium_mg REAL NOT NULL,
      fiber_g REAL NOT NULL DEFAULT 0,
      portion_multiplier REAL NOT NULL DEFAULT 1,
      items_json TEXT NOT NULL DEFAULT '[]',
      overall_risk TEXT NOT NULL DEFAULT 'SAFE',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_daily_meal_logs_user_date
      ON daily_meal_logs(user_id, date_key, profile_id, created_at DESC);
  `);

  // 幂等表结构迁移：若旧版数据库 medications 主键仍为 (user_id, id)，自动升级为 (user_id, profile_id, id)
  const medCols = db.prepare('PRAGMA table_info(medications)').all() as unknown as Array<{
    name: string;
    pk: number;
  }>;
  const profileIdCol = medCols.find((col) => col.name === 'profile_id');
  if (profileIdCol && profileIdCol.pk === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`
        CREATE TABLE medications_migrated (
          id TEXT NOT NULL,
          profile_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          brand_name TEXT NOT NULL,
          active_ingredients_json TEXT NOT NULL DEFAULT '[]',
          dosage_note TEXT NOT NULL DEFAULT '',
          schedule_hint TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, profile_id, id),
          FOREIGN KEY (user_id, profile_id) REFERENCES family_profiles(user_id, id) ON DELETE CASCADE
        );

        INSERT OR IGNORE INTO medications_migrated (
          id, profile_id, user_id, brand_name, active_ingredients_json,
          dosage_note, schedule_hint, created_at
        )
        SELECT
          id, profile_id, user_id, brand_name, active_ingredients_json,
          dosage_note, schedule_hint, created_at
        FROM medications;

        DROP TABLE medications;
        ALTER TABLE medications_migrated RENAME TO medications;
        CREATE INDEX IF NOT EXISTS idx_medications_profile ON medications(user_id, profile_id);
      `);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback failure if transaction already closed
      }
      throw err;
    }
  }

  // 一次性幂等迁移旧版默认成员显示名（仅建库/重开连接时执行一次，避免每次 GET /api/profiles 触发写操作）
  const renameStmt = db.prepare(`
    UPDATE family_profiles
    SET name = ?, role_label = ?
    WHERE id = ? AND name = ?
  `);
  for (const item of LEGACY_SQLITE_PROFILE_RENAMES) {
    renameStmt.run(item.newName, item.newRoleLabel, item.id, item.oldName);
  }
}

export function seedStarterProfilesForUser(db: DatabaseSync, userId: string): void {
  const existingCount = db
    .prepare('SELECT COUNT(*) as cnt FROM family_profiles WHERE user_id = ?')
    .get(userId) as { cnt: number } | undefined;

  if (existingCount && existingCount.cnt > 0) return;

  const now = Date.now();
  const insertProfile = db.prepare(`
    INSERT INTO family_profiles (
      id, user_id, name, role_label, age, avatar_emoji, accent_color,
      conditions_json, allergens_json, daily_limits_json, summary_note,
      sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertMed = db.prepare(`
    INSERT INTO medications (
      id, profile_id, user_id, brand_name, active_ingredients_json,
      dosage_note, schedule_hint, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // 使用 SAVEPOINT 支持在独立调用或外层注册事务内安全嵌套执行
  db.exec('SAVEPOINT sp_seed_starter_profiles');
  try {
    DEFAULT_FAMILY_PROFILES.forEach((profile, index) => {
      insertProfile.run(
        profile.id,
        userId,
        profile.name,
        profile.roleLabel,
        profile.age,
        profile.avatarEmoji,
        profile.accentColor,
        JSON.stringify(profile.conditions),
        JSON.stringify(profile.allergens),
        JSON.stringify(profile.dailyLimits),
        profile.summaryNote,
        index,
        now,
        now
      );

      for (const med of profile.medications) {
        insertMed.run(
          med.id,
          profile.id,
          userId,
          med.brandName,
          JSON.stringify(med.activeIngredients),
          med.dosageNote,
          med.scheduleHint,
          now
        );
      }
    });
    db.exec('RELEASE SAVEPOINT sp_seed_starter_profiles');
  } catch (err) {
    try {
      db.exec('ROLLBACK TO SAVEPOINT sp_seed_starter_profiles');
      db.exec('RELEASE SAVEPOINT sp_seed_starter_profiles');
    } catch {
      // ignore savepoint cleanup failure if outer transaction aborted
    }
    throw err;
  }
}

export function ensureDemoUserSeeded(db: DatabaseSync): string {
  const demoPassword =
    process.env.DEMO_USER_PASSWORD?.trim() ||
    process.env.DEMO_PASSWORD?.trim() ||
    'MediKagami2026!';
  const demoLimit = Math.max(
    5,
    Number.parseInt(process.env.DEMO_DAILY_AI_LIMIT || '30', 10) || 30
  );
  const signature = `${globalThis.__medikagamiSqlitePath ?? ''}::${demoLimit}::${crypto
    .createHash('sha256')
    .update(demoPassword)
    .digest('hex')}`;

  // 快速路径：演示账号已按当前环境配置同步过时，直接查主键返回，杜绝每次 /api/auth/demo 阻塞主线程跑 scryptSync
  if (globalThis.__medikagamiDemoSeedSignature === signature) {
    const cachedRow = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get('demo') as { id: string } | undefined;
    if (cachedRow?.id) {
      return cachedRow.id;
    }
  }

  const existing = db
    .prepare('SELECT id, password_hash, daily_ai_limit FROM users WHERE username = ?')
    .get('demo') as
    | { id: string; password_hash: string; daily_ai_limit: number }
    | undefined;

  if (existing?.id) {
    const needsLimitSync = existing.daily_ai_limit !== demoLimit;
    const needsPasswordSync = !verifyPasswordScrypt(demoPassword, existing.password_hash);
    if (needsLimitSync || needsPasswordSync) {
      const nextHash = needsPasswordSync
        ? hashPasswordScrypt(demoPassword)
        : existing.password_hash;
      db.prepare(
        'UPDATE users SET password_hash = ?, daily_ai_limit = ?, updated_at = ? WHERE id = ?'
      ).run(nextHash, demoLimit, Date.now(), existing.id);
    }
    seedStarterProfilesForUser(db, existing.id);
    globalThis.__medikagamiDemoSeedSignature = signature;
    return existing.id;
  }

  const now = Date.now();

  db.prepare(`
    INSERT INTO users (
      id, username, email, display_name, password_hash, role, daily_ai_limit, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    DEFAULT_DEMO_USER_ID,
    'demo',
    'demo@medikagami.local',
    '评委体验账号',
    hashPasswordScrypt(demoPassword),
    'demo',
    demoLimit,
    now,
    now
  );

  seedStarterProfilesForUser(db, DEFAULT_DEMO_USER_ID);
  globalThis.__medikagamiDemoSeedSignature = signature;
  return DEFAULT_DEMO_USER_ID;
}

export function getDb(): DatabaseSync {
  const targetPath = resolveDatabasePath();
  if (
    globalThis.__medikagamiSqliteDb &&
    globalThis.__medikagamiSqlitePath === targetPath
  ) {
    return globalThis.__medikagamiSqliteDb;
  }

  const isMemory = targetPath === ':memory:';
  if (!isMemory) {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(targetPath);
  initializeSchema(db, isMemory);
  globalThis.__medikagamiSqliteDb = db;
  globalThis.__medikagamiSqlitePath = targetPath;
  if (process.env.ENABLE_DEMO_LOGIN !== 'false') {
    ensureDemoUserSeeded(db);
  }
  return db;
}

/**
 * 轻量数据库连接探活（仅执行 SELECT 1，避免 /api/health 每次全表 COUNT(*) 扫描）
 */
export function pingDb(): boolean {
  const db = getDb();
  const row = db.prepare('SELECT 1 as ok').get() as { ok: number } | undefined;
  return row?.ok === 1;
}

export function getDbStats(): {
  path: string;
  usersCount: number;
  profilesCount: number;
  historyCount: number;
} {
  const db = getDb();
  const usersCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }
  ).cnt;
  const profilesCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM family_profiles').get() as { cnt: number }
  ).cnt;
  const historyCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM scan_history').get() as { cnt: number }
  ).cnt;

  return {
    path: resolveDatabasePath() === ':memory:' ? ':memory:' : 'sqlite-local',
    usersCount,
    profilesCount,
    historyCount,
  };
}

/**
 * 仅供 Vitest 自动化测试重置独立内存数据库使用
 */
export function resetDatabaseForTests(customPath = ':memory:'): DatabaseSync {
  if (globalThis.__medikagamiSqliteDb) {
    try {
      globalThis.__medikagamiSqliteDb.close();
    } catch {
      // ignore close errors
    }
  }
  globalThis.__medikagamiSqliteDb = undefined;
  globalThis.__medikagamiSqlitePath = customPath;
  globalThis.__medikagamiDemoSeedSignature = undefined;
  return getDb();
}
