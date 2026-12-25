import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as analyzePost } from '@/app/api/analyze/route';
import { POST as chatPost } from '@/app/api/chat/route';
import { POST as profilesPost } from '@/app/api/profiles/route';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import { runDeterministicAnalysis } from '@/lib/deterministic-engine';
import {
  mealAnalysisToNutritionFacts,
  scaleMealAnalysis,
} from '@/lib/meal-engine';
import {
  encodeAssetPath,
  normalizeAssetBaseUrl,
  resolveShowcaseAssetUrl,
  resolveStaticAssetCandidates,
} from '@/lib/media';
import {
  createSessionForUser,
  registerUserAccount,
  SESSION_COOKIE_NAME,
} from '@/lib/server/auth';
import { resetDatabaseForTests } from '@/lib/server/db';
import { listUserScanHistory } from '@/lib/server/profile-repo';
import { resetRateLimitersForTests } from '@/lib/server/security-gateway';
import {
  getActiveDialogStackDepth,
  getTopmostActiveDialog,
  isTopmostActiveDialog,
  pushActiveDialog,
  removeActiveDialog,
} from '@/lib/use-dialog-focus';
import {
  buildSanitizedChatRequestPayload,
  buildStableUploadRecordId,
  estimateDataUrlBytes,
  MAX_MED_BRAND_LENGTH,
  MAX_PROFILE_MEDICATIONS,
  MAX_PROFILE_NAME_LENGTH,
  sanitizeDownloadFilename,
  sanitizeProfileForSync,
} from '@/lib/workbench-helpers';
import {
  subscribeAuthBoundaryChange,
  useMediLensStore,
  type CachedChatMessage,
} from '@/store/useMediLensStore';
import type { AnalysisResult, FamilyProfile } from '@/types/medilens';

const [YOUTH_PROFILE, ELDERLY_PROFILE] = DEFAULT_FAMILY_PROFILES;

async function readSseEvents(response: Response): Promise<
  Array<{ event: string; data: Record<string, unknown> }>
> {
  const raw = await response.text();
  const blocks = raw.split('\n\n').filter((b) => b.trim().length > 0);
  return blocks.map((block) => {
    let event = 'message';
    let dataStr = '{}';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      if (line.startsWith('data:')) dataStr = line.slice(5).trim();
    }
    return { event, data: JSON.parse(dataStr) as Record<string, unknown> };
  });
}

function resetStoreForTest() {
  useMediLensStore.setState({
    initialized: true,
    authChecked: true,
    authEpoch: 0,
    user: null,
    quota: null,
    demoLoginEnabled: true,
    aiConfigured: false,
    authModalOpen: false,
    authModalReason: '',
    syncNotice: null,
    profiles: DEFAULT_FAMILY_PROFILES,
    activeProfileId: DEFAULT_FAMILY_PROFILES[1].id,
    activeMode: 'food',
    history: [],
    mealLogs: [],
    reportCache: {},
    chatCache: {},
  });
}

describe('P1-6: 退出/切号隐私竞态、authEpoch 写守卫与慢网 refreshAuth 防踢出', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetStoreForTest();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('慢网 refreshAuth() 返回未登录时，绝不踢出在此期间已通过 applyAuthSuccess 登录的用户', async () => {
    let resolveMeFetch!: (res: Response) => void;
    const pendingMe = new Promise<Response>((resolve) => {
      resolveMeFetch = resolve;
    });

    globalThis.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return pendingMe;
      }
      return Promise.resolve(
        new Response(JSON.stringify({ mealLogs: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    }) as typeof fetch;

    // 1. 首屏弱网发出 /api/auth/me（尚未返回）
    const refreshPromise = useMediLensStore.getState().refreshAuth();

    // 2. 用户点击“1 秒一键登录”，authEpoch 递增
    useMediLensStore.getState().applyAuthSuccess({
      user: {
        id: 'user-demo-judge',
        username: 'demo',
        email: null,
        displayName: '评委演示号',
        role: 'demo',
        dailyAiLimit: 50,
        createdAt: Date.now(),
      },
      quota: {
        usedToday: 0,
        limit: 50,
        remaining: 50,
        dateKey: '2026-12-25',
        globalUsedToday: 0,
        globalLimit: 1000,
      },
      profiles: DEFAULT_FAMILY_PROFILES,
      history: [],
    });

    expect(useMediLensStore.getState().user?.id).toBe('user-demo-judge');
    const epochAfterLogin = useMediLensStore.getState().authEpoch;
    expect(epochAfterLogin).toBeGreaterThan(0);

    // 3. 较早发出的慢网 /api/auth/me 姗姗来迟返回 authenticated: false
    resolveMeFetch(
      new Response(
        JSON.stringify({
          authenticated: false,
          user: null,
          quota: null,
          profiles: null,
          history: null,
          demoLoginEnabled: true,
          aiConfigured: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await refreshPromise;

    // 4. 刚登录用户必须稳稳在线，绝不被踢回访客
    expect(useMediLensStore.getState().user?.id).toBe('user-demo-judge');
    expect(useMediLensStore.getState().authEpoch).toBe(epochAfterLogin);
  });

  it('退出登录或切换账号时同步触发认证边界通知，并拦截旧账号在途流向新账号/访客写入缓存与历史', async () => {
    const boundaryEvents: Array<{
      prevOwnerId: string;
      nextOwnerId: string;
      nextEpoch: number;
    }> = [];
    const unsub = subscribeAuthBoundaryChange((info) => {
      boundaryEvents.push(info);
    });

    globalThis.fetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true, mealLogs: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    ) as typeof fetch;

    try {
      // 用户 A 登录
      useMediLensStore.getState().applyAuthSuccess({
        user: {
          id: 'user-a',
          username: 'alice',
          email: null,
          displayName: 'Alice',
          role: 'user',
          dailyAiLimit: 30,
          createdAt: Date.now(),
        },
        quota: {
          usedToday: 1,
          limit: 30,
          remaining: 29,
          dateKey: '2026-12-25',
          globalUsedToday: 1,
          globalLimit: 1000,
        },
        profiles: DEFAULT_FAMILY_PROFILES,
        history: [],
      });

      const userAGuard = {
        expectedOwnerId: 'user-a',
        expectedAuthEpoch: useMediLensStore.getState().authEpoch,
      };

      // 切换到用户 B（或退出登录）
      await useMediLensStore.getState().logout();

      expect(boundaryEvents.length).toBeGreaterThanOrEqual(2);
      expect(boundaryEvents[boundaryEvents.length - 1]).toMatchObject({
        prevOwnerId: 'user-a',
        nextOwnerId: 'guest',
      });

      const fakeResult = runDeterministicAnalysis({
        mode: 'food',
        itemTitle: '用户A私密实拍',
        itemSubtitle: '私密检测',
        extractedItems: ['水'],
        profile: YOUTH_PROFILE,
      });

      // 用户 A 迟到的流回调试图写入 reportCache / chatCache / history / quota -> 全部被拦截
      useMediLensStore.getState().setCachedReport(
        'user-a::secret-key',
        { result: fakeResult, steps: [], cachedAt: Date.now() },
        userAGuard
      );
      useMediLensStore.getState().setCachedChat(
        'user-a::chat-key',
        [{ id: 'm1', role: 'assistant', text: '用户A的私密追问' }],
        userAGuard
      );
      await useMediLensStore.getState().recordHistory(
        {
          id: 'secret-hist-a',
          createdAt: Date.now(),
          mode: 'food',
          itemTitle: '用户A私密实拍',
          profileName: '青年',
          overallRisk: 'SAFE',
        },
        { skipCloudSync: true, ...userAGuard }
      );
      useMediLensStore.getState().setQuota(
        {
          usedToday: 9,
          limit: 30,
          remaining: 21,
          dateKey: '2026-12-25',
          globalUsedToday: 9,
          globalLimit: 1000,
        },
        userAGuard
      );

      expect(useMediLensStore.getState().reportCache['user-a::secret-key']).toBeUndefined();
      expect(useMediLensStore.getState().chatCache['user-a::chat-key']).toBeUndefined();
      expect(useMediLensStore.getState().history).toHaveLength(0);
      expect(useMediLensStore.getState().quota).toBeNull();
    } finally {
      unsub();
    }
  });
});

describe('P1-7: 统一规范 recordId 消除「我的上传」双写与切人群云端孤儿记录', () => {
  beforeEach(() => {
    resetDatabaseForTests(':memory:');
    resetRateLimitersForTests();
  });

  it('buildStableUploadRecordId 生成稳定短 ASCII ID，/api/analyze 复算 extracted 与同 ID 切人群均不产生重复记录', async () => {
    const id1 = buildStableUploadRecordId({
      kind: 'custom',
      mode: 'food',
      rawText: '配料：饮用水、有机燕麦、微量海盐',
    });
    const id2 = buildStableUploadRecordId({
      kind: 'custom',
      mode: 'food',
      rawText: '配料：饮用水、有机燕麦、微量海盐',
    });
    const imgId = buildStableUploadRecordId({
      kind: 'image',
      mode: 'drug',
      imageDataUrl: `data:image/jpeg;base64,${'A'.repeat(4000)}`,
    });

    expect(id1).toBe(id2);
    expect(id1.length).toBeLessThanOrEqual(64);
    expect(imgId.length).toBeLessThanOrEqual(64);
    expect(/^[\x20-\x7e]+$/.test(id1)).toBe(true);
    expect(/^[\x20-\x7e]+$/.test(imgId)).toBe(true);

    const reg = registerUserAccount({
      username: 'batch_b_hist_dedup',
      password: 'Password123',
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const session = createSessionForUser(reg.user.id, 'Vitest');
    const cookieHeader = `${SESSION_COOKIE_NAME}=${session.token}`;

    // 1. 首次自定义检测带 recordId -> 云端落库 1 条且 SSE final 回传同 recordId
    const res1 = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: cookieHeader },
        body: JSON.stringify({
          inputType: 'text',
          mode: 'food',
          recordId: id1,
          rawText: '配料：饮用水、有机燕麦、微量海盐',
          profile: YOUTH_PROFILE,
        }),
      })
    );
    expect(res1.status).toBe(200);
    const evts1 = await readSseEvents(res1);
    const final1 = evts1.find((e) => e.event === 'final');
    expect(final1?.data.recordId).toBe(id1);
    expect(listUserScanHistory(reg.user.id)).toHaveLength(1);
    expect(listUserScanHistory(reg.user.id)[0].id).toBe(id1);

    // 2. 切换老人视角重新分析同一文本（带相同 recordId）-> 原地更新，云端仍是 1 条
    const res2 = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: cookieHeader },
        body: JSON.stringify({
          inputType: 'text',
          mode: 'food',
          recordId: id1,
          rawText: '配料：饮用水、有机燕麦、微量海盐',
          profile: ELDERLY_PROFILE,
        }),
      })
    );
    expect(res2.status).toBe(200);
    await readSseEvents(res2);
    expect(listUserScanHistory(reg.user.id)).toHaveLength(1);

    // 3. 切人群复算已提取图片（inputType: 'extracted'）-> 不新增任何云端孤儿记录
    const res3 = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: cookieHeader },
        body: JSON.stringify({
          inputType: 'extracted',
          mode: 'food',
          recordId: imgId,
          extractedData: {
            itemTitle: '实拍燕麦奶',
            extractedItems: ['饮用水', '有机燕麦'],
          },
          profile: ELDERLY_PROFILE,
        }),
      })
    );
    expect(res3.status).toBe(200);
    await readSseEvents(res3);
    expect(listUserScanHistory(reg.user.id)).toHaveLength(1);
  });
});

describe('P1-9: 多轮追问第 8+ 轮切片、20 种在服药与长餐食摘要不报 400', () => {
  beforeEach(() => {
    resetDatabaseForTests(':memory:');
    resetRateLimitersForTests();
  });

  it('18 条历史对话、20 种在服药、超长餐食摘要与超长问题经切片后可通过 POST /api/chat 校验返回 200', async () => {
    const reg = registerUserAccount({
      username: 'batch_b_chat_slice',
      password: 'Password123',
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const session = createSessionForUser(reg.user.id, 'Vitest');
    const cookieHeader = `${SESSION_COOKIE_NAME}=${session.token}`;

    const heavyProfile: FamilyProfile = {
      ...ELDERLY_PROFILE,
      medications: Array.from({ length: 20 }, (_, i) => ({
        id: `med-${i + 1}`,
        brandName: `常备药名称很长测试第${i + 1}号`,
        activeIngredients: ['氨氯地平', '阿司匹林'],
        dosageNote: '每日1次',
        scheduleHint: '餐后服用',
      })),
    };

    const braisedSample = PRESET_SAMPLES.find(
      (s) => s.id === 'sample-meal-braised-pork'
    )!;
    const baseResult: AnalysisResult = runDeterministicAnalysis({
      mode: 'meal',
      itemTitle: `${braisedSample.title}${'超长标题'.repeat(40)}`,
      itemSubtitle: braisedSample.subtitle,
      extractedItems: braisedSample.extractedItems,
      nutrition: braisedSample.nutrition,
      mealAnalysis: {
        ...braisedSample.mealAnalysis!,
        items: Array.from({ length: 18 }, (_, i) => ({
          ...braisedSample.mealAnalysis!.items[0],
          id: `dish-${i}`,
          name: `测试菜品名称非常长第${i + 1}道菜红烧风味`,
        })),
      },
      profile: heavyProfile,
    });

    const longHistory: CachedChatMessage[] = Array.from({ length: 18 }, (_, i) => ({
      id: `m-${i}`,
      role: i % 2 === 0 ? 'user' : 'assistant',
      text: `第 ${i + 1} 轮历史内容：${'安全核验说明'.repeat(350)}`,
    }));

    const payload = buildSanitizedChatRequestPayload({
      question: `请问隔两小时能吃吗？${'详细追问'.repeat(250)}`,
      history: longHistory,
      displayResult: baseResult,
      activeProfile: heavyProfile,
    });

    expect(payload.history).toHaveLength(12);
    expect(payload.history.every((h) => h.text.length <= 1500)).toBe(true);
    expect(payload.question.length).toBeLessThanOrEqual(800);
    expect(payload.reportContext.medications).toHaveLength(20);
    expect((payload.reportContext.mealSummary ?? '').length).toBeLessThanOrEqual(600);

    const res = await chatPost(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: cookieHeader },
        body: JSON.stringify(payload),
      })
    );
    expect(res.status).toBe(200);
    const events = await readSseEvents(res);
    expect(events.some((e) => e.event === 'final')).toBe(true);
  });
});

describe('P1-13: 嵌套弹窗焦点栈管理', () => {
  it('支持多层压栈、仅栈顶响应、乱序移除与栈顶恢复', () => {
    const idA = Symbol('dialog-a');
    const idB = Symbol('dialog-b');
    const idC = Symbol('dialog-c');
    const dummyRef = { current: null };

    pushActiveDialog({ id: idA, containerRef: dummyRef });
    expect(getActiveDialogStackDepth()).toBe(1);
    expect(isTopmostActiveDialog(idA)).toBe(true);

    pushActiveDialog({ id: idB, containerRef: dummyRef });
    expect(getActiveDialogStackDepth()).toBe(2);
    expect(isTopmostActiveDialog(idA)).toBe(false);
    expect(isTopmostActiveDialog(idB)).toBe(true);
    expect(getTopmostActiveDialog()?.id).toBe(idB);

    pushActiveDialog({ id: idC, containerRef: dummyRef });
    expect(isTopmostActiveDialog(idC)).toBe(true);

    // 乱序移除中层 B，栈顶仍为 C
    removeActiveDialog(idB);
    expect(getActiveDialogStackDepth()).toBe(2);
    expect(isTopmostActiveDialog(idC)).toBe(true);

    // 移除栈顶 C，栈顶自动恢复为 A
    removeActiveDialog(idC);
    expect(getActiveDialogStackDepth()).toBe(1);
    expect(isTopmostActiveDialog(idA)).toBe(true);

    removeActiveDialog(idA);
    expect(getActiveDialogStackDepth()).toBe(0);
    expect(getTopmostActiveDialog()).toBeNull();
  });
});

describe('P1-14: media.ts 路径穿越/弱 URL 强校验 + 减弱动态 SSR 水合一致', () => {
  it('normalizeAssetBaseUrl 拦截反斜杠协议相对、query/hash、凭证与路径穿越', () => {
    expect(normalizeAssetBaseUrl('/\\evil.com')).toBe('');
    expect(normalizeAssetBaseUrl('https://cdn.example.com/assets?token=1')).toBe('');
    expect(normalizeAssetBaseUrl('https://cdn.example.com/assets#frag')).toBe('');
    expect(normalizeAssetBaseUrl('https://user:pass@cdn.example.com/assets')).toBe('');
    expect(normalizeAssetBaseUrl('https://cdn.example.com/a/../b')).toBe('');
    expect(normalizeAssetBaseUrl('/static/../secret')).toBe('');
    expect(normalizeAssetBaseUrl('/static?x=1')).toBe('');
    expect(normalizeAssetBaseUrl('https://cdn.example.com/assets/')).toBe(
      'https://cdn.example.com/assets'
    );
    expect(normalizeAssetBaseUrl('/static-cdn/v1/')).toBe('/static-cdn/v1');
  });

  it('encodeAssetPath 与解析器严格拒绝 . / .. / 反斜杠 / 编码穿越', () => {
    expect(encodeAssetPath('../etc/passwd')).toBe('');
    expect(encodeAssetPath('samples/../../secret.webp')).toBe('');
    expect(encodeAssetPath('%2e%2e/secret.webp')).toBe('');
    expect(encodeAssetPath('nested\\evil.webp')).toBe('');
    expect(encodeAssetPath('.')).toBe('');
    expect(encodeAssetPath('..')).toBe('');

    const badShowcase = resolveShowcaseAssetUrl(
      '../etc/passwd',
      'https://cdn.example.com'
    );
    expect(badShowcase.candidateUrls).toEqual([]);
    expect(badShowcase.primaryUrl).toBeNull();
    expect(resolveStaticAssetCandidates('../secret.bin', 'https://cdn.example.com')).toEqual(
      []
    );
  });

  it('ScrollDepthSection / ArchitectureBento / DrugCollisionStage 全部切换为挂载后生效的 useHydratedReducedMotion 且指标初始渲染真实值', () => {
    const landingDir = path.join(process.cwd(), 'src', 'components', 'landing');
    const scrollSrc = fs.readFileSync(
      path.join(landingDir, 'ScrollDepthSection.tsx'),
      'utf8'
    );
    const bentoSrc = fs.readFileSync(
      path.join(landingDir, 'ArchitectureBento.tsx'),
      'utf8'
    );
    const drugSrc = fs.readFileSync(
      path.join(landingDir, 'DrugCollisionStage.tsx'),
      'utf8'
    );

    expect(scrollSrc).toContain('useHydratedReducedMotion');
    expect(scrollSrc).not.toContain('useReducedMotion');

    expect(bentoSrc).toContain('useHydratedReducedMotion');
    expect(bentoSrc).not.toContain('useReducedMotion');
    expect(bentoSrc).toContain('useState(target)');

    expect(drugSrc).toContain('useHydratedReducedMotion');
    expect(drugSrc).not.toContain('useReducedMotion');
  });
});

describe('P2-2 & P2-3: 长图文件名清洗/导出配置 与 红烧肉 0.5× 份量校准裁决一致', () => {
  it('sanitizeDownloadFilename 剥离非法路径字符并规范长度，SharePosterModal 禁用 cacheBust 改用 skipFonts + RichText', () => {
    expect(
      sanitizeDownloadFilename('食药明鉴/安全:提示*<青年>?|红烧肉"0.5x')
    ).not.toMatch(/[<>:"/\\|?*]/);
    expect(sanitizeDownloadFilename('///...///', 'fallback')).toBe('fallback');
    expect(estimateDataUrlBytes('data:image/jpeg;base64,AAAA')).toBe(3);

    const posterSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        'src',
        'components',
        'workbench',
        'SharePosterModal.tsx'
      ),
      'utf8'
    );
    expect(posterSrc).toContain('skipFonts: true');
    expect(posterSrc).not.toContain('cacheBust: true');
    expect(posterSrc).toContain('<RichText');
  });

  it('红烧肉盖饭在 0.5× 青年（控糖减脂）视角下 4 项 NRV 全绿且 0 冲突，不再误判红灯 HIGH；1× 与老人糖尿病视角保持准确警示', () => {
    const braised = PRESET_SAMPLES.find(
      (s) => s.id === 'sample-meal-braised-pork'
    )!;
    const halfMeal = scaleMealAnalysis(braised.mealAnalysis!, 0.5);
    const halfNutrition = mealAnalysisToNutritionFacts(halfMeal);

    const youthHalf = runDeterministicAnalysis({
      mode: 'meal',
      itemTitle: braised.title,
      itemSubtitle: braised.subtitle,
      extractedItems: braised.extractedItems,
      nutrition: halfNutrition,
      mealAnalysis: halfMeal,
      profile: YOUTH_PROFILE,
    });

    expect(youthHalf.conflicts).toHaveLength(0);
    expect(youthHalf.nrvMetrics?.every((m) => m.status === 'SAFE')).toBe(true);
    expect(youthHalf.overallRisk).not.toBe('HIGH');
    expect(youthHalf.overallRisk).not.toBe('FATAL');
    expect(youthHalf.riskScore).toBeGreaterThanOrEqual(60);
    const whiteSugarHalf = youthHalf.ingredients.find(
      (i) => i.normalizedName === '白砂糖'
    );
    expect(whiteSugarHalf?.riskLevel).toBe('CAUTION');

    // 1× 青年视角（糖 48% + 高油高钠）维持 HIGH
    const youthFull = runDeterministicAnalysis({
      mode: 'meal',
      itemTitle: braised.title,
      itemSubtitle: braised.subtitle,
      extractedItems: braised.extractedItems,
      nutrition: braised.nutrition,
      mealAnalysis: braised.mealAnalysis,
      profile: YOUTH_PROFILE,
    });
    expect(youthFull.overallRisk).toBe('HIGH');

    // 0.5× 老人（2型糖尿病 + 氨氯地平）仍正确保持糖尿病与食药冲突警示
    const elderlyHalf = runDeterministicAnalysis({
      mode: 'meal',
      itemTitle: braised.title,
      itemSubtitle: braised.subtitle,
      extractedItems: braised.extractedItems,
      nutrition: halfNutrition,
      mealAnalysis: halfMeal,
      profile: ELDERLY_PROFILE,
    });
    expect(elderlyHalf.overallRisk).toBe('HIGH');
  });
});

describe('P2-9: FamilyDrawer 档案裁剪符合 /api/profiles 上限且并发编辑不互相覆盖', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetDatabaseForTests(':memory:');
    resetRateLimitersForTests();
    resetStoreForTest();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('sanitizeProfileForSync 裁剪超长名称与超限药箱后可通过 POST /api/profiles 返回 200', async () => {
    const reg = registerUserAccount({
      username: 'batch_b_profile_cap',
      password: 'Password123',
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const session = createSessionForUser(reg.user.id, 'Vitest');
    const cookieHeader = `${SESSION_COOKIE_NAME}=${session.token}`;

    const dirtyProfile: FamilyProfile = {
      ...YOUTH_PROFILE,
      id: 'profile-custom-overlong',
      name: '超长自定义人群称呼超过二十四个字符会导致云同步四百错误',
      conditions: Array.from({ length: 16 }, (_, i) => `慢病标签_${i}_${'长'.repeat(40)}`),
      allergens: Array.from({ length: 16 }, (_, i) => `过敏原_${i}_${'长'.repeat(40)}`),
      medications: Array.from({ length: 24 }, (_, i) => ({
        id: `med-${i}`,
        brandName: `超长药品名称_${i}_${'很长'.repeat(30)}`,
        activeIngredients: Array.from({ length: 15 }, (_, j) => `成分_${j}_${'长'.repeat(30)}`),
        dosageNote: '说明'.repeat(50),
        scheduleHint: '提醒'.repeat(50),
      })),
    };

    const clean = sanitizeProfileForSync(dirtyProfile);
    expect(clean.name.length).toBeLessThanOrEqual(MAX_PROFILE_NAME_LENGTH);
    expect(clean.medications.length).toBeLessThanOrEqual(MAX_PROFILE_MEDICATIONS);
    expect(
      clean.medications.every((m) => m.brandName.length <= MAX_MED_BRAND_LENGTH)
    ).toBe(true);

    const res = await profilesPost(
      new Request('http://localhost:3000/api/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: cookieHeader },
        body: JSON.stringify(clean),
      })
    );
    expect(res.status).toBe(200);
  });

  it('连续快速触发两次 upsertProfile 时，串行与序号守卫确保旧响应绝不覆盖最新编辑', async () => {
    useMediLensStore.setState({
      user: {
        id: 'user-seq-test',
        username: 'seq',
        email: null,
        displayName: 'SeqUser',
        role: 'user',
        dailyAiLimit: 30,
        createdAt: Date.now(),
      },
      profiles: DEFAULT_FAMILY_PROFILES,
    });

    const sentConditionLists: string[][] = [];
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as FamilyProfile;
      sentConditionLists.push([...parsed.conditions]);
      // 模拟第一次请求更慢返回旧列表
      const delayMs = sentConditionLists.length === 1 ? 30 : 5;
      await new Promise((r) => setTimeout(r, delayMs));
      const updated = DEFAULT_FAMILY_PROFILES.map((p) =>
        p.id === parsed.id ? parsed : p
      );
      return new Response(JSON.stringify({ profiles: updated }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const p1: FamilyProfile = {
      ...YOUTH_PROFILE,
      conditions: ['控糖减脂', '痛风'],
    };
    const p2: FamilyProfile = {
      ...YOUTH_PROFILE,
      conditions: ['控糖减脂', '痛风', '高血脂'],
    };

    const op1 = useMediLensStore.getState().upsertProfile(p1);
    const op2 = useMediLensStore.getState().upsertProfile(p2);
    await Promise.all([op1, op2]);

    const finalSelf = useMediLensStore
      .getState()
      .profiles.find((p) => p.id === YOUTH_PROFILE.id);
    expect(finalSelf?.conditions).toEqual(['控糖减脂', '痛风', '高血脂']);
    expect(sentConditionLists).toEqual([
      ['控糖减脂', '痛风'],
      ['控糖减脂', '痛风', '高血脂'],
    ]);
  });
});

describe('P1-8 & P2-7 & P2-8: 关键防回归结构核验', () => {
  it('CameraScannerModal 捕获 play() 异常释放流且校验 readyState/videoWidth', () => {
    const src = fs.readFileSync(
      path.join(
        process.cwd(),
        'src',
        'components',
        'workbench',
        'CameraScannerModal.tsx'
      ),
      'utf8'
    );
    expect(src).toMatch(/catch\s*\{\s*stopActiveStream\(\)/);
    expect(src).toContain('video.readyState < 2');
    expect(src).toContain('video.videoWidth <= 0');
  });

  it('PrivacyRedactionModal 等待 imageLoaded 才启用确认且未涂抹时直传原图不重编码', () => {
    const src = fs.readFileSync(
      path.join(
        process.cwd(),
        'src',
        'components',
        'workbench',
        'PrivacyRedactionModal.tsx'
      ),
      'utf8'
    );
    expect(src).toContain('if (!hasStroke)');
    expect(src).toContain('onConfirm(imageUrl, false)');
    expect(src).toContain('disabled={!imageLoaded || loadError || confirming}');
  });
});
