import { beforeEach, describe, expect, it } from 'vitest';
import { POST as analyzePost } from '@/app/api/analyze/route';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import { runDeterministicAnalysis } from '@/lib/deterministic-engine';
import { scaleMealAnalysis } from '@/lib/meal-engine';
import {
  createSessionForUser,
  registerUserAccount,
  SESSION_COOKIE_NAME,
} from '@/lib/server/auth';
import { resetDatabaseForTests } from '@/lib/server/db';
import { listUserScanHistory } from '@/lib/server/profile-repo';
import { resetRateLimitersForTests } from '@/lib/server/security-gateway';
import type { FamilyProfile } from '@/types/medilens';

function getPresetSample(sampleId: string) {
  const sample = PRESET_SAMPLES.find((s) => s.id === sampleId);
  if (!sample) {
    throw new Error(`Preset sample not found: ${sampleId}`);
  }
  return sample;
}

function analyzePresetSample(sampleId: string, profile: FamilyProfile) {
  const sample = getPresetSample(sampleId);
  return runDeterministicAnalysis({
    mode: sample.mode,
    itemTitle: sample.title,
    itemSubtitle: sample.subtitle,
    extractedItems: sample.extractedItems,
    drugItems: sample.drugItems,
    nutrition: sample.nutrition,
    mealAnalysis: sample.mealAnalysis,
    profile,
  });
}

async function readSseEvents(
  response: Response
): Promise<Array<{ event: string; data: Record<string, unknown> }>> {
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

describe('黑盒深度回归测试（人群分层用药文案、成分风险同步、餐食倍率与历史隔离）', () => {
  const youth = DEFAULT_FAMILY_PROFILES[0]; // 青年
  const elderly = DEFAULT_FAMILY_PROFILES[1]; // 老人
  const child = DEFAULT_FAMILY_PROFILES[2]; // 儿童

  beforeEach(() => {
    resetDatabaseForTests(':memory:');
    resetRateLimitersForTests();
  });

  it('Item 2：复方感冒药冲突文案严格按人群（儿童/青年/老人）分层，绝不向儿童输出成人剂量或驾车/喝酒/长辈建议', () => {
    const chlorpheniramineOverlapInput = {
      mode: 'drug' as const,
      itemTitle: '999感冒灵 + 泰诺酚麻美敏片',
      itemSubtitle: '复方感冒药成分叠加检测',
      extractedItems: [
        '对乙酰氨基酚',
        '马来酸氯苯那敏',
        '咖啡因',
        '盐酸伪麻黄碱',
        '氢溴酸右美沙芬',
      ],
      drugItems: [
        {
          brandName: '999 感冒灵胶囊',
          activeIngredients: ['对乙酰氨基酚', '马来酸氯苯那敏', '咖啡因'],
          singleDoseMg: 200,
          dailyFreq: 3,
        },
        {
          brandName: '泰诺酚麻美敏片',
          activeIngredients: [
            '对乙酰氨基酚',
            '马来酸氯苯那敏',
            '氢溴酸右美沙芬',
            '盐酸伪麻黄碱',
          ],
          singleDoseMg: 325,
          dailyFreq: 4,
        },
      ],
    };

    const childCases = [
      analyzePresetSample('sample-cold-meds', child),
      runDeterministicAnalysis({
        ...chlorpheniramineOverlapInput,
        profile: child,
      }),
    ];

    for (const res of childCases) {
      expect(res.overallRisk).toBe('FATAL');
      const combined = `${res.verdictSummary}\n${res.aiRecommendations.join('\n')}`;
      expect(combined).not.toContain('2000mg');
      expect(combined).not.toContain('驾车');
      expect(combined).not.toContain('高空作业');
      expect(combined).not.toContain('长辈');
      expect(combined).not.toContain('滴酒不沾');
      expect(combined).toMatch(/儿童|体重/);
    }

    const youthCases = [
      analyzePresetSample('sample-cold-meds', youth),
      runDeterministicAnalysis({
        ...chlorpheniramineOverlapInput,
        profile: youth,
      }),
    ];
    for (const res of youthCases) {
      expect(res.overallRisk).toBe('FATAL');
      expect(res.aiRecommendations.join('\n')).not.toContain('长辈');
    }

    const elderlySampleRes = analyzePresetSample('sample-cold-meds', elderly);
    expect(elderlySampleRes.overallRisk).toBe('FATAL');

    const elderlyOverlapRes = runDeterministicAnalysis({
      ...chlorpheniramineOverlapInput,
      profile: elderly,
    });
    expect(elderlyOverlapRes.overallRisk).toBe('FATAL');
    expect(elderlyOverlapRes.aiRecommendations.join('\n')).toMatch(
      /长辈|老人|跌倒/
    );
  });

  it('Item 3.1：西柚气泡饮在老人档案下，西柚浓缩汁条目本身必须标记为 FATAL（不得显示 SAFE）', () => {
    const res = analyzePresetSample('sample-grapefruit-soda', elderly);
    expect(res.overallRisk).toBe('FATAL');
    const grapefruit = res.ingredients.find(
      (i) => i.name === '西柚浓缩汁' || i.normalizedName === '西柚浓缩汁'
    );
    expect(grapefruit).toBeDefined();
    expect(grapefruit?.riskLevel).toBe('FATAL');
  });

  it('Item 3.2：为儿童添加「鸡蛋」或「鸡蛋过敏」过敏原后，红烧肉盖饭与蛋黄派中的鸡蛋均标为 FATAL 并命中过敏原冲突', () => {
    const sampleIds = ['sample-meal-braised-pork', 'sample-yolk-pie'] as const;
    const eggAllergenVariants = ['鸡蛋', '鸡蛋过敏'] as const;

    for (const sampleId of sampleIds) {
      for (const allergenLabel of eggAllergenVariants) {
        const childWithEggAllergy: FamilyProfile = {
          ...child,
          allergens: [...child.allergens, allergenLabel],
        };
        const res = analyzePresetSample(sampleId, childWithEggAllergy);
        expect(res.overallRisk).toBe('FATAL');

        const eggIngredient = res.ingredients.find(
          (i) => i.name === '鸡蛋' || i.normalizedName === '鸡蛋'
        );
        expect(eggIngredient).toBeDefined();
        expect(eggIngredient?.riskLevel).toBe('FATAL');

        const hasEggAllergenConflict = res.conflicts.some(
          (c) =>
            c.type === 'allergen-profile' &&
            /鸡蛋|蛋/.test(
              `${c.sourceNode} ${c.targetNode} ${c.sharedOrTriggerIngredient} ${c.headline}`
            )
        );
        expect(hasEggAllergenConflict).toBe(true);
      }
    }
  });

  it('Item 3.3：高钠红烧肉盖饭在儿童档案下（钠超标 ≥100%）食用盐与酱油升为 HIGH，而低钠燕麦奶微量海盐保持 SAFE', () => {
    const braisedPorkChild = analyzePresetSample(
      'sample-meal-braised-pork',
      child
    );
    const sodiumMetric = braisedPorkChild.nrvMetrics?.find(
      (m) => m.label === '钠含量'
    );
    expect(sodiumMetric?.percent).toBeGreaterThanOrEqual(100);

    const salt = braisedPorkChild.ingredients.find((i) => i.name === '食用盐');
    const soySauce = braisedPorkChild.ingredients.find((i) => i.name === '酱油');
    expect(salt).toBeDefined();
    expect(soySauce).toBeDefined();
    expect(salt?.riskLevel).toBe('HIGH');
    expect(soySauce?.riskLevel).toBe('HIGH');

    const oatmilkYouth = analyzePresetSample('sample-clean-oatmilk', youth);
    const oatSodium = oatmilkYouth.nrvMetrics?.find((m) => m.label === '钠含量');
    expect(oatSodium?.percent).toBeLessThan(20);
    const seaSalt = oatmilkYouth.ingredients.find((i) => i.name === '微量海盐');
    expect(seaSalt).toBeDefined();
    expect(seaSalt?.riskLevel).toBe('SAFE');
  });

  it('Item 5：儿童档案下检测「头孢克肟 + 藿香正气水」裁决核心为双硫仑反应，绝不串台蛋黄派或食品产线共用话术', () => {
    const res = analyzePresetSample('sample-cefixime-huoxiang', child);
    expect(res.overallRisk).toBe('FATAL');
    expect(res.verdictTitle).toContain('双硫仑');
    expect(res.verdictTitle).not.toContain('致命过敏原命中：食用酒精');
    expect(res.verdictSummary).not.toContain('蛋黄派');
    expect(res.aiRecommendations.join('\n')).not.toContain('产线共用');
  });

  it('Item 9.1：餐食份量缩放至 0.5× 时，营养亮点同步重算且不再残留 1× 的 54.0g 或 490 kcal', () => {
    const fitnessBowl = getPresetSample('sample-meal-fitness-bowl');
    expect(fitnessBowl.mealAnalysis).toBeDefined();

    const scaled = scaleMealAnalysis(fitnessBowl.mealAnalysis!, 0.5);
    expect(scaled.totalCaloriesKcal).toBe(245);
    expect(scaled.totalProteinG).toBeCloseTo(27.1, 1);

    const highlightsText = scaled.healthHighlights.join(' ');
    expect(highlightsText).not.toContain('54.0g');
    expect(highlightsText).not.toContain('490 kcal');
    expect(highlightsText).toMatch(/27\.1|245/);
  });

  it('Item 10：内置预设样本文案、配料与药盒实拍信息保持一致', () => {
    const oatmilk = getPresetSample('sample-clean-oatmilk');
    expect(oatmilk.packagingMeta.highlightLine).toContain('菜籽油');
    expect(oatmilk.packagingMeta.highlightLine).toContain('碳酸钙');

    const bobaTea = getPresetSample('sample-boba-tea');
    expect(bobaTea.extractedItems).not.toContain('谷氨酸钠');

    const coldMeds = getPresetSample('sample-cold-meds');
    const coldBrands = (coldMeds.drugItems ?? [])
      .map((d) => d.brandName)
      .join(' ');
    expect(coldMeds.title).toMatch(/999\s*感冒灵胶囊/);
    expect(coldMeds.title).toContain('泰诺林');
    expect(coldMeds.title).not.toContain('感冒灵颗粒');
    expect(coldBrands).toMatch(/999\s*感冒灵胶囊/);
    expect(coldBrands).toContain('泰诺林');
    expect(coldBrands).not.toContain('感冒灵颗粒');

    const cefixime = getPresetSample('sample-cefixime-huoxiang');
    const cefBrands = (cefixime.drugItems ?? [])
      .map((d) => d.brandName)
      .join(' ');
    expect(cefBrands).toContain('头孢克肟胶囊');
    expect(cefBrands).not.toContain('头孢克肟分散片');
  });

  it('Item 11.2：红烧肉盖饭在老人、儿童与青年三类档案下安全分严格区分，且老人分低于青年分', () => {
    const youthRes = analyzePresetSample('sample-meal-braised-pork', youth);
    const elderlyRes = analyzePresetSample('sample-meal-braised-pork', elderly);
    const childRes = analyzePresetSample('sample-meal-braised-pork', child);

    expect(
      new Set([youthRes.riskScore, elderlyRes.riskScore, childRes.riskScore])
        .size
    ).toBe(3);
    expect(elderlyRes.riskScore).toBeLessThan(youthRes.riskScore);
  });

  it('Item 4：已登录用户调用 POST /api/analyze 浏览预设样本不写入云端扫描历史，自定义文本检测正常入库', async () => {
    const reg = registerUserAccount({
      username: 'bb_history_user',
      password: 'Password123',
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const session = createSessionForUser(reg.user.id, 'Vitest');
    const cookieHeader = `${SESSION_COOKIE_NAME}=${session.token}`;

    expect(listUserScanHistory(reg.user.id)).toHaveLength(0);

    // 1. 浏览内置预设样本（inputType: 'sample'）-> 不应插入历史记录
    const sampleRes = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          inputType: 'sample',
          mode: 'food',
          sampleId: 'sample-clean-oatmilk',
          profile: youth,
        }),
      })
    );
    expect(sampleRes.status).toBe(200);
    const sampleEvents = await readSseEvents(sampleRes);
    expect(sampleEvents.some((e) => e.event === 'final')).toBe(true);
    expect(listUserScanHistory(reg.user.id)).toHaveLength(0);

    // 2. 自定义文本检测（inputType: 'text'）-> 必须正常写入历史记录
    const textRes = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          inputType: 'text',
          mode: 'food',
          rawText: '配料：饮用水、有机燕麦、微量海盐',
          profile: youth,
        }),
      })
    );
    expect(textRes.status).toBe(200);
    const textEvents = await readSseEvents(textRes);
    expect(textEvents.some((e) => e.event === 'final')).toBe(true);
    expect(listUserScanHistory(reg.user.id)).toHaveLength(1);
  });
});
