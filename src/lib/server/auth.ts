import crypto from 'node:crypto';
import type { NextResponse } from 'next/server';
import type { AuthUser, UserQuotaInfo } from '@/types/medilens';
import {
  ensureDemoUserSeeded,
  getDb,
  getTodayDateKey,
  hashPasswordScrypt,
  seedStarterProfilesForUser,
  verifyPasswordScrypt,
} from './db';
import { isTrustProxyEnabled } from './security-gateway';

export const SESSION_COOKIE_NAME = 'medikagami_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 天有效会话
const EPHEMERAL_DEMO_RETENTION_MS = 1000 * 60 * 60 * 48; // 独立演示访客账号 48 小时无活跃会话自动回收

let cachedDummyScryptHash: string | null = null;
function getDummyScryptHash(): string {
  if (!cachedDummyScryptHash) {
    cachedDummyScryptHash = hashPasswordScrypt('medikagami-dummy-timing-guard');
  }
  return cachedDummyScryptHash;
}

interface DbUserRow {
  id: string;
  username: string;
  email: string | null;
  display_name: string;
  password_hash: string;
  role: 'user' | 'demo' | 'admin';
  daily_ai_limit: number;
  created_at: number;
}

function mapUserRow(row: DbUserRow): AuthUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    dailyAiLimit: row.daily_ai_limit,
    createdAt: row.created_at,
  };
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function isDemoLoginEnabled(): boolean {
  return process.env.ENABLE_DEMO_LOGIN !== 'false';
}

export function getGlobalDailyAiLimit(): number {
  const raw = Number.parseInt(process.env.DAILY_REQUEST_LIMIT || '300', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 300;
}

export function getDefaultUserDailyAiLimit(): number {
  const raw = Number.parseInt(process.env.USER_DAILY_AI_LIMIT || '20', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 20;
}

export function extractSessionTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      const rawVal = pair.slice(idx + 1).trim();
      if (!rawVal) return null;
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function shouldUseSecureCookie(request: Request): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  if (isTrustProxyEnabled()) {
    const forwardedProto = request.headers.get('x-forwarded-proto');
    if (forwardedProto) {
      return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
    }
  }
  return request.url.startsWith('https://');
}

export function attachSessionCookie(
  response: NextResponse,
  rawToken: string,
  request: Request
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(request),
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(response: NextResponse, request: Request): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(request),
    path: '/',
    maxAge: 0,
  });
}

export function createSessionForUser(
  userId: string,
  userAgent?: string | null
): { token: string; expiresAt: number } {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  // 顺手清理过期 session，保持数据库整洁
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at, user_agent)
    VALUES (?, ?, ?, ?, ?)
  `).run(tokenHash, userId, expiresAt, now, userAgent?.slice(0, 200) || null);

  return { token: rawToken, expiresAt };
}

export function deleteSessionByToken(rawToken: string | null): void {
  if (!rawToken) return;
  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function getAuthenticatedUser(request: Request): AuthUser | null {
  const rawToken = extractSessionTokenFromRequest(request);
  if (!rawToken) return null;

  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();

  const row = db
    .prepare(`
      SELECT u.id, u.username, u.email, u.display_name, u.password_hash, u.role, u.daily_ai_limit, u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?
    `)
    .get(tokenHash, now) as DbUserRow | undefined;

  if (!row) return null;
  return mapUserRow(row);
}

export function registerUserAccount(input: {
  username: string;
  password: string;
  displayName?: string;
  email?: string;
}): { ok: true; user: AuthUser } | { ok: false; error: string; status: number } {
  const username = input.username.trim();
  const email = input.email?.trim() ? input.email.trim().toLowerCase() : null;
  const displayName = (input.displayName?.trim() || username).slice(0, 24);
  const password = input.password;

  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]{2,20}$/.test(username)) {
    return {
      ok: false,
      error: '用户名需为 2~20 位中文、字母、数字或下划线',
      status: 400,
    };
  }
  if (password.length < 6 || password.length > 64) {
    return {
      ok: false,
      error: '密码长度需在 6~64 位之间',
      status: 400,
    };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      ok: false,
      error: '邮箱格式不正确',
      status: 400,
    };
  }

  const db = getDb();
  const now = Date.now();
  const userId = `user-${crypto.randomUUID()}`;
  const dailyLimit = getDefaultUserDailyAiLimit();
  const passwordHash = hashPasswordScrypt(password);

  db.exec('BEGIN IMMEDIATE');
  try {
    const existingUsername = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(username) as { id: string } | undefined;
    if (existingUsername) {
      db.exec('ROLLBACK');
      return { ok: false, error: '该用户名已被注册，请换一个或直接登录', status: 409 };
    }

    if (email) {
      const existingEmail = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(email) as { id: string } | undefined;
      if (existingEmail) {
        db.exec('ROLLBACK');
        return { ok: false, error: '该邮箱已被注册，请直接登录', status: 409 };
      }
    }

    db.prepare(`
      INSERT INTO users (
        id, username, email, display_name, password_hash, role, daily_ai_limit, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'user', ?, ?, ?)
    `).run(userId, username, email, displayName, passwordHash, dailyLimit, now, now);

    seedStarterProfilesForUser(db, userId);

    const created = db
      .prepare(
        'SELECT id, username, email, display_name, password_hash, role, daily_ai_limit, created_at FROM users WHERE id = ?'
      )
      .get(userId) as unknown as DbUserRow;

    db.exec('COMMIT');
    return { ok: true, user: mapUserRow(created) };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // transaction already closed
    }
    const errMsg = err instanceof Error ? err.message : String(err);
    const errCode = (err as { code?: string } | null)?.code;
    if (
      errMsg.includes('UNIQUE constraint failed') ||
      (errCode === 'ERR_SQLITE_ERROR' && /UNIQUE/i.test(errMsg))
    ) {
      return {
        ok: false,
        status: 409,
        error: '该用户名或邮箱已被注册',
      };
    }
    throw err;
  }
}

export function authenticateUserCredentials(input: {
  account: string;
  password: string;
}): { ok: true; user: AuthUser } | { ok: false; error: string; status: number } {
  const account = input.account.trim();
  const password = input.password;
  if (!account || !password) {
    return { ok: false, error: '请输入用户名/邮箱和密码', status: 400 };
  }

  const db = getDb();
  const row = db
    .prepare(`
      SELECT id, username, email, display_name, password_hash, role, daily_ai_limit, created_at
      FROM users
      WHERE username = ? OR email = ?
      LIMIT 1
    `)
    .get(account, account.toLowerCase()) as DbUserRow | undefined;

  // 无论账号是否存在均执行等耗时 scrypt 校验，消除用户名存在性计时侧信道
  const hashToVerify =
    row && row.password_hash.startsWith('scrypt:')
      ? row.password_hash
      : getDummyScryptHash();
  const passwordOk = verifyPasswordScrypt(password, hashToVerify);

  if (!row || !row.password_hash.startsWith('scrypt:') || !passwordOk) {
    return { ok: false, error: '账号或密码错误，请核对后重试', status: 401 };
  }

  return { ok: true, user: mapUserRow(row) };
}

export function loginOrGetDemoUser():
  | { ok: true; user: AuthUser }
  | { ok: false; error: string; status: number } {
  if (!isDemoLoginEnabled()) {
    return { ok: false, error: '当前环境已关闭一键演示登录，请注册或使用自有账号登录', status: 403 };
  }

  const db = getDb();
  const demoId = ensureDemoUserSeeded(db);
  const row = db
    .prepare(
      'SELECT id, username, email, display_name, password_hash, role, daily_ai_limit, created_at FROM users WHERE id = ?'
    )
    .get(demoId) as unknown as DbUserRow;

  return { ok: true, user: mapUserRow(row) };
}

/**
 * 为一键演示访客创建独立隔离的沙箱体验账号（零 scrypt 阻塞、互不干扰家庭档案与药箱，并自动回收过期无会话访客号）
 */
export function loginOrCreateIsolatedDemoUser():
  | { ok: true; user: AuthUser }
  | { ok: false; error: string; status: number } {
  if (!isDemoLoginEnabled()) {
    return { ok: false, error: '当前环境已关闭一键演示登录，请注册或使用自有账号登录', status: 403 };
  }

  const db = getDb();
  const now = Date.now();
  const demoLimit = Math.max(
    5,
    Number.parseInt(process.env.DEMO_DAILY_AI_LIMIT || '30', 10) || 30
  );
  const suffix = crypto.randomBytes(6).toString('hex');
  const userId = `user-demo-${suffix}`;
  const username = `demo_${suffix}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    // 清理过期会话与 48 小时前已无活跃会话的临时演示账号（外键 CASCADE 自动清理其档案/药箱/历史）
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    db.prepare(`
      DELETE FROM users
      WHERE role = 'demo'
        AND id != 'user-demo-judge'
        AND id LIKE 'user-demo-%'
        AND created_at < ?
        AND id NOT IN (SELECT DISTINCT user_id FROM sessions WHERE expires_at > ?)
    `).run(now - EPHEMERAL_DEMO_RETENTION_MS, now);

    db.prepare(`
      INSERT INTO users (
        id, username, email, display_name, password_hash, role, daily_ai_limit, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, 'disabled:ephemeral-demo', 'demo', ?, ?, ?)
    `).run(userId, username, '评委体验账号', demoLimit, now, now);

    seedStarterProfilesForUser(db, userId);

    const created = db
      .prepare(
        'SELECT id, username, email, display_name, password_hash, role, daily_ai_limit, created_at FROM users WHERE id = ?'
      )
      .get(userId) as unknown as DbUserRow;

    db.exec('COMMIT');
    return { ok: true, user: mapUserRow(created) };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export function getUserQuotaInfo(user: AuthUser): UserQuotaInfo {
  const db = getDb();
  const dateKey = getTodayDateKey();
  const globalLimit = getGlobalDailyAiLimit();

  const userUsedRow = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM ai_usage_logs
       WHERE user_id = ? AND date_key = ? AND runtime_mode = 'live-ai'`
    )
    .get(user.id, dateKey) as { cnt: number };

  const globalUsedRow = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM ai_usage_logs
       WHERE date_key = ? AND runtime_mode = 'live-ai'`
    )
    .get(dateKey) as { cnt: number };

  const usedToday = userUsedRow?.cnt ?? 0;
  const globalUsedToday = globalUsedRow?.cnt ?? 0;

  return {
    usedToday,
    limit: user.dailyAiLimit,
    remaining: Math.max(0, user.dailyAiLimit - usedToday),
    globalUsedToday,
    globalLimit,
    dateKey,
  };
}

export function recordAiUsageLog(params: {
  userId: string | null;
  ipAddress: string;
  endpoint: string;
  runtimeMode: 'live-ai' | 'demo-protection' | 'guest-deterministic';
}): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO ai_usage_logs (user_id, ip_address, endpoint, runtime_mode, date_key, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    params.userId,
    params.ipAddress,
    params.endpoint,
    params.runtimeMode,
    getTodayDateKey(),
    Date.now()
  );
}

export type QuotaReservationResult =
  | {
      allowed: true;
      reservationId: number;
      quota: UserQuotaInfo;
    }
  | {
      allowed: false;
      reason: 'user_daily_limit' | 'global_daily_limit';
      message: string;
      quota: UserQuotaInfo;
    };

/**
 * 原子预占 AI 每日配额槽位（SQLite BEGIN IMMEDIATE 事务，彻底杜绝并发 TOCTOU 竞态超发）
 */
export function reserveAiQuotaSlot(params: {
  userId?: string;
  ipAddress: string;
  endpoint: string;
  user: AuthUser;
}): QuotaReservationResult {
  const db = getDb();
  const effectiveUserId = params.userId ?? params.user.id;
  const dateKey = getTodayDateKey();
  const globalLimit = getGlobalDailyAiLimit();
  const userLimit = params.user.dailyAiLimit;

  db.exec('BEGIN IMMEDIATE');
  try {
    const userUsedRow = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM ai_usage_logs
         WHERE user_id = ? AND date_key = ? AND runtime_mode = 'live-ai'`
      )
      .get(effectiveUserId, dateKey) as { cnt: number };

    const globalUsedRow = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM ai_usage_logs
         WHERE date_key = ? AND runtime_mode = 'live-ai'`
      )
      .get(dateKey) as { cnt: number };

    const usedToday = userUsedRow?.cnt ?? 0;
    const globalUsedToday = globalUsedRow?.cnt ?? 0;

    if (globalUsedToday >= globalLimit) {
      db.exec('ROLLBACK');
      return {
        allowed: false,
        reason: 'global_daily_limit',
        message: `平台今日共享 AI 总额度（${globalLimit} 次）已触达安全熔断上限，已自动切换为确定性规则保护模式（次日 00:00 自动重置）。`,
        quota: {
          usedToday,
          limit: userLimit,
          remaining: Math.max(0, userLimit - usedToday),
          globalUsedToday,
          globalLimit,
          dateKey,
        },
      };
    }

    if (usedToday >= userLimit) {
      db.exec('ROLLBACK');
      return {
        allowed: false,
        reason: 'user_daily_limit',
        message: `您今日的 AI 深度推理额度（${userLimit} 次/日）已用完，已自动切换为本地国标与药典确定性核验模式（次日 00:00 自动重置）。`,
        quota: {
          usedToday,
          limit: userLimit,
          remaining: 0,
          globalUsedToday,
          globalLimit,
          dateKey,
        },
      };
    }

    const insertRes = db
      .prepare(`
        INSERT INTO ai_usage_logs (user_id, ip_address, endpoint, runtime_mode, date_key, created_at)
        VALUES (?, ?, ?, 'live-ai', ?, ?)
      `)
      .run(effectiveUserId, params.ipAddress, params.endpoint, dateKey, Date.now());

    const reservationId = Number(insertRes.lastInsertRowid);
    db.exec('COMMIT');

    const nextUsedToday = usedToday + 1;
    const nextGlobalUsedToday = globalUsedToday + 1;

    return {
      allowed: true,
      reservationId,
      quota: {
        usedToday: nextUsedToday,
        limit: userLimit,
        remaining: Math.max(0, userLimit - nextUsedToday),
        globalUsedToday: nextGlobalUsedToday,
        globalLimit,
        dateKey,
      },
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // transaction already closed
    }
    throw err;
  }
}

/**
 * 释放未实际消耗云端大模型的预占槽位（默认降级记为 demo-protection 保留审计日志但不扣 live-ai 配额）
 */
export function releaseAiQuotaSlot(
  reservationId: number,
  fallbackMode: 'demo-protection' | 'delete' = 'demo-protection'
): void {
  if (!Number.isFinite(reservationId) || reservationId <= 0) return;
  const db = getDb();
  if (fallbackMode === 'delete') {
    db.prepare('DELETE FROM ai_usage_logs WHERE id = ?').run(reservationId);
    return;
  }
  db.prepare(
    `UPDATE ai_usage_logs SET runtime_mode = 'demo-protection' WHERE id = ?`
  ).run(reservationId);
}
