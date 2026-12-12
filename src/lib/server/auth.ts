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

export const SESSION_COOKIE_NAME = 'medikagami_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 天有效会话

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
      const value = pair.slice(idx + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

export function shouldUseSecureCookie(request: Request): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim() === 'https';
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
  const existingUsername = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get(username) as { id: string } | undefined;
  if (existingUsername) {
    return { ok: false, error: '该用户名已被注册，请换一个或直接登录', status: 409 };
  }

  if (email) {
    const existingEmail = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email) as { id: string } | undefined;
    if (existingEmail) {
      return { ok: false, error: '该邮箱已被注册，请直接登录', status: 409 };
    }
  }

  const now = Date.now();
  const userId = `user-${crypto.randomUUID()}`;
  const dailyLimit = getDefaultUserDailyAiLimit();
  const passwordHash = hashPasswordScrypt(password);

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

  return { ok: true, user: mapUserRow(created) };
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

  if (!row || !verifyPasswordScrypt(password, row.password_hash)) {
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
