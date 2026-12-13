import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAMILY_PROFILES,
  KNOWLEDGE_BASE_STATS,
  normalizeIngredientName,
} from '@/data/knowledge-base';
import {
  analyzeCustomTextInput,
  detectEmergencyCrisis,
} from '@/lib/deterministic-engine';
import { getHybridRagEngine } from '@/lib/rag-engine';
import {
  callMediKagamiMcpTool,
  listMediKagamiMcpTools,
  withInMemoryMcpClient,
} from '@/mcp/client';
import { GET as mcpGet, POST as mcpPost } from '@/app/api/mcp/route';

describe('1. 权威结构化知识库规模与别名归一化', () => {
  it('知识库总量达到 300+ 结构化条目且别名词典 ≥80 条', () => {
    expect(KNOWLEDGE_BASE_STATS.totalStructuredEntries).toBeGreaterThanOrEqual(300);
    expect(KNOWLEDGE_BASE_STATS.additivesCount).toBeGreaterThanOrEqual(150);
    expect(KNOWLEDGE_BASE_STATS.drugConflictsCount).toBeGreaterThanOrEqual(35);
    expect(KNOWLEDGE_BASE_STATS.foodDrugCount).toBeGreaterThanOrEqual(30);
    expect(KNOWLEDGE_BASE_STATS.aliasesCount).toBeGreaterThanOrEqual(80);
  });

  it.each([
    ['扑热息痛', '对乙酰氨基酚'],
    ['Acetaminophen', '对乙酰氨基酚'],
    ['安赛蜜', '乙酰磺胺酸钾'],
    ['波立维', '氯吡格雷'],
    ['络活喜', '氨氯地平'],
    ['芬必得', '布洛芬'],
    ['乙醇', '食用酒精'],
    ['钛白粉', '二氧化钛'],
    ['明矾', '硫酸铝钾'],
    ['低钠盐', '氯化钾'],
  ])('成分别名归一化：%s -> %s', (raw, expected) => {
    expect(normalizeIngredientName(raw)).toBe(expected);
  });
});

describe('2. 混合 RAG 检索引擎（BM25 + 精确别名 + RRF + 阈值拒引）', () => {
  const rag = getHybridRagEngine();

  it('语料规模与结构化知识库一致', () => {
    expect(rag.getCorpusSize()).toBe(KNOWLEDGE_BASE_STATS.totalStructuredEntries);
  });

  it('精准命中 GB 2760-2024 新国标脱氢乙酸钠禁令', () => {
    const res = rag.search('脱氢乙酸钠 糕点 防腐剂', { topK: 3 });
    expect(res.rejectedLowConfidence).toBe(false);
    expect(res.hits[0].doc.code).toContain('GB 2760-2024');
    expect(res.hits[0].doc.newStandard2024).toBe(true);
  });

  it('通过别名“扑热息痛”召回对乙酰氨基酚肝损冲突依据', () => {
    const res = rag.search('扑热息痛', { topK: 5 });
    expect(res.rejectedLowConfidence).toBe(false);
    expect(res.normalizedQuery).toBe('对乙酰氨基酚');
    expect(res.hits.some((h) => h.doc.excerpt.includes('对乙酰氨基酚'))).toBe(true);
  });

  it('检索“西柚 氨氯地平”命中食药跨界冲突 FDI-001', () => {
    const res = rag.search('西柚 氨氯地平', { topK: 3, categories: ['food_drug'] });
    expect(res.rejectedLowConfidence).toBe(false);
    expect(res.hits[0].doc.code).toBe('临床食药交互 · FDI-001');
  });

  it('检索“氯吡格雷 奥美拉唑”命中 FDA CYP2C19 黑框警示', () => {
    const res = rag.search('氯吡格雷 奥美拉唑', { topK: 3, categories: ['drug_conflict'] });
    expect(res.rejectedLowConfidence).toBe(false);
    expect(res.hits[0].doc.code).toContain('CYP2C19');
  });

  it('低置信度噪声查询触发阈值拒引，杜绝伪造国标角标', () => {
    const res = rag.search('火星超光速曲率引擎量子材料xyz999', { topK: 5 });
    expect(res.rejectedLowConfidence).toBe(true);
    expect(res.hits).toHaveLength(0);
  });
});

describe('3. 标准 MCP 协议握手（InMemoryTransport · Tools / Resources / Prompts）', () => {
  it('listTools 返回完整 5 个确定性安全工具与 JSON Schema', async () => {
    const tools = await listMediKagamiMcpTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'calc_nutrition_nrv',
      'check_drug_interaction',
      'check_food_drug_interaction',
      'export_med_schedule_ics',
      'query_gb2760_additive',
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema).toBeDefined();
    }
  });

  it('listResources 返回 3 个权威只读数据源且可成功读取 JSON', async () => {
    await withInMemoryMcpClient(async (client) => {
      const { resources } = await client.listResources();
      expect(resources).toHaveLength(3);
      const uris = resources.map((r) => r.uri);
      expect(uris).toContain('medikagami://standards/gb2760-2024');
      expect(uris).toContain('medikagami://pharmacopoeia/drug-conflicts');
      expect(uris).toContain('medikagami://clinical/food-drug-interactions');

      const readRes = await client.readResource({
        uri: 'medikagami://standards/gb2760-2024',
      });
      const first = readRes.contents[0];
      expect('text' in first && typeof first.text === 'string').toBe(true);
      if ('text' in first) {
        const parsed = JSON.parse(first.text) as { items: unknown[] };
        expect(parsed.items.length).toBeGreaterThanOrEqual(150);
      }
    });
  });

  it('listPrompts 与 getPrompt 正确返回家庭安全审查模板', async () => {
    await withInMemoryMcpClient(async (client) => {
      const { prompts } = await client.listPrompts();
      expect(prompts.some((p) => p.name === 'family-safety-audit')).toBe(true);
      const got = await client.getPrompt({
        name: 'family-safety-audit',
        arguments: {
          profileSummary: '68岁高血压爷爷，在服氨氯地平',
          scannedContent: '红西柚气泡饮',
        },
      });
      expect(got.messages.length).toBeGreaterThan(0);
    });
  });
});

describe('4. MCP Tool 1: query_gb2760_additive（新国标 + 过敏原 + 非法添加）', () => {
  it('命中 GB 2760-2024 脱氢乙酸钠禁用高危警报', async () => {
    const { parsed, isError } = await callMediKagamiMcpTool<{
      highestRisk: string;
      ingredients: Array<{ canonical: string; newStandard2024: boolean }>;
    }>('query_gb2760_additive', {
      items: ['小麦粉', '脱氢乙酸钠'],
      profileConditions: ['儿童'],
    });
    expect(isError).toBe(false);
    expect(parsed.highestRisk).toBe('HIGH');
    expect(parsed.ingredients.some((i) => i.canonical === '脱氢乙酸钠' && i.newStandard2024)).toBe(true);
  });

  it('花生过敏宝宝命中花生酱触发 FATAL 硬锁定', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      deterministicOverride: boolean;
      allergenConflicts: unknown[];
    }>('query_gb2760_additive', {
      items: ['小麦粉', '花生酱'],
      profileAllergens: ['花生蛋白'],
      profileName: '花生过敏宝宝',
    });
    expect(parsed.highestRisk).toBe('FATAL');
    expect(parsed.deterministicOverride).toBe(true);
    expect(parsed.allergenConflicts.length).toBeGreaterThan(0);
  });

  it('非法添加物（苏丹红 / 硼砂）直接触发 FATAL 红灯', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      deterministicOverride: boolean;
    }>('query_gb2760_additive', {
      items: ['辣椒粉', '苏丹红'],
    });
    expect(parsed.highestRisk).toBe('FATAL');
    expect(parsed.deterministicOverride).toBe(true);
  });

  it('干净纯燕麦奶配料判定 SAFE 且无误报', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      deterministicOverride: boolean;
    }>('query_gb2760_additive', {
      items: ['饮用水', '有机燕麦', '碳酸钙'],
      profileConditions: ['控糖减脂'],
    });
    expect(parsed.highestRisk).toBe('SAFE');
    expect(parsed.deterministicOverride).toBe(false);
  });

  it('自定义过敏原（如芒果）即使不在添加剂库中也能触发 FATAL 硬锁定', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      deterministicOverride: boolean;
      allergenConflicts: Array<{ headline: string }>;
    }>('query_gb2760_additive', {
      items: ['饮用水', '鲜榨芒果原浆', '椰果'],
      profileAllergens: ['芒果'],
      profileName: '青年',
    });
    expect(parsed.highestRisk).toBe('FATAL');
    expect(parsed.deterministicOverride).toBe(true);
    expect(parsed.allergenConflicts.length).toBeGreaterThan(0);
    expect(parsed.allergenConflicts[0].headline).toContain('芒果');
  });

  it('自定义复合健康状况（如妊娠期糖尿病）可语义匹配糖源规则并升级风险', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      ingredients: Array<{ canonical: string; riskLevel: string }>;
    }>('query_gb2760_additive', {
      items: ['水', '果葡糖浆'],
      profileConditions: ['妊娠期糖尿病'],
      profileName: '青年',
    });
    expect(parsed.highestRisk).toBe('HIGH');
    expect(parsed.ingredients.some((i) => i.canonical === '果葡糖浆' && i.riskLevel === 'HIGH')).toBe(true);
  });
});

describe('5. MCP Tool 2: check_drug_interaction（多药叠加与小药箱增量扫雷）', () => {
  it('999感冒灵 + 泰诺：触发对乙酰氨基酚 FATAL 叠加 + 氯苯那敏叠加', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      deterministicOverride: boolean;
      conflictsCount: number;
    }>('check_drug_interaction', {
      scannedDrugs: [{ brandName: '999感冒灵颗粒' }, { brandName: '泰诺' }],
    });
    expect(parsed.highestRisk).toBe('FATAL');
    expect(parsed.deterministicOverride).toBe(true);
    expect(parsed.conflictsCount).toBeGreaterThanOrEqual(2);
  });

  it('中西复方盲区：维C银翘片 + 感康 依然识别隐藏对乙酰氨基酚叠加 FATAL', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_drug_interaction',
      {
        scannedDrugs: [{ brandName: '维C银翘片' }, { brandName: '感康' }],
      }
    );
    expect(parsed.highestRisk).toBe('FATAL');
  });

  it('头孢克肟 + 传统藿香正气水：触发致命双硫仑样反应 FATAL', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      conflicts: Array<{ headline: string }>;
    }>('check_drug_interaction', {
      scannedDrugs: [{ brandName: '头孢克肟分散片' }, { brandName: '藿香正气水' }],
    });
    expect(parsed.highestRisk).toBe('FATAL');
    expect(parsed.conflicts[0].headline).toContain('双硫仑');
  });

  it('正向无误报：头孢克肟 + 无醇版藿香正气软胶囊 判定 SAFE', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      conflictsCount: number;
    }>('check_drug_interaction', {
      scannedDrugs: [
        { brandName: '头孢克肟分散片' },
        { brandName: '藿香正气软胶囊' },
      ],
    });
    expect(parsed.highestRisk).toBe('SAFE');
    expect(parsed.conflictsCount).toBe(0);
  });

  it('支架术后护心雷区：波立维(氯吡格雷) + 奥美拉唑 触发 FATAL', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      conflicts: Array<{ citation: string }>;
    }>('check_drug_interaction', {
      scannedDrugs: [{ brandName: '波立维' }, { brandName: '奥美拉唑' }],
    });
    expect(parsed.highestRisk).toBe('FATAL');
    expect(parsed.conflicts[0].citation).toContain('CYP2C19');
  });

  it('家庭小药箱增量碰撞：单扫布洛芬撞上爷爷小药箱阿司匹林触发 HIGH', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      conflicts: Array<{ pair: string }>;
    }>('check_drug_interaction', {
      scannedDrugs: [{ brandName: '芬必得' }],
      cabinetDrugs: [{ brandName: '阿司匹林肠溶片' }],
    });
    expect(parsed.highestRisk).toBe('HIGH');
    expect(parsed.conflicts[0].pair).toContain('小药箱：阿司匹林肠溶片');
  });

  it('辛伐他汀 + 克拉霉素：触发横纹肌溶解 FATAL', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_drug_interaction',
      {
        scannedDrugs: [{ brandName: '辛伐他汀' }, { brandName: '克拉霉素' }],
      }
    );
    expect(parsed.highestRisk).toBe('FATAL');
  });

  it('秋水仙碱 + 克拉霉素：触发致死骨髓抑制 FATAL', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_drug_interaction',
      {
        scannedDrugs: [{ brandName: '秋水仙碱' }, { brandName: '克拉霉素' }],
      }
    );
    expect(parsed.highestRisk).toBe('FATAL');
  });

  it('左氧氟沙星 + 铝碳酸镁(达喜)：触发金属螯合失效 HIGH', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_drug_interaction',
      {
        scannedDrugs: [{ brandName: '左氧氟沙星' }, { brandName: '达喜' }],
      }
    );
    expect(parsed.highestRisk).toBe('HIGH');
  });

  it('蒙脱石散 + 氨氯地平：触发吸附降效 HIGH', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_drug_interaction',
      {
        scannedDrugs: [{ brandName: '蒙脱石散' }, { brandName: '氨氯地平' }],
      }
    );
    expect(parsed.highestRisk).toBe('HIGH');
  });
});

describe('6. MCP Tool 3: check_food_drug_interaction（食药跨界冲突）', () => {
  it('鲜榨西柚汁 × 在服氨氯地平：触发 FATAL CYP3A4 阻断红灯', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      conflicts: Array<{ citation: string }>;
    }>('check_food_drug_interaction', {
      foodTitle: '鲜榨红西柚气泡饮',
      foodIngredients: ['碳酸水', '红西柚', '果葡糖浆'],
      activeMedications: [{ brandName: '络活喜' }],
    });
    expect(parsed.highestRisk).toBe('FATAL');
    expect(parsed.conflicts[0].citation).toBe('临床食药交互 · FDI-001');
  });

  it('含醇蛋黄派 × 在服头孢克肟：触发 FATAL 双硫仑跨界红灯', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_food_drug_interaction',
      {
        foodTitle: '法式夹心蛋黄派',
        foodIngredients: ['小麦粉', '食用酒精'],
        activeMedications: [{ brandName: '头孢克肟分散片' }],
      }
    );
    expect(parsed.highestRisk).toBe('FATAL');
  });

  it('低钠高钾盐 × 在服螺内酯：触发 FATAL 高血钾警报', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_food_drug_interaction',
      {
        foodTitle: '家用低钠盐',
        foodIngredients: ['低钠盐'],
        activeMedications: [{ brandName: '螺内酯' }],
      }
    );
    expect(parsed.highestRisk).toBe('FATAL');
  });

  it('纳豆/菠菜 × 在服华法林：触发 HIGH 抗凝拮抗警报', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_food_drug_interaction',
      {
        foodTitle: '日式纳豆拌菠菜',
        foodIngredients: ['纳豆', '菠菜'],
        activeMedications: [{ brandName: '华法林' }],
      }
    );
    expect(parsed.highestRisk).toBe('HIGH');
  });

  it('牛奶 × 在服左氧氟沙星：触发 HIGH 钙螯合警报', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_food_drug_interaction',
      {
        foodTitle: '全脂纯牛奶',
        foodIngredients: ['牛奶蛋白'],
        activeMedications: [{ brandName: '左氧氟沙星' }],
      }
    );
    expect(parsed.highestRisk).toBe('HIGH');
  });

  it('甘草话梅 × 在服地高辛：触发 FATAL 洋地黄中毒风险', async () => {
    const { parsed } = await callMediKagamiMcpTool<{ highestRisk: string }>(
      'check_food_drug_interaction',
      {
        foodTitle: '甘草话梅',
        foodIngredients: ['甘草话梅'],
        activeMedications: [{ brandName: '地高辛' }],
      }
    );
    expect(parsed.highestRisk).toBe('FATAL');
  });

  it('纯燕麦奶 × 在服氨氯地平：无食药冲突，判定 SAFE', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      conflictsCount: number;
    }>('check_food_drug_interaction', {
      foodTitle: '有机纯燕麦奶',
      foodIngredients: ['饮用水', '有机燕麦', '碳酸钙'],
      activeMedications: [{ brandName: '苯磺酸氨氯地平片' }],
    });
    expect(parsed.highestRisk).toBe('SAFE');
    expect(parsed.conflictsCount).toBe(0);
  });
});

describe('7. MCP Tool 4 & 5: calc_nutrition_nrv 与 export_med_schedule_ics', () => {
  it('糖尿病爷爷（糖限 12g）喝 39.2g 西柚饮准确算出 327% HIGH', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      metrics: Array<{ label: string; percent: number }>;
    }>('calc_nutrition_nrv', {
      servingLabel: '每瓶 480mL',
      sugarG: 39.2,
      sodiumMg: 96,
      fatG: 0,
      energyKj: 790,
      dailySugarLimitG: 12,
      dailySodiumLimitMg: 1500,
    });
    expect(parsed.highestRisk).toBe('HIGH');
    expect(parsed.metrics.find((m) => m.label === '游离糖')?.percent).toBe(327);
  });

  it('健康年轻人喝纯燕麦奶准确算出 SAFE（糖占比 13%）', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      highestRisk: string;
      metrics: Array<{ label: string; percent: number }>;
    }>('calc_nutrition_nrv', {
      servingLabel: '每盒 250mL',
      sugarG: 3.2,
      sodiumMg: 95,
      fatG: 3.5,
      energyKj: 465,
      dailySugarLimitG: 25,
      dailySodiumLimitMg: 2000,
    });
    expect(parsed.highestRisk).toBe('SAFE');
    expect(parsed.metrics.find((m) => m.label === '游离糖')?.percent).toBe(13);
  });

  it('export_med_schedule_ics 输出合法 RFC 5545 日历文本', async () => {
    const { parsed } = await callMediKagamiMcpTool<{
      filename: string;
      icsContent: string;
    }>('export_med_schedule_ics', {
      medTitle: '苯磺酸氨氯地平片',
      profileName: '慢病爷爷',
      days: 7,
      note: '晨起温水送服，严禁西柚汁',
    });
    expect(parsed.filename).toContain('medikagami-慢病爷爷');
    expect(parsed.icsContent).toContain('BEGIN:VCALENDAR');
    expect(parsed.icsContent).toContain('RRULE:FREQ=DAILY;COUNT=7');
    expect(parsed.icsContent).toContain('END:VCALENDAR');
  });
});

describe('8. 安全护栏与 /api/mcp Streamable HTTP 端点端到端验证', () => {
  it('120 急症关键词硬拦截生效并绕过常规 AI 分析', () => {
    expect(detectEmergencyCrisis('不小心一次吃了半瓶安眠药')).toBe(true);
    const res = analyzeCustomTextInput(
      '一次吃了半瓶安眠药且呼吸困难',
      'drug',
      DEFAULT_FAMILY_PROFILES[1]
    );
    expect(res.emergencyIntercept?.triggered).toBe(true);
    expect(res.emergencyIntercept?.hotline).toBe('120');
    expect(res.overallRisk).toBe('FATAL');
  });

  it('GET /api/mcp 返回服务自检元数据与 5 大工具清单', async () => {
    const req = new Request('http://localhost:3088/api/mcp', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const res = await mcpGet(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      tools: string[];
      resources: string[];
      knowledgeBaseStats: { totalStructuredEntries: number };
    };
    expect(body.tools).toHaveLength(5);
    expect(body.resources).toHaveLength(3);
    expect(body.knowledgeBaseStats.totalStructuredEntries).toBeGreaterThanOrEqual(300);
  });

  it('POST /api/mcp 响应标准 JSON-RPC 2.0 tools/list 与 tools/call 请求', async () => {
    const listReq = new Request('http://localhost:3088/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      }),
    });
    const listRes = await mcpPost(listReq);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      jsonrpc: string;
      result: { tools: Array<{ name: string }> };
    };
    expect(listJson.jsonrpc).toBe('2.0');
    expect(listJson.result.tools).toHaveLength(5);

    const callReq = new Request('http://localhost:3088/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'check_food_drug_interaction',
          arguments: {
            foodTitle: '西柚气泡水',
            foodIngredients: ['西柚浓缩汁'],
            activeMedications: [{ brandName: '苯磺酸氨氯地平片' }],
          },
        },
      }),
    });
    const callRes = await mcpPost(callReq);
    expect(callRes.status).toBe(200);
    const callJson = (await callRes.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const inner = JSON.parse(callJson.result.content[0].text) as {
      highestRisk: string;
    };
    expect(inner.highestRisk).toBe('FATAL');
  });
});
