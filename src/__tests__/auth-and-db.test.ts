import { beforeEach, describe, expect, it } from 'vitest';
import {
  authenticateUserCredentials,
  createSessionForUser,
  deleteSessionByToken,
  getAuthenticatedUser,
  getUserQuotaInfo,
  loginOrGetDemoUser,
  recordAiUsageLog,
  registerUserAccount,
  releaseAiQuotaSlot,
  reserveAiQuotaSlot,
  SESSION_COOKIE_NAME,
} from '@/lib/server/auth';
import {
  getDbStats,
  hashPasswordScrypt,
  resetDatabaseForTests,
  verifyPasswordScrypt,
} from '@/lib/server/db';
import {
  deleteUserProfile,
  listUserProfiles,
  listUserScanHistory,
  saveUserScanHistory,
  upsertUserProfile,
} from '@/lib/server/profile-repo';
import { evaluateAiQuotaGate } from '@/lib/server/security-gateway';

describe('SQLite 用户系统、多端档案同步与配额持久化测试', () => {
  beforeEach(() => {
    resetDatabaseForTests(':memory:');
  });

  it('scrypt 密码哈希每次生成随机盐值且支持安全校验', () => {
    const h1 = hashPasswordScrypt('MyStrongPass123');
    const h2 = hashPasswordScrypt('MyStrongPass123');
    expect(h1).not.toBe(h2);
    expect(verifyPasswordScrypt('MyStrongPass123', h1)).toBe(true);
    expect(verifyPasswordScrypt('WrongPass', h1)).toBe(false);
  });

  it('数据库初始化自动创建演示账号并预置 3 位家庭成员与爷爷常备药箱', () => {
    const stats = getDbStats();
    expect(stats.usersCount).toBeGreaterThanOrEqual(1);

    const demo = loginOrGetDemoUser();
    expect(demo.ok).toBe(true);
    if (!demo.ok) return;

    expect(demo.user.username).toBe('demo');
    expect(demo.user.role).toBe('demo');

    const profiles = listUserProfiles(demo.user.id);
    expect(profiles).toHaveLength(3);
    const grandpa = profiles.find((p) => p.id === 'profile-grandpa');
    expect(grandpa).toBeDefined();
    expect(grandpa?.medications.length).toBeGreaterThanOrEqual(2);
  });

  it('支持注册新用户、防重复用户名、凭据登录与 Session Cookie 鉴权/登出', () => {
    const reg = registerUserAccount({
      username: 'alice_2026',
      password: 'Password!23',
      displayName: '林同学',
      email: 'alice@example.edu.cn',
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    // 重复用户名拒绝（不区分大小写）
    const dup = registerUserAccount({
      username: 'ALICE_2026',
      password: 'Password!23',
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.status).toBe(409);

    // 邮箱/用户名登录验证
    const loginByEmail = authenticateUserCredentials({
      account: 'alice@example.edu.cn',
      password: 'Password!23',
    });
    expect(loginByEmail.ok).toBe(true);

    const badPass = authenticateUserCredentials({
      account: 'alice_2026',
      password: 'wrong-password',
    });
    expect(badPass.ok).toBe(false);

    // Session 创建、读取与登出销毁
    const session = createSessionForUser(reg.user.id, 'VitestAgent/1.0');
    const authedReq = new Request('http://localhost:3000/api/auth/me', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${session.token}` },
    });
    const resolvedUser = getAuthenticatedUser(authedReq);
    expect(resolvedUser?.id).toBe(reg.user.id);

    deleteSessionByToken(session.token);
    expect(getAuthenticatedUser(authedReq)).toBeNull();
  });

  it('多用户独立使用相同默认语义档案 ID (profile-self/grandpa) 互不冲突且支持事务增删改', () => {
    const u1 = registerUserAccount({ username: 'family_one', password: 'Password123' });
    const u2 = registerUserAccount({ username: 'family_two', password: 'Password123' });
    expect(u1.ok && u2.ok).toBe(true);
    if (!u1.ok || !u2.ok) return;

    const u1Profiles = listUserProfiles(u1.user.id);
    const u2Profiles = listUserProfiles(u2.user.id);
    expect(u1Profiles).toHaveLength(3);
    expect(u2Profiles).toHaveLength(3);

    // 给用户 1 的爷爷新增一种常备药，不影响用户 2
    const u1Grandpa = u1Profiles.find((p) => p.id === 'profile-grandpa')!;
    upsertUserProfile(u1.user.id, {
      ...u1Grandpa,
      medications: [
        ...u1Grandpa.medications,
        {
          id: 'med-warfarin-custom',
          brandName: '华法林钠片',
          activeIngredients: ['华法林'],
          dosageNote: '2.5mg/日',
          scheduleHint: '避开大量高维K深绿蔬菜',
        },
      ],
    });

    const u1After = listUserProfiles(u1.user.id).find((p) => p.id === 'profile-grandpa')!;
    const u2After = listUserProfiles(u2.user.id).find((p) => p.id === 'profile-grandpa')!;
    expect(u1After.medications.some((m) => m.id === 'med-warfarin-custom')).toBe(true);
    expect(u2After.medications.some((m) => m.id === 'med-warfarin-custom')).toBe(false);

    // 删除成员直到剩最后一位时禁止继续删除
    const del1 = deleteUserProfile(u1.user.id, 'profile-baby');
    expect(del1.deleted).toBe(true);
    const del2 = deleteUserProfile(u1.user.id, 'profile-grandpa');
    expect(del2.deleted).toBe(true);
    const delLast = deleteUserProfile(u1.user.id, 'profile-self');
    expect(delLast.deleted).toBe(false);
    expect(delLast.profiles).toHaveLength(1);
  });

  it('云端检测历史仅保存摘要元数据（不含原图）且按时间倒序返回', () => {
    const u = registerUserAccount({ username: 'hist_tester', password: 'Password123' });
    expect(u.ok).toBe(true);
    if (!u.ok) return;

    saveUserScanHistory(u.user.id, {
      id: 'scan-1',
      mode: 'food',
      itemTitle: '鲜榨红西柚气泡饮',
      profileName: '陈爷爷',
      overallRisk: 'HIGH',
      sampleId: 'sample-grapefruit-soda',
      summary: '检出西柚汁×氨氯地平食药跨界冲突',
      createdAt: 1000,
    });
    saveUserScanHistory(u.user.id, {
      id: 'scan-2',
      mode: 'drug',
      itemTitle: '999感冒灵 + 泰诺',
      profileName: '我',
      overallRisk: 'FATAL',
      summary: '对乙酰氨基酚成分叠加超标',
      createdAt: 2000,
    });

    const list = listUserScanHistory(u.user.id);
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe('scan-2');
    expect(list[0].thumbnailDataUrl).toBeUndefined();
    expect(list[0].source).toBe('cloud');
  });

  it('持久化统计单用户每日 AI 配额并在触顶时优雅触发熔断', () => {
    const u = registerUserAccount({ username: 'quota_user', password: 'Password123' });
    expect(u.ok).toBe(true);
    if (!u.ok) return;

    const testUser = { ...u.user, dailyAiLimit: 2 };

    // demo-protection 调用不扣减真实 AI 额度
    recordAiUsageLog({
      userId: testUser.id,
      ipAddress: '10.0.0.1',
      endpoint: '/api/analyze',
      runtimeMode: 'demo-protection',
    });
    expect(getUserQuotaInfo(testUser).usedToday).toBe(0);

    // 记 2 次真实 AI 调用
    recordAiUsageLog({
      userId: testUser.id,
      ipAddress: '10.0.0.1',
      endpoint: '/api/analyze',
      runtimeMode: 'live-ai',
    });
    recordAiUsageLog({
      userId: testUser.id,
      ipAddress: '10.0.0.1',
      endpoint: '/api/chat',
      runtimeMode: 'live-ai',
    });

    const gateBlocked = evaluateAiQuotaGate(testUser);
    expect(gateBlocked.allowLiveAi).toBe(false);
    expect(gateBlocked.reason).toBe('user_daily_limit');
    expect(gateBlocked.quota.remaining).toBe(0);
  });

  it('P1-8/P1-9 回归：畸形 Cookie 不抛 500、medications 跨成员/重复 ID 不冲突、原子配额预占防并发绕过', () => {
    // 1. 畸形百分号编码 Cookie 返回 null 而不抛 URIError 500
    const badCookieReq = new Request('http://localhost:3000/api/auth/me', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=%E0%A4%A` },
    });
    expect(getAuthenticatedUser(badCookieReq)).toBeNull();

    // 2. 重复注册返回 status 409
    const r1 = registerUserAccount({ username: 'dup_user', password: 'Password123' });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = registerUserAccount({ username: 'dup_user', password: 'Password123' });
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.status).toBe(409);
    }

    // 3. 同一用户不同成员复用相同 med.id 且单请求内含重复 med.id 均不报主键冲突
    const profiles = listUserProfiles(r1.user.id);
    expect(profiles.length).toBeGreaterThanOrEqual(2);
    const sharedMed = {
      id: 'med-shared-1',
      brandName: '布洛芬缓释胶囊',
      activeIngredients: ['布洛芬'],
      dosageNote: '300mg',
      scheduleHint: '餐后',
    };
    const p0Updated = upsertUserProfile(r1.user.id, {
      ...profiles[0],
      medications: [sharedMed, sharedMed],
    });
    expect(p0Updated.find((p) => p.id === profiles[0].id)?.medications).toHaveLength(1);
    const p1Updated = upsertUserProfile(r1.user.id, {
      ...profiles[1],
      medications: [...profiles[1].medications, sharedMed],
    });
    expect(
      p1Updated.find((p) => p.id === profiles[1].id)?.medications.some((m) => m.id === 'med-shared-1')
    ).toBe(true);

    // 4. 删除不存在的档案返回 deleted=false, reason='not_found'
    const delMissing = deleteUserProfile(r1.user.id, 'profile-non-existent');
    expect(delMissing.deleted).toBe(false);
    expect(delMissing.reason).toBe('not_found');

    // 5. 原子预占防 TOCTOU 并发超配 + release 归还槽位
    const limitedUser = { ...r1.user, dailyAiLimit: 1 };
    const slot1 = reserveAiQuotaSlot({
      userId: limitedUser.id,
      ipAddress: '127.0.0.1',
      endpoint: '/api/analyze',
      user: limitedUser,
    });
    expect(slot1.allowed).toBe(true);
    if (!slot1.allowed) return;
    expect(slot1.reservationId).toBeGreaterThan(0);

    const slot2 = reserveAiQuotaSlot({
      userId: limitedUser.id,
      ipAddress: '127.0.0.1',
      endpoint: '/api/analyze',
      user: limitedUser,
    });
    expect(slot2.allowed).toBe(false);
    if (!slot2.allowed) {
      expect(slot2.reason).toBe('user_daily_limit');
    }

    releaseAiQuotaSlot(slot1.reservationId, 'demo-protection');
    expect(getUserQuotaInfo(limitedUser).usedToday).toBe(0);
    const slot3 = reserveAiQuotaSlot({
      userId: limitedUser.id,
      ipAddress: '127.0.0.1',
      endpoint: '/api/analyze',
      user: limitedUser,
    });
    expect(slot3.allowed).toBe(true);
  });
});
