import { beforeEach, describe, expect, it } from 'vitest';
import { POST as analyzePost } from '@/app/api/analyze/route';
import { DELETE as mealLogDelete } from '@/app/api/meal-logs/[id]/route';
import { GET as mealLogsGet, POST as mealLogsPost } from '@/app/api/meal-logs/route';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import { analyzeCustomTextInput } from '@/lib/deterministic-engine';
import {
  getProfileDailyCalorieLimit,
  parseCustomMealText,
  scaleMealAnalysis,
  summarizeMealAnalysis,
} from '@/lib/meal-engine';
import { planAutonomousMcpTools } from '@/lib/server/agent-orchestrator';
import { parseStructuredJson } from '@/lib/server/ai-provider';
import {
  createSessionForUser,
  registerUserAccount,
  SESSION_COOKIE_NAME,
} from '@/lib/server/auth';
import { resetDatabaseForTests } from '@/lib/server/db';
import { detectObviousOffTopic } from '@/lib/server/persona-guard';
import { resetRateLimitersForTests } from '@/lib/server/security-gateway';
import {
  evaluateVisionQualityGate,
  normalizeExtractedMealAnalysis,
  VisionExtractionSchema,
} from '@/lib/server/vision-extractor';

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

describe('餐食热量拆解、视觉估算、食药联动与今日打卡持久化测试', () => {
  beforeEach(() => {
    resetDatabaseForTests(':memory:');
    resetRateLimitersForTests();
  });

  it('确定性汇总单餐多菜品热量、宏量供能比、运动换算并支持份量倍率无损缩放', () => {
    const meal = summarizeMealAnalysis({
      mealTitle: '减脂鸡胸餐盘',
      mealSlotSuggested: 'lunch',
      items: [
        {
          id: 'd1',
          name: '煎鸡胸肉',
          portionLabel: '约 130g',
          estimatedGrams: 130,
          caloriesKcal: 180,
          proteinG: 31,
          fatG: 4.5,
          carbG: 2,
          sugarG: 0.5,
          sodiumMg: 260,
          fiberG: 0,
        },
        {
          id: 'd2',
          name: '糙米饭',
          portionLabel: '约 150g',
          estimatedGrams: 150,
          caloriesKcal: 180,
          proteinG: 4.5,
          fatG: 1.5,
          carbG: 36,
          sugarG: 0.5,
          sodiumMg: 10,
          fiberG: 3.5,
        },
      ],
    });

    expect(meal.totalCaloriesKcal).toBe(360);
    expect(meal.totalEnergyKj).toBe(Math.round(360 * 4.184));
    expect(meal.totalProteinG).toBe(35.5);
    expect(
      meal.macroRatios.proteinPct +
        meal.macroRatios.fatPct +
        meal.macroRatios.carbPct
    ).toBe(100);
    expect(meal.exerciseEquivalent.briskWalkMin).toBeGreaterThan(50);

    const half = scaleMealAnalysis(meal, 0.5);
    expect(half.totalCaloriesKcal).toBe(180);
    expect(half.totalProteinG).toBe(17.8);
    expect(half.items[0].estimatedGrams).toBe(65);
  });

  it('手动输入餐食自动拆解克重/份数并联动触发家庭小药箱与过敏原硬拦截', () => {
    const grandpa = DEFAULT_FAMILY_PROFILES[1]; // 在服氨氯地平 + 阿司匹林 + 头孢克肟
    const baby = DEFAULT_FAMILY_PROFILES[2]; // 花生蛋白过敏

    // 1. 解析具体克重与份数
    const parsed = parseCustomMealText('红烧肉150g、半碗米饭、煎蛋2个');
    expect(parsed.mealAnalysis.items).toHaveLength(3);
    expect(parsed.mealAnalysis.items[0].estimatedGrams).toBe(150);
    expect(parsed.mealAnalysis.items[1].estimatedGrams).toBe(100);
    expect(parsed.mealAnalysis.items[2].estimatedGrams).toBe(120);
    expect(parsed.mealAnalysis.totalCaloriesKcal).toBeGreaterThan(700);

    // 2. 爷爷在服氨氯地平 + 头孢：餐食含西柚和啤酒触发 FATAL 食药跨界红灯
    const grandpaRes = analyzeCustomTextInput(
      '烤鱼、西柚、啤酒',
      'meal',
      grandpa
    );
    expect(grandpaRes.mode).toBe('meal');
    expect(grandpaRes.mealAnalysis).toBeDefined();
    expect(grandpaRes.overallRisk).toBe('FATAL');
    expect(grandpaRes.conflicts.length).toBeGreaterThanOrEqual(2);

    // 3. 花生过敏宝宝：宫保鸡丁触发 FATAL 过敏原硬拦截
    const babyRes = analyzeCustomTextInput('宫保鸡丁、白米饭', 'meal', baby);
    expect(babyRes.overallRisk).toBe('FATAL');
    expect(babyRes.conflicts.some((c) => c.type === 'allergen-profile')).toBe(true);
  });

  it('视觉模型餐食 JSON 容错解析、质量门控与自主 MCP 规划全链路正常', () => {
    const dirtyMealJson = `\`\`\`json
    {
      "isFoodOrDrug": true,
      "imageQuality": "clear",
      "confidence": 0.9,
      "detectedMode": "meal",
      "itemTitle": "番茄炒蛋盖饭",
      "extractedItems": ["鸡蛋", "番茄", "白米饭", "食用盐"],
      "mealEstimate": {
        "mealTitle": "番茄炒蛋盖饭",
        "mealSlotSuggested": "lunch",
        "items": [
          {
            "name": "番茄炒蛋",
            "portionLabel": "约 180g",
            "estimatedGrams": 180,
            "cookingMethod": "炒制",
            "caloriesKcal": 210,
            "proteinG": 11,
            "fatG": 13,
            "carbG": 10,
            "sugarG": 5,
            "sodiumMg": 620,
            "fiberG": 1.6,
            "giLevel": "low"
          },
          {
            "name": "蒸白米饭",
            "portionLabel": "约 200g",
            "estimatedGrams": 200,
            "caloriesKcal": 232,
            "proteinG": 5.2,
            "fatG": 0.6,
            "carbG": 51.2,
            "sugarG": 0.4,
            "sodiumMg": 4,
            "fiberG": 0.6,
            "giLevel": "high"
          },
        ]
      }
    }
    \`\`\``;

    const parsed = parseStructuredJson(dirtyMealJson, VisionExtractionSchema);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(evaluateVisionQualityGate(parsed.data, 'meal')).toBeNull();
    const meal = normalizeExtractedMealAnalysis(parsed.data);
    expect(meal).toBeDefined();
    expect(meal?.totalCaloriesKcal).toBe(442);
    expect(meal?.items).toHaveLength(2);

    const planned = planAutonomousMcpTools({
      mode: 'meal',
      extractedItems: parsed.data.extractedItems,
      nutrition: {
        servingLabel: '整餐',
        energyKj: meal!.totalEnergyKj,
        proteinG: meal!.totalProteinG,
        fatG: meal!.totalFatG,
        carbG: meal!.totalCarbG,
        sugarG: meal!.totalSugarG,
        sodiumMg: meal!.totalSodiumMg,
      },
      profile: DEFAULT_FAMILY_PROFILES[1],
    });
    expect(planned).toEqual([
      'query_gb2760_additive',
      'calc_nutrition_nrv',
      'check_food_drug_interaction',
    ]);

    // 追问热量问题不应被判定为越界
    expect(
      detectObviousOffTopic('这顿饭大约多少大卡？晚饭怎么搭配？').isOffTopic
    ).toBe(false);
  });

  it('内置餐食预设样本可通过 /api/analyze 流式返回完整 mealAnalysis 且支持每日限额换算', async () => {
    const mealSample = PRESET_SAMPLES.find(
      (s) => s.id === 'sample-meal-braised-pork'
    );
    expect(mealSample?.mode).toBe('meal');
    expect(mealSample?.mealAnalysis?.items.length).toBeGreaterThanOrEqual(4);

    const selfProfile = DEFAULT_FAMILY_PROFILES[0];
    expect(getProfileDailyCalorieLimit(selfProfile)).toBeGreaterThan(1500);

    const res = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputType: 'sample',
          mode: 'meal',
          sampleId: 'sample-meal-braised-pork',
          profile: selfProfile,
        }),
      })
    );
    expect(res.status).toBe(200);
    const events = await readSseEvents(res);
    const finalEvt = events.find((e) => e.event === 'final');
    const finalResult = finalEvt?.data.result as {
      mode?: string;
      mealAnalysis?: { totalCaloriesKcal: number; items: unknown[] };
    };
    expect(finalResult?.mode).toBe('meal');
    expect(finalResult?.mealAnalysis?.totalCaloriesKcal).toBe(775);
    expect(finalResult?.mealAnalysis?.items.length).toBe(4);
  });

  it('/api/meal-logs 支持今日饮食热量打卡的鉴权、SQLite 持久化、查询、删除与多用户隔离', async () => {
    // 未登录访问拒绝 401
    const unauthRes = await mealLogsGet(
      new Request('http://localhost:3000/api/meal-logs')
    );
    expect(unauthRes.status).toBe(401);

    const u1 = registerUserAccount({ username: 'meal_u1', password: 'Password123' });
    const u2 = registerUserAccount({ username: 'meal_u2', password: 'Password123' });
    expect(u1.ok && u2.ok).toBe(true);
    if (!u1.ok || !u2.ok) return;

    const s1 = createSessionForUser(u1.user.id, 'Vitest');
    const s2 = createSessionForUser(u2.user.id, 'Vitest');
    const cookie1 = `${SESSION_COOKIE_NAME}=${s1.token}`;
    const cookie2 = `${SESSION_COOKIE_NAME}=${s2.token}`;

    // 用户 1 打卡午餐
    const postRes = await mealLogsPost(
      new Request('http://localhost:3000/api/meal-logs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: cookie1,
        },
        body: JSON.stringify({
          id: 'meal-log-test-1',
          dateKey: '2026-12-13',
          profileId: 'profile-self',
          profileName: '控糖减脂的我',
          mealSlot: 'lunch',
          title: '轻食煎鸡胸藜麦波奇碗',
          caloriesKcal: 530,
          energyKj: 2218,
          proteinG: 47.7,
          fatG: 17.7,
          carbG: 46.2,
          sugarG: 5.0,
          sodiumMg: 405,
          fiberG: 11.0,
          portionMultiplier: 1,
          overallRisk: 'SAFE',
          items: [
            {
              id: 'dish-1',
              name: '黑椒嫩煎鸡胸肉',
              portionLabel: '约 130g',
              estimatedGrams: 130,
              caloriesKcal: 178,
              proteinG: 31.2,
              fatG: 4.5,
              carbG: 1.8,
              sugarG: 0.5,
              sodiumMg: 260,
              fiberG: 0,
            },
          ],
        }),
      })
    );
    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as {
      mealLogs: Array<{ id: string; caloriesKcal: number; items: unknown[] }>;
    };
    expect(postJson.mealLogs).toHaveLength(1);
    expect(postJson.mealLogs[0].caloriesKcal).toBe(530);
    expect(postJson.mealLogs[0].items).toHaveLength(1);

    // 用户 2 看不到用户 1 的打卡
    const u2Get = await mealLogsGet(
      new Request('http://localhost:3000/api/meal-logs?dateKey=2026-12-13', {
        headers: { cookie: cookie2 },
      })
    );
    const u2Json = (await u2Get.json()) as { mealLogs: unknown[] };
    expect(u2Json.mealLogs).toHaveLength(0);

    // 用户 1 按日期查询 & 删除打卡
    const u1Get = await mealLogsGet(
      new Request('http://localhost:3000/api/meal-logs?dateKey=2026-12-13', {
        headers: { cookie: cookie1 },
      })
    );
    const u1Json = (await u1Get.json()) as { mealLogs: Array<{ id: string }> };
    expect(u1Json.mealLogs).toHaveLength(1);

    const delRes = await mealLogDelete(
      new Request('http://localhost:3000/api/meal-logs/meal-log-test-1', {
        method: 'DELETE',
        headers: { cookie: cookie1 },
      }),
      { params: Promise.resolve({ id: 'meal-log-test-1' }) }
    );
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { mealLogs: unknown[] };
    expect(delJson.mealLogs).toHaveLength(0);
  });
});
