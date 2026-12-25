import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as demoPost } from '@/app/api/auth/demo/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { GET as healthGet } from '@/app/api/health/route';
import { POST as historyPost } from '@/app/api/history/route';
import { GET as mcpGet } from '@/app/api/mcp/route';
import { POST as mealLogsPost } from '@/app/api/meal-logs/route';
import { DEFAULT_FAMILY_PROFILES, GB2760_ADDITIVES_DB } from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import { isKnownStandardCode, runFullBenchmarkSuite } from '@/lib/benchmark-runner';
import { runDeterministicAnalysis } from '@/lib/deterministic-engine';
import {
  computeMacroRatios,
  getProfileDailyCalorieLimit,
  kjToKcal,
  parseCustomMealText,
} from '@/lib/meal-engine';
import { getHybridRagEngine } from '@/lib/rag-engine';
import { enforceCriticalSafetyTextLock } from '@/lib/server/agent-orchestrator';
import {
  createSessionForUser,
  getAuthenticatedUser,
  registerUserAccount,
  SESSION_COOKIE_NAME,
  shouldUseSecureCookie,
} from '@/lib/server/auth';
import { resetDatabaseForTests } from '@/lib/server/db';
import { listUserProfiles, saveUserMealLog } from '@/lib/server/profile-repo';
import {
  resetRateLimitersForTests,
  verifyMutationRequestOrigin,
} from '@/lib/server/security-gateway';
import { VisionExtractionSchema } from '@/lib/server/vision-extractor';
import { buildMedicationIcs, foldIcsLine } from '@/lib/utils';

const [YOUTH_PROFILE, , CHILD_PROFILE] = DEFAULT_FAMILY_PROFILES;

function extractCookieToken(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return match ? match[1] : '';
}

describe('Batch C: 服务端安全、认证隔离、CSRF、MCP 流与 SQLite 边界 (P2-4/5/6, P3-5)', () => {
  const prevTrustProxy = process.env.TRUST_PROXY;
  const prevCookieSecure = process.env.COOKIE_SECURE;

  beforeEach(() => {
    resetDatabaseForTests(':memory:');
    resetRateLimitersForTests();
    delete process.env.TRUST_PROXY;
    delete process.env.COOKIE_SECURE;
  });

  afterEach(() => {
    if (prevTrustProxy === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = prevTrustProxy;
    if (prevCookieSecure === undefined) delete process.env.COOKIE_SECURE;
    else process.env.COOKIE_SECURE = prevCookieSecure;
    vi.restoreAllMocks();
  });

  it('P2-4: shouldUseSecureCookie 未开 TRUST_PROXY 时绝不盲信 x-forwarded-proto', () => {
    const spoofed = new Request('http://localhost:3000/api/auth/login', {
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(shouldUseSecureCookie(spoofed)).toBe(false);

    process.env.TRUST_PROXY = 'true';
    expect(shouldUseSecureCookie(spoofed)).toBe(true);
  });

  it('P2-4: verifyMutationRequestOrigin 拦截跨站 Sec-Fetch-Site、非法 Origin 与非 JSON Content-Type', () => {
    const crossSite = new Request('http://localhost:3000/api/profiles', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'cross-site',
        'content-type': 'application/json',
      },
    });
    const r1 = verifyMutationRequestOrigin(crossSite, { requireJson: true });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.status).toBe(403);

    const badOrigin = new Request('http://localhost:3000/api/profiles', {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
    });
    const r2 = verifyMutationRequestOrigin(badOrigin, { requireJson: true });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.status).toBe(403);

    const nullOrigin = new Request('http://localhost:3000/api/auth/logout', {
      method: 'POST',
      headers: { origin: 'null' },
    });
    expect(verifyMutationRequestOrigin(nullOrigin).ok).toBe(false);

    const wrongCt = new Request('http://localhost:3000/api/profiles', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'sec-fetch-site': 'same-origin',
        'content-type': 'text/plain',
      },
    });
    const r4 = verifyMutationRequestOrigin(wrongCt, { requireJson: true });
    expect(r4.ok).toBe(false);
    if (!r4.ok) expect(r4.status).toBe(415);

    const valid = new Request('http://localhost:3000/api/profiles', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json; charset=utf-8',
      },
    });
    expect(verifyMutationRequestOrigin(valid, { requireJson: true }).ok).toBe(true);
  });

  it('P2-4: POST /api/auth/demo 为每位访客分配独立隔离的演示账号，且重登销毁旧 Session', async () => {
    const res1 = await demoPost(
      new Request('http://localhost:3000/api/auth/demo', { method: 'POST' })
    );
    expect(res1.status).toBe(200);
    const data1 = (await res1.json()) as { user: { id: string; role: string } };
    const token1 = extractCookieToken(res1);
    expect(token1.length).toBeGreaterThan(10);
    expect(data1.user.role).toBe('demo');
    expect(listUserProfiles(data1.user.id)).toHaveLength(3);

    const res2 = await demoPost(
      new Request('http://localhost:3000/api/auth/demo', { method: 'POST' })
    );
    expect(res2.status).toBe(200);
    const data2 = (await res2.json()) as { user: { id: string } };
    expect(data2.user.id).not.toBe(data1.user.id);

    // 使用旧 Cookie 重新登录普通账号后，旧 Session 应立即失效
    const reg = registerUserAccount({ username: 'rotate_u', password: 'Password123' });
    expect(reg.ok).toBe(true);
    const reloginRes = await loginPost(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${token1}`,
        },
        body: JSON.stringify({ account: 'rotate_u', password: 'Password123' }),
      })
    );
    expect(reloginRes.status).toBe(200);
    const oldSessionReq = new Request('http://localhost:3000/api/auth/me', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token1}` },
    });
    expect(getAuthenticatedUser(oldSessionReq)).toBeNull();
  });

  it('P2-5: enforceCriticalSafetyTextLock 拦截 FATAL/HIGH 追问中的放松警示口误', () => {
    const guarded = enforceCriticalSafetyTextLock(
      'FATAL',
      '少吃一点没事，间隔两小时就可以一起吃。'
    );
    expect(guarded.locked).toBe(true);
    expect(guarded.text).toContain('确定性安全锁已生效');

    const safeWarn = enforceCriticalSafetyTextLock(
      'HIGH',
      '检出高危冲突，切勿同服，请咨询药师更换替代品。'
    );
    expect(safeWarn.locked).toBe(false);
    expect(safeWarn.text).not.toContain('确定性安全锁已生效');
  });

  it('P2-5: GET /api/mcp 带 Accept: text/event-stream 保持流打开并在取消时优雅释放', async () => {
    const abortCtrl = new AbortController();
    const res = await mcpGet(
      new Request('http://localhost:3000/api/mcp', {
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
        signal: abortCtrl.signal,
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.body).not.toBeNull();

    // 验证流在短时间内不会像旧版那样被 finally 瞬间切断为 done: true
    const reader = res.body!.getReader();
    const raceOutcome = await Promise.race([
      reader.read().then((chunk) => (chunk.done ? 'closed_immediately' : 'got_data')),
      new Promise<'still_open'>((resolve) => setTimeout(() => resolve('still_open'), 60)),
    ]);
    expect(raceOutcome).not.toBe('closed_immediately');

    abortCtrl.abort();
    await reader.cancel().catch(() => {});
  });

  it('P2-6 & P3-5: 打卡/历史接口校验数值上限、截断未来时间戳，ON CONFLICT 更新全字段且健康检查轻量通过', async () => {
    const reg = registerUserAccount({ username: 'db_guard_u', password: 'Password123' });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const session = createSessionForUser(reg.user.id, 'Vitest');
    const cookie = `${SESSION_COOKIE_NAME}=${session.token}`;

    // 超大热量数值应返回 400
    const badMeal = await mealLogsPost(
      new Request('http://localhost:3000/api/meal-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          id: 'meal-overflow',
          dateKey: '2026-12-25',
          profileId: 'profile-self',
          profileName: '青年',
          mealSlot: 'lunch',
          title: '异常超大餐',
          caloriesKcal: 9999999,
          energyKj: 5000,
          proteinG: 10,
          fatG: 10,
          carbG: 10,
          sugarG: 1,
          sodiumMg: 100,
        }),
      })
    );
    expect(badMeal.status).toBe(400);

    // 未来时间戳应被服务端截断到当前时间以内，防止永久置顶
    const futureTs = Date.now() + 1000 * 60 * 60 * 24 * 365 * 5;
    const histRes = await historyPost(
      new Request('http://localhost:3000/api/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          id: 'hist-future-1',
          mode: 'food',
          itemTitle: '测试样本',
          profileName: '青年',
          overallRisk: 'SAFE',
          createdAt: futureTs,
        }),
      })
    );
    expect(histRes.status).toBe(200);
    const histJson = (await histRes.json()) as { history: Array<{ createdAt: number }> };
    expect(histJson.history[0].createdAt).toBeLessThanOrEqual(Date.now() + 1000);

    // saveUserMealLog ON CONFLICT 更新 date_key / profile_id / profile_name
    saveUserMealLog(reg.user.id, {
      id: 'meal-conflict-1',
      dateKey: '2026-12-24',
      profileId: 'profile-self',
      profileName: '青年',
      mealSlot: 'lunch',
      title: '午餐',
      caloriesKcal: 500,
      energyKj: 2092,
      proteinG: 30,
      fatG: 15,
      carbG: 50,
      sugarG: 5,
      sodiumMg: 500,
      fiberG: 5,
      portionMultiplier: 1,
      items: [],
      overallRisk: 'SAFE',
      createdAt: Date.now() - 1000,
    });
    const updatedLogs = saveUserMealLog(reg.user.id, {
      id: 'meal-conflict-1',
      dateKey: '2026-12-25',
      profileId: 'profile-grandpa',
      profileName: '老人',
      mealSlot: 'dinner',
      title: '晚餐',
      caloriesKcal: 450,
      energyKj: 1883,
      proteinG: 25,
      fatG: 12,
      carbG: 45,
      sugarG: 4,
      sodiumMg: 420,
      fiberG: 6,
      portionMultiplier: 1,
      items: [],
      overallRisk: 'SAFE',
      createdAt: Date.now(),
    });
    const row = updatedLogs.find((l) => l.id === 'meal-conflict-1');
    expect(row?.dateKey).toBe('2026-12-25');
    expect(row?.profileId).toBe('profile-grandpa');
    expect(row?.profileName).toBe('老人');

    // VisionExtractionSchema 自动过滤空串配料与空药名
    const parsedVision = VisionExtractionSchema.parse({
      isFoodOrDrug: true,
      imageQuality: 'clear',
      extractedItems: ['  ', '脱氢乙酸钠', ''],
      drugItems: [
        { brandName: '   ', activeIngredients: [''] },
        { brandName: '布洛芬', activeIngredients: ['布洛芬', '  '] },
      ],
    });
    expect(parsedVision.extractedItems).toEqual(['脱氢乙酸钠']);
    expect(parsedVision.drugItems).toEqual([
      { brandName: '布洛芬', activeIngredients: ['布洛芬'] },
    ]);

    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
  });
});

describe('Batch C: 临床引擎、混合 RAG、餐食计算、ICS 合规与样本对齐 (P2-10/11/12/13, P3-2)', () => {
  it('P2-10: 药品模式视觉提取商品名在 IngredientWall 准确高亮为 FATAL，不显示绿灯 SAFE', () => {
    const res = runDeterministicAnalysis({
      mode: 'drug',
      itemTitle: '999感冒灵胶囊 + 感康',
      itemSubtitle: '视觉提取双药商品名',
      extractedItems: ['999感冒灵胶囊', '感康'],
      profile: YOUTH_PROFILE,
    });
    expect(res.overallRisk).toBe('FATAL');
    expect(res.conflicts.length).toBeGreaterThanOrEqual(1);
    for (const ing of res.ingredients) {
      expect(ing.riskLevel).toBe('FATAL');
    }
  });

  it('P2-10: 混合 RAG 词边界与否定词防御拦截噪声误召回，同时保留真实食药检索', () => {
    const rag = getHybridRagEngine();

    const noMsg = rag.search('不含味精的纯鸡汤', { topK: 3 });
    expect(noMsg.hits.some((h) => h.doc.id === 'add-谷氨酸钠')).toBe(false);

    expect(rag.search('Python 快速排序算法怎么写', { topK: 3 }).rejectedLowConfidence).toBe(
      true
    );
    expect(rag.search('RTX 5090 价格 12000元', { topK: 3 }).rejectedLowConfidence).toBe(
      true
    );
    expect(rag.search('hello yes', { topK: 3 }).rejectedLowConfidence).toBe(true);
    expect(rag.search('photo.jpg', { topK: 3 }).rejectedLowConfidence).toBe(true);

    // 合法食药/急救查询依然准确召回
    expect(rag.search('请拨打120急救', { topK: 3 }).rejectedLowConfidence).toBe(false);
    expect(rag.search('脱氢乙酸钠', { topK: 3 }).hits[0]?.doc.code).toContain('GB 2760');
    expect(rag.search('配料表排序', { topK: 3 }).hits[0]?.doc.code).toContain('GB 7718');
  });

  it('P2-11: 餐食宏量供能比严守 100%、防 NaN 传播、克重标签一致与单件量词准确换算', () => {
    const zeroCarb = computeMacroRatios({ proteinG: 10.1, fatG: 4.4, carbG: 0 });
    expect(zeroCarb.proteinPct + zeroCarb.fatPct + zeroCarb.carbPct).toBe(100);
    expect(zeroCarb.carbPct).toBe(0);

    expect(kjToKcal(Number.NaN)).toBe(0);
    expect(
      getProfileDailyCalorieLimit({
        ...YOUTH_PROFILE,
        dailyLimits: { ...YOUTH_PROFILE.dailyLimits, energyKj: Number.NaN },
      })
    ).toBeGreaterThanOrEqual(800);

    const rice2000 = parseCustomMealText('2000g米饭');
    expect(rice2000.mealAnalysis.items[0].estimatedGrams).toBe(1500);
    expect(rice2000.mealAnalysis.items[0].portionLabel).toContain('1500g');
    expect(rice2000.mealAnalysis.items[0].portionLabel).not.toContain('2000g');

    const riceTiny = parseCustomMealText('0.1g米饭');
    expect(riceTiny.mealAnalysis.items[0].estimatedGrams).toBe(1);

    const baozi2 = parseCustomMealText('2个包子');
    expect(baozi2.mealAnalysis.items[0].estimatedGrams).toBe(180);

    const dumplings5 = parseCustomMealText('5个水饺');
    expect(dumplings5.mealAnalysis.items[0].estimatedGrams).toBe(110);
    expect(dumplings5.mealAnalysis.totalCaloriesKcal).toBeLessThan(350);
  });

  it('P2-12: buildMedicationIcs 兜底空 times 与非数字时间，并执行 RFC 5545 75 字节安全折行', () => {
    const icsEmpty = buildMedicationIcs({
      medTitle: '氨氯地平',
      profileName: '老人',
      times: [],
      note: '按时服用',
    });
    expect(icsEmpty.match(/BEGIN:VEVENT/g)?.length).toBe(2);

    const icsBadTime = buildMedicationIcs({
      medTitle: '氨氯地平',
      profileName: '老人',
      times: ['abc'],
      note: '按时服用',
      now: new Date('2026-12-25T00:00:00Z'),
      timeZone: 'Asia/Shanghai',
    });
    expect(icsBadTime).toContain('DTSTART:20261225T083000');
    expect(icsBadTime).not.toContain('DTSTART:20261225T000000');

    const longNote =
      '高危警示：服用头孢菌素类抗生素期间及停药后七日内严禁饮酒或食用含食用酒精烘焙食品与醪糟，请严格遵医嘱按时按量服用，如有胸闷气促请立即就医。';
    const icsFolded = buildMedicationIcs({
      medTitle: '头孢克肟胶囊',
      profileName: '老人',
      times: ['083000'],
      note: longNote,
    });
    for (const line of icsFolded.split('\r\n')) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    }
    const unfolded = icsFolded.replace(/\r\n /g, '');
    expect(unfolded).toContain(longNote);
    expect(foldIcsLine('DESCRIPTION:' + '药'.repeat(30), 75)).toContain('\r\n ');
  });

  it('P2-13: 健身碗示例对齐实拍图虾仁，海鲜过敏人群准确触发 FATAL 预警且不误报蟹味菇', () => {
    const bowl = PRESET_SAMPLES.find((s) => s.id === 'sample-meal-fitness-bowl')!;
    expect(bowl.extractedItems).toContain('虾仁');
    expect(bowl.extractedItems).toContain('蟹味菇');

    const seafoodAllergic = {
      ...YOUTH_PROFILE,
      id: 'profile-seafood-allergy',
      name: '海鲜过敏者',
      allergens: ['海鲜'],
    };
    const res = runDeterministicAnalysis({
      mode: 'meal',
      itemTitle: bowl.title,
      itemSubtitle: bowl.subtitle,
      extractedItems: bowl.extractedItems,
      nutrition: bowl.nutrition,
      mealAnalysis: bowl.mealAnalysis,
      profile: seafoodAllergic,
    });
    expect(res.overallRisk).toBe('FATAL');
    expect(res.conflicts.some((c) => c.sharedOrTriggerIngredient === '甲壳类海鲜')).toBe(
      true
    );
    expect(res.ingredients.find((i) => i.name === '蟹味菇')?.riskLevel).toBe('SAFE');

    const youthRes = runDeterministicAnalysis({
      mode: 'meal',
      itemTitle: bowl.title,
      itemSubtitle: bowl.subtitle,
      extractedItems: bowl.extractedItems,
      nutrition: bowl.nutrition,
      mealAnalysis: bowl.mealAnalysis,
      profile: YOUTH_PROFILE,
    });
    expect(youthRes.overallRisk).toBe('SAFE');
  });

  it('P3-2: 药品模式 SAFE/CAUTION 无食品文案渗漏、DRUG-026 儿童适配与食用盐/浓缩橙汁数据修正', () => {
    const safeDrug = runDeterministicAnalysis({
      mode: 'drug',
      itemTitle: '维生素C咀嚼片',
      itemSubtitle: '单药核验',
      extractedItems: ['维生素C'],
      drugItems: [{ brandName: '维生素C咀嚼片', activeIngredients: ['维生素C'] }],
      profile: YOUTH_PROFILE,
    });
    expect(safeDrug.overallRisk).toBe('SAFE');
    expect(safeDrug.verdictSummary).not.toContain('食用');
    expect(safeDrug.verdictSummary).not.toContain('零食');

    const drug026Child = runDeterministicAnalysis({
      mode: 'drug',
      itemTitle: '唑吡坦 + 扑尔敏',
      itemSubtitle: '双药核验',
      extractedItems: ['镇静催眠药', '马来酸氯苯那敏'],
      drugItems: [
        { brandName: '思诺思', activeIngredients: ['镇静催眠药'] },
        { brandName: '扑尔敏', activeIngredients: ['马来酸氯苯那敏'] },
      ],
      profile: CHILD_PROFILE,
    });
    expect(drug026Child.conflicts.map((c) => c.mechanism).join('')).not.toContain(
      '起夜滑倒骨折'
    );

    const saltRule = GB2760_ADDITIVES_DB.find((r) => r.canonicalName === '食用盐');
    expect(saltRule?.shortReason).not.toContain('高血压老人');

    const juiceRule = GB2760_ADDITIVES_DB.find((r) => r.canonicalName === '浓缩果汁');
    expect(juiceRule?.aliases).not.toContain('浓缩橙汁');
  });

  it('P2-14: 评测脚本公平认可真实国标/指南编号、校验冲突一致率且未跑 LLM 时不硬编码 100%', async () => {
    expect(isKnownStandardCode('WS/T 578.1-2017')).toBe(true);
    expect(isKnownStandardCode('GB 14880-2012')).toBe(true);
    expect(isKnownStandardCode('中国居民膳食指南(2022)')).toBe(true);
    expect(isKnownStandardCode('WHO 甜味剂指南')).toBe(true);
    expect(isKnownStandardCode('EFSA 2021')).toBe(true);
    expect(isKnownStandardCode('fdi-999')).toBe(false);
    expect(isKnownStandardCode('otc-fake')).toBe(false);

    const report = await runFullBenchmarkSuite({ withLiveLlm: false });
    expect(report.ablationSystems.fullMediKagamiMcpRag.conflictExactMatchPct).toBe(100);
    expect(report.liveLlmAblation.executed).toBe(false);
    expect(report.liveLlmAblation.fullMediKagamiCriticalRecallPct).toBe(0);
    expect(report.liveLlmAblation.fullMediKagamiExactAccuracyPct).toBe(0);
  }, 15000);
});
