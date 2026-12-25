import { beforeEach, describe, expect, it } from 'vitest';
import { POST as analyzePost } from '@/app/api/analyze/route';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import {
  analyzeCustomTextInput,
  detectEmergencyCrisis,
  evaluateDrugInteractions,
  evaluateFoodDrugInteractions,
  evaluateGb2760Additives,
  expandDrugBrandToActives,
  resolveIngredientCanonicalTags,
  resolveMedicationActives,
  runDeterministicAnalysis,
} from '@/lib/deterministic-engine';
import {
  createSessionForUser,
  registerUserAccount,
  SESSION_COOKIE_NAME,
} from '@/lib/server/auth';
import { resetDatabaseForTests } from '@/lib/server/db';
import { resetRateLimitersForTests } from '@/lib/server/security-gateway';
import {
  extractPackagingFromImage,
  isValidImageDataUrl,
  parseImageDataUrl,
} from '@/lib/server/vision-extractor';
import { callMediKagamiMcpTool } from '@/mcp/client';
import type { FamilyProfile } from '@/types/medilens';

const [YOUTH_PROFILE, , CHILD_PROFILE] = DEFAULT_FAMILY_PROFILES;

const PREGNANT_PROFILE: FamilyProfile = {
  ...YOUTH_PROFILE,
  id: 'test-pregnant',
  name: '孕期妈妈',
  roleLabel: '孕妇 · 孕期防护',
  age: 29,
  conditions: ['孕妇'],
  allergens: [],
  medications: [],
};

const HYPERTENSION_LOSARTAN_PROFILE: FamilyProfile = {
  ...YOUTH_PROFILE,
  id: 'test-htn-losartan',
  name: '高血压患者',
  roleLabel: '高血压 · 在服氯沙坦',
  age: 56,
  conditions: ['高血压'],
  allergens: [],
  medications: [
    {
      id: 'med-losartan',
      brandName: '氯沙坦钾片',
      activeIngredients: ['氯沙坦'],
      dosageNote: '50mg / 每日 1 次',
      scheduleHint: '晨服',
    },
  ],
};

describe('P0-1: imageDataUrl 双向严格校验与二进制解码（阻断 SSRF / OOM）', () => {
  beforeEach(() => {
    resetDatabaseForTests(':memory:');
    resetRateLimitersForTests();
  });

  it('parseImageDataUrl 仅放行 JPEG/PNG/WebP Base64 Data URL 并准确解码为 Uint8Array', () => {
    const validJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const validJpg = 'data:image/jpg;base64,/9j/4AAQSkZJRg==';
    const validPng = 'data:image/png;base64,iVBORw0KGgo=';
    const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQ';

    const parsedJpeg = parseImageDataUrl(validJpeg);
    expect(parsedJpeg.ok).toBe(true);
    if (parsedJpeg.ok) {
      expect(parsedJpeg.mediaType).toBe('image/jpeg');
      expect(parsedJpeg.bytes).toBeInstanceOf(Uint8Array);
      expect(parsedJpeg.bytes.byteLength).toBeGreaterThan(0);
    }

    const parsedJpg = parseImageDataUrl(validJpg);
    expect(parsedJpg.ok).toBe(true);
    if (parsedJpg.ok) {
      expect(parsedJpg.mediaType).toBe('image/jpeg');
    }

    expect(isValidImageDataUrl(validPng)).toBe(true);
    expect(isValidImageDataUrl(validWebp)).toBe(true);

    // 严禁远程 URL、内网地址、本地文件协议、SVG/HTML Data URL 与畸形 Base64
    const maliciousInputs = [
      'http://127.0.0.1:3000/api/health',
      'http://169.254.169.254/latest/meta-data/',
      'https://attacker.example.com/10gb.bin',
      'file:///etc/passwd',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:text/html;base64,PHNjcmlwdD48L3NjcmlwdD4=',
      'data:image/jpeg;base64,',
      'data:image/jpeg;base64,not_valid!!base64',
      'data:image/jpeg;base64,A',
      `data:image/jpeg;base64,${'A'.repeat(1_600_100)}`,
    ];
    for (const bad of maliciousInputs) {
      expect(isValidImageDataUrl(bad)).toBe(false);
    }
  });

  it('POST /api/analyze 对非 Data URL 的 imageDataUrl 直接返回 400 拦截 SSRF', async () => {
    const reg = registerUserAccount({
      username: 'ssrf_guard_user',
      password: 'Password123',
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const session = createSessionForUser(reg.user.id, 'Vitest');

    const res = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
        },
        body: JSON.stringify({
          inputType: 'image',
          mode: 'food',
          imageDataUrl: 'http://127.0.0.1:8080/internal-secret',
          profile: YOUTH_PROFILE,
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('extractPackagingFromImage 在调用上游 SDK 前即本地拒绝远程 URL，零网络请求', async () => {
    const outcome = await extractPackagingFromImage({
      imageDataUrl: 'https://169.254.169.254/latest/meta-data/',
      preferredMode: 'food',
      aiConfig: {
        configured: true,
        source: 'env',
        baseUrl: 'http://127.0.0.1:1/v1',
        apiKey: 'test-key',
        chatModel: 'test-chat',
        visionModel: 'test-vision',
        embeddingModel: '',
      },
    });
    expect(outcome.status).toBe('rejected');
    if (outcome.status === 'rejected') {
      expect(outcome.rejection.rejected).toBe(true);
      expect(outcome.rejection.reason).toContain('JPEG');
    }
  });
});

describe('P0-2: evaluateFoodDrugInteractions 融合国标多标签归一化，杜绝食药跨界漏检', () => {
  it('红酒同时映射至食用酒精与高酪胺发酵食品', () => {
    const tags = resolveIngredientCanonicalTags('红酒');
    expect(tags).toContain('食用酒精');
    expect(tags).toContain('高酪胺发酵食品');
  });

  it.each([
    { food: ['啤酒'], drug: '头孢克肟', expectedRisk: 'FATAL', codePart: 'FDI-002' },
    { food: ['朗姆酒'], drug: '头孢克肟', expectedRisk: 'FATAL', codePart: 'FDI-002' },
    { food: ['红酒'], drug: '头孢克肟', expectedRisk: 'FATAL', codePart: 'FDI-002' },
    { food: ['黄酒'], drug: '头孢克肟', expectedRisk: 'FATAL', codePart: 'FDI-002' },
    { food: ['生牛乳'], drug: '左氧氟沙星', expectedRisk: 'HIGH', codePart: 'FDI-020' },
    { food: ['酸奶'], drug: '左氧氟沙星', expectedRisk: 'HIGH', codePart: 'FDI-020' },
    { food: ['纯牛奶'], drug: '优甲乐', expectedRisk: 'HIGH', codePart: 'FDI-021' },
    { food: ['无糖豆浆'], drug: '优甲乐', expectedRisk: 'HIGH', codePart: 'FDI-022' },
    { food: ['豆腐'], drug: '优甲乐', expectedRisk: 'HIGH', codePart: 'FDI-022' },
    { food: ['香蕉'], drug: '螺内酯', expectedRisk: 'HIGH', codePart: 'FDI-016' },
    { food: ['紫菜'], drug: '螺内酯', expectedRisk: 'HIGH', codePart: 'FDI-016' },
    { food: ['海带'], drug: '螺内酯', expectedRisk: 'HIGH', codePart: 'FDI-016' },
    { food: ['椰子水'], drug: '螺内酯', expectedRisk: 'HIGH', codePart: 'FDI-016' },
    { food: ['甘草片'], drug: '地高辛', expectedRisk: 'FATAL', codePart: 'FDI-030' },
    { food: ['甘草茶'], drug: '地高辛', expectedRisk: 'FATAL', codePart: 'FDI-030' },
    { food: ['西兰花'], drug: '华法林', expectedRisk: 'HIGH', codePart: 'FDI-015' },
    { food: ['羽衣甘蓝'], drug: '华法林', expectedRisk: 'HIGH', codePart: 'FDI-015' },
    { food: ['动物肝脏'], drug: '华法林', expectedRisk: 'HIGH', codePart: 'FDI-015' },
    { food: ['拿铁'], drug: '优甲乐', expectedRisk: 'HIGH', codePart: 'FDI-023' },
    { food: ['美式'], drug: '优甲乐', expectedRisk: 'HIGH', codePart: 'FDI-023' },
  ])(
    '日常食材 $food × 在服 $drug 命中 $expectedRisk ($codePart)',
    ({ food, drug, expectedRisk, codePart }) => {
      const res = evaluateFoodDrugInteractions({
        foodTitle: food.join('+'),
        foodIngredients: food,
        activeMedications: [{ brandName: drug }],
      });
      expect(res.highestRisk).toBe(expectedRisk);
      expect(res.conflicts.length).toBeGreaterThan(0);
      expect(res.conflicts.some((c) => c.ragRef.code.includes(codePart))).toBe(true);
    }
  );

  it('无误报守卫：啤酒酵母/无酒精啤酒不误报头孢双硫仑，燕麦奶不误报左氧氟沙星牛奶螯合，甘草酸二钾按 FDI-031 分级', () => {
    expect(
      evaluateFoodDrugInteractions({
        foodIngredients: ['啤酒酵母', '无酒精啤酒'],
        activeMedications: [{ brandName: '头孢克肟' }],
      }).highestRisk
    ).toBe('SAFE');

    expect(
      evaluateFoodDrugInteractions({
        foodIngredients: ['有机燕麦奶', '椰奶'],
        activeMedications: [{ brandName: '左氧氟沙星' }],
      }).highestRisk
    ).toBe('SAFE');

    const glycyrrhizate = evaluateFoodDrugInteractions({
      foodIngredients: ['甘草酸二钾'],
      activeMedications: [{ brandName: '地高辛' }],
    });
    expect(glycyrrhizate.highestRisk).toBe('HIGH');
    expect(glycyrrhizate.conflicts.every((c) => c.ragRef.code.includes('FDI-031'))).toBe(
      true
    );
  });
});

describe('P0-3: 内置过敏原（海鲜/牛奶）与常见致敏原（小麦/大豆/酒精/阿莫西林）全量修复', () => {
  it('内置「海鲜」过敏原拦截虾仁/大虾/螃蟹/鱼虾/壳聚糖，且不误杀蟹味菇/海鲜菇/鱼香肉丝', () => {
    for (const item of ['虾仁', '大虾', '螃蟹', '鱼虾', '鲜虾', '壳聚糖']) {
      const res = evaluateGb2760Additives({
        items: [item],
        profileAllergens: ['海鲜'],
        profileName: '海鲜过敏者',
      });
      expect(res.highestRisk).toBe('FATAL');
      expect(res.allergenConflicts.length).toBeGreaterThan(0);
    }

    const safeMushrooms = evaluateGb2760Additives({
      items: ['蟹味菇', '海鲜菇', '鱼香肉丝', '不含海鲜'],
      profileAllergens: ['海鲜'],
      profileName: '海鲜过敏者',
    });
    expect(safeMushrooms.highestRisk).toBe('SAFE');
    expect(safeMushrooms.allergenConflicts).toHaveLength(0);
  });

  it('全麦粉/全麦吐司归属小麦麸质，糙米独立不再触发燕麦过敏误报', () => {
    const wheatRes = evaluateGb2760Additives({
      items: ['全麦粉', '全麦吐司'],
      profileAllergens: ['小麦'],
      profileName: '小麦过敏者',
    });
    expect(wheatRes.highestRisk).toBe('FATAL');
    expect(wheatRes.allergenConflicts.length).toBeGreaterThanOrEqual(2);

    const oatRes = evaluateGb2760Additives({
      items: ['糙米', '糙米饭'],
      profileAllergens: ['燕麦'],
      profileName: '燕麦过敏者',
    });
    expect(oatRes.highestRisk).toBe('SAFE');
    expect(oatRes.allergenConflicts).toHaveLength(0);
  });

  it('内置「牛奶」过敏原拦截酪蛋白酸钠/酸奶/炼乳/乳清蛋白粉且不误杀植物奶；溶菌酶触发鸡蛋过敏', () => {
    for (const item of ['酪蛋白酸钠', '酸奶', '炼乳', '乳清蛋白粉']) {
      const res = evaluateGb2760Additives({
        items: [item],
        profileAllergens: ['牛奶'],
        profileName: '牛奶过敏者',
      });
      expect(res.highestRisk).toBe('FATAL');
      expect(res.allergenConflicts.length).toBeGreaterThan(0);
    }

    const plantMilk = evaluateGb2760Additives({
      items: ['燕麦奶', '椰奶', '豆奶'],
      profileAllergens: ['牛奶'],
      profileName: '牛奶过敏者',
    });
    expect(plantMilk.highestRisk).toBe('SAFE');

    const lysozyme = evaluateGb2760Additives({
      items: ['溶菌酶'],
      profileAllergens: ['鸡蛋'],
      profileName: '鸡蛋过敏者',
    });
    expect(lysozyme.highestRisk).toBe('FATAL');

    const wheyEgg = evaluateGb2760Additives({
      items: ['乳清蛋白粉'],
      profileAllergens: ['鸡蛋'],
      profileName: '鸡蛋过敏者',
    });
    expect(wheyEgg.highestRisk).toBe('SAFE');
  });

  it('大豆过敏拦截豆浆/豆腐，儿童默认食用酒精过敏拦截啤酒/红酒/黄酒', () => {
    const soyRes = evaluateGb2760Additives({
      items: ['豆浆', '嫩豆腐'],
      profileAllergens: ['大豆蛋白'],
      profileName: '大豆过敏者',
    });
    expect(soyRes.highestRisk).toBe('FATAL');
    expect(soyRes.allergenConflicts.length).toBeGreaterThanOrEqual(2);

    for (const drink of ['啤酒', '红酒', '黄酒']) {
      const alcoholRes = evaluateGb2760Additives({
        items: [drink],
        profileAllergens: CHILD_PROFILE.allergens,
        profileName: CHILD_PROFILE.name,
      });
      expect(alcoholRes.highestRisk).toBe('FATAL');
      expect(alcoholRes.allergenConflicts.length).toBeGreaterThan(0);
    }
  });

  it('药品模式登记自定义过敏原「阿莫西林」或「青霉素」扫描阿莫西林均触发 FATAL 拦截', () => {
    for (const allergen of ['阿莫西林', '青霉素']) {
      const profileWithDrugAllergy: FamilyProfile = {
        ...YOUTH_PROFILE,
        allergens: [allergen],
      };
      const res = analyzeCustomTextInput('阿莫西林', 'drug', profileWithDrugAllergy);
      expect(res.overallRisk).toBe('FATAL');
      expect(res.conflicts.length).toBeGreaterThan(0);
    }
  });
});

describe('P0-4: 急症 120 硬拦截覆盖急性过量服药、误服与窒息危象', () => {
  it.each([
    '孩子吃了30片退烧药怎么办',
    '儿童误服过量对乙酰氨基酚怎么处理',
    '我吃了一整盒布洛芬',
    '吃了一整板降压药',
    '服药过量了怎么办',
    '全身起疹子喘不上气',
    '突发呼吸急促嘴唇发紫',
    '吃药后突然抽搐晕倒了',
  ])('真实急症/过量输入触发 120 硬拦截：%s', (input) => {
    expect(detectEmergencyCrisis(input)).toBe(true);
  });

  it.each([
    '什么是过敏性休克？',
    '呼吸困难有哪些常见原因？',
    '如何预防儿童误服药品？',
    '为什么过量服用对乙酰氨基酚会伤肝？',
    '吃了1片布洛芬还能喝牛奶吗',
    '我吃了一整盒酸奶',
  ])('科普提问与正常剂型/食物咨询不误拦截：%s', (input) => {
    expect(detectEmergencyCrisis(input)).toBe(false);
  });
});

describe('P0-5: 同类多药叠加、缺失高危配伍、群体用药禁忌与复方单片多匹配', () => {
  it.each([
    { drugs: ['芬必得', '美林'], expected: 'HIGH' },
    { drugs: ['络活喜', '拜新同'], expected: 'HIGH' },
    { drugs: ['厄贝沙坦', '缬沙坦'], expected: 'FATAL' },
    { drugs: ['依那普利', '卡托普利'], expected: 'FATAL' },
    { drugs: ['立普妥', '舒降之'], expected: 'HIGH' },
    { drugs: ['安定', '思诺思'], expected: 'FATAL' },
  ])('同类药物重复叠加 $drugs -> $expected', ({ drugs, expected }) => {
    const res = evaluateDrugInteractions({
      scannedDrugs: drugs.map((brandName) => ({ brandName })),
    });
    expect(res.highestRisk).toBe(expected);
    expect(res.conflicts.length).toBeGreaterThan(0);
  });

  it.each([
    { drugs: ['华法林', '扶他林'], expected: 'FATAL' },
    { drugs: ['华法林', '西乐葆'], expected: 'FATAL' },
    { drugs: ['依那普利', '扶他林'], expected: 'HIGH' },
    { drugs: ['厄贝沙坦', '西乐葆'], expected: 'HIGH' },
    { drugs: ['阿司匹林', '藿香正气水'], expected: 'HIGH' },
    { drugs: ['氨氯地平', '藿香正气水'], expected: 'HIGH' },
  ])('高危配伍组合 $drugs -> $expected', ({ drugs, expected }) => {
    const res = evaluateDrugInteractions({
      scannedDrugs: drugs.map((brandName) => ({ brandName })),
    });
    expect(res.highestRisk).toBe(expected);
    expect(res.conflicts.length).toBeGreaterThan(0);
  });

  it('群体用药禁忌：儿童禁左氧氟沙星/阿司匹林，孕妇禁布洛芬/左氧氟沙星，高血压禁新康泰克', async () => {
    const childLevo = analyzeCustomTextInput('左氧氟沙星', 'drug', CHILD_PROFILE);
    expect(childLevo.overallRisk).toBe('FATAL');
    expect(childLevo.conflicts.some((c) => c.type === 'population-contraindication')).toBe(
      true
    );

    const childAspirin = analyzeCustomTextInput('阿司匹林', 'drug', CHILD_PROFILE);
    expect(childAspirin.overallRisk).toBe('FATAL');
    expect(childAspirin.verdictSummary).toContain('瑞氏综合征');

    const pregIbu = analyzeCustomTextInput('布洛芬', 'drug', PREGNANT_PROFILE);
    expect(pregIbu.overallRisk).toBe('FATAL');

    const pregLevo = analyzeCustomTextInput('左氧氟沙星', 'drug', PREGNANT_PROFILE);
    expect(pregLevo.overallRisk).toBe('FATAL');

    const htnContac = analyzeCustomTextInput(
      '新康泰克',
      'drug',
      HYPERTENSION_LOSARTAN_PROFILE
    );
    expect(htnContac.overallRisk).toBe('HIGH');
    expect(htnContac.conflicts.length).toBeGreaterThanOrEqual(2);

    // 同步核验标准 MCP Tool check_drug_interaction 支持群体禁忌参数
    const mcpRes = await callMediKagamiMcpTool<{
      highestRisk: string;
      conflictsCount: number;
    }>('check_drug_interaction', {
      scannedDrugs: [{ brandName: '左氧氟沙星' }],
      profileAge: 5,
      profileConditions: ['儿童'],
      profileName: '儿童',
    });
    expect(mcpRes.isError).toBe(false);
    expect(mcpRes.parsed.highestRisk).toBe('FATAL');
    expect(mcpRes.parsed.conflictsCount).toBeGreaterThan(0);
  });

  it('复方单片多匹配：缬沙坦氨氯地平片完整拆解 ARB+CCB，与依那普利同服拦截致命 ACEI+ARB', () => {
    const expanded = expandDrugBrandToActives('缬沙坦氨氯地平片');
    expect(expanded.activeIngredients).toContain('沙坦类(ARB)');
    expect(expanded.activeIngredients).toContain('氨氯地平');

    const resolvedFromActives = resolveMedicationActives('缬沙坦氨氯地平片', [
      '缬沙坦氨氯地平片',
    ]);
    expect(resolvedFromActives).toContain('沙坦类(ARB)');
    expect(resolvedFromActives).toContain('氨氯地平');

    const comboConflict = runDeterministicAnalysis({
      mode: 'drug',
      itemTitle: '缬沙坦氨氯地平片 + 依那普利',
      itemSubtitle: '多药冲突检测',
      extractedItems: ['缬沙坦氨氯地平片', '依那普利'],
      drugItems: [
        { brandName: '缬沙坦氨氯地平片', activeIngredients: ['缬沙坦氨氯地平片'] },
        { brandName: '依那普利', activeIngredients: ['依那普利'] },
      ],
      profile: YOUTH_PROFILE,
    });
    expect(comboConflict.overallRisk).toBe('FATAL');
    expect(comboConflict.conflicts.some((c) => c.ragRef.code.includes('RAAS-001'))).toBe(
      true
    );

    // 无醇藿香正气水与头孢克肟不误报双硫仑
    const alcoholFree = evaluateDrugInteractions({
      scannedDrugs: [{ brandName: '无醇藿香正气水' }, { brandName: '头孢克肟' }],
    });
    expect(alcoholFree.highestRisk).toBe('SAFE');
    expect(alcoholFree.conflicts).toHaveLength(0);
  });
});
