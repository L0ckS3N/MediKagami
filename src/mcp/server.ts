import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  DRUG_CONFLICT_DB,
  FOOD_DRUG_INTERACTION_DB,
  GB2760_ADDITIVES_DB,
  KNOWLEDGE_BASE_STATS,
} from '@/data/knowledge-base';
import {
  calculateNutritionNrv,
  evaluateDrugInteractions,
  evaluateFoodDrugInteractions,
  evaluateGb2760Additives,
} from '@/lib/deterministic-engine';
import { getHybridRagEngine } from '@/lib/rag-engine';
import { buildMedicationIcs } from '@/lib/utils';

export const MAX_MCP_REQUEST_BODY_BYTES = 64 * 1024;

/**
 * 创建标准 MediKagami MCP Server 实例（遵循 Model Context Protocol 规范）
 *
 * - 5 个确定性安全工具 (Tools)
 * - 3 个权威国标/药典只读数据源 (Resources)
 * - 1 个结构化家庭安全审查提示模板 (Prompt)
 *
 * 内存占用极低，支持双通道挂载：
 * 1) 应用内部：InMemoryTransport（零子进程开销，100% 兼容 2C4G 与 Serverless）
 * 2) 外部核验：/api/mcp Streamable HTTP 端点（支持 MCP Inspector / Cursor 直连）
 */
export function createMediKagamiMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: 'medikagami-safety-mcp',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
    }
  );

  // =========================================================================
  // Tool 1: query_gb2760_additive (国标添加剂红绿灯分级 + 混合 RAG 溯源)
  // =========================================================================
  server.registerTool(
    'query_gb2760_additive',
    {
      title: 'GB 2760-2024 食品添加剂与过敏原核验',
      description:
        '对食品配料列表进行成分别名归一化、GB 2760-2024 新国标分级（含脱氢乙酸钠烘焙禁令）与家庭成员致敏原硬拦截，同时返回混合 RAG 权威条款。',
      inputSchema: {
        items: z
          .array(z.string().trim().min(1).max(80))
          .min(1)
          .max(48)
          .describe('提取到的食品配料/添加剂名称列表，如 ["脱氢乙酸钠", "安赛蜜", "花生酱"]'),
        profileConditions: z
          .array(z.string().max(64))
          .max(16)
          .optional()
          .describe('家庭成员健康/慢病标签，如 ["高血压", "2型糖尿病", "儿童"]'),
        profileAllergens: z
          .array(z.string().max(64))
          .max(16)
          .optional()
          .describe('家庭成员致敏原列表，如 ["花生蛋白", "食用酒精"]'),
        profileName: z.string().max(60).optional().describe('家庭成员称呼'),
        itemTitle: z.string().max(120).optional().describe('食品或样本名称'),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    async ({ items, profileConditions, profileAllergens, profileName, itemTitle }) => {
      const evaluated = evaluateGb2760Additives({
        items,
        profileConditions,
        profileAllergens,
        profileName,
        itemTitle,
      });

      const rag = getHybridRagEngine();
      const ragSupplemental = items
        .slice(0, 6)
        .map((q) => rag.search(q, { topK: 1, categories: ['additive', 'nutrition_guideline'] }))
        .filter((res) => !res.rejectedLowConfidence && res.hits.length > 0)
        .map((res) => ({
          query: res.query,
          normalizedQuery: res.normalizedQuery,
          code: res.hits[0].doc.code,
          rrfScore: res.hits[0].rrfScore,
          excerpt: res.hits[0].doc.excerpt,
        }));

      const payload = {
        standard: 'GB 2760-2024 / GB 7718',
        highestRisk: evaluated.highestRisk,
        deterministicOverride: evaluated.deterministicOverride,
        analyzedCount: evaluated.ingredients.length,
        ingredients: evaluated.ingredients.map((i) => ({
          input: i.name,
          canonical: i.normalizedName,
          category: i.category,
          riskLevel: i.riskLevel,
          reason: i.shortReason,
          citationCode: i.ragRef?.code ?? null,
          newStandard2024: Boolean(i.ragRef?.newStandard2024),
          ragRef: i.ragRef,
        })),
        allergenConflictsCount: evaluated.allergenConflicts.length,
        allergenConflicts: evaluated.allergenConflicts,
        ragRefs: evaluated.ragRefs,
        ragEvidence: ragSupplemental,
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }
  );

  // =========================================================================
  // Tool 2: check_drug_interaction (多药同服活性成分碰撞 + 家庭小药箱增量扫雷)
  // =========================================================================
  server.registerTool(
    'check_drug_interaction',
    {
      title: '多药同服成分叠加与禁忌碰撞检测',
      description:
        '自动将 52 种常见居家 OTC/慢病药商品名拆解为标准活性成分，执行多药交叉与家庭小药箱增量扫雷，硬性拦截对乙酰氨基酚叠加、双硫仑反应、氯吡格雷×奥美拉唑等致命冲突。',
      inputSchema: {
        scannedDrugs: z
          .array(
            z.object({
              brandName: z
                .string()
                .trim()
                .min(1)
                .max(80)
                .describe('药品商品名或通用名，如 "999感冒灵颗粒"'),
              activeIngredients: z
                .array(z.string().max(64))
                .max(12)
                .optional()
                .describe('可选已知活性成分，省略时自动查 52 种药典目录拆解'),
            })
          )
          .min(1)
          .max(24)
          .describe('本次准备服用或新购的药品列表'),
        cabinetDrugs: z
          .array(
            z.object({
              brandName: z.string().trim().min(1).max(80),
              activeIngredients: z.array(z.string().max(64)).max(12).optional(),
            })
          )
          .max(24)
          .optional()
          .describe('家庭成员小药箱当前在服常备药列表（增量扫雷）'),
        profileAge: z
          .number()
          .finite()
          .min(0)
          .max(130)
          .optional()
          .describe('家庭成员年龄（用于儿童/未成年人禁用药如左氧氟沙星、阿司匹林核验）'),
        profileConditions: z
          .array(z.string().max(64))
          .max(16)
          .optional()
          .describe('家庭成员健康/慢病标签（用于孕妇、高血压、痛风等群体用药禁忌核验）'),
        profileName: z.string().max(60).optional().describe('家庭成员称呼'),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    async ({
      scannedDrugs,
      cabinetDrugs,
      profileAge,
      profileConditions,
      profileName,
    }) => {
      const evaluated = evaluateDrugInteractions({
        scannedDrugs,
        cabinetDrugs,
        profileAge,
        profileConditions,
        profileName,
      });
      const payload = {
        highestRisk: evaluated.highestRisk,
        deterministicOverride: evaluated.deterministicOverride,
        conflictsCount: evaluated.conflicts.length,
        evaluatedDrugs: evaluated.evaluatedDrugs,
        conflicts: evaluated.conflicts.map((c) => ({
          id: c.id,
          type: c.type,
          severity: c.severity,
          sourceNode: c.sourceNode,
          targetNode: c.targetNode,
          sharedOrTriggerIngredient: c.sharedOrTriggerIngredient,
          pair: `${c.sourceNode} ✕ ${c.targetNode}`,
          trigger: c.sharedOrTriggerIngredient,
          headline: c.headline,
          mechanism: c.mechanism,
          actionAdvice: c.actionAdvice,
          citation: c.ragRef.code,
          ragRef: c.ragRef,
        })),
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }
  );

  // =========================================================================
  // Tool 3: check_food_drug_interaction (食药跨界冲突检测核心创新工具)
  // =========================================================================
  server.registerTool(
    'check_food_drug_interaction',
    {
      title: '食药跨界冲突预警检测',
      description:
        '交叉核验待食用的食品/饮品成分与家庭成员小药箱当前在服药物，精准拦截西柚汁×氨氯地平/辛伐他汀、含醇蛋黄派×头孢/甲硝唑、低钠高钾盐×螺内酯、牛奶×左氧氟沙星等 36 组临床食药冲突。',
      inputSchema: {
        foodTitle: z.string().max(120).optional().describe('食品/饮品名称'),
        foodIngredients: z
          .array(z.string().trim().min(1).max(80))
          .min(1)
          .max(48)
          .describe('食品配料或食材关键词列表，如 ["西柚浓缩汁", "食用酒精"]'),
        activeMedications: z
          .array(
            z.object({
              brandName: z
                .string()
                .trim()
                .min(1)
                .max(80)
                .describe('在服药品名，如 "苯磺酸氨氯地平片"'),
              activeIngredients: z.array(z.string().max(64)).max(12).optional(),
            })
          )
          .min(1)
          .max(24)
          .describe('家庭成员小药箱当前在服药物'),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    async ({ foodTitle, foodIngredients, activeMedications }) => {
      const evaluated = evaluateFoodDrugInteractions({
        foodTitle,
        foodIngredients,
        activeMedications,
      });

      const payload = {
        highestRisk: evaluated.highestRisk,
        deterministicOverride: evaluated.deterministicOverride,
        conflictsCount: evaluated.conflicts.length,
        conflicts: evaluated.conflicts.map((c) => ({
          id: c.id,
          type: c.type,
          severity: c.severity,
          sourceNode: c.sourceNode,
          targetNode: c.targetNode,
          foodNode: c.sourceNode,
          drugNode: c.targetNode,
          sharedOrTriggerIngredient: c.sharedOrTriggerIngredient,
          trigger: c.sharedOrTriggerIngredient,
          headline: c.headline,
          mechanism: c.mechanism,
          actionAdvice: c.actionAdvice,
          citation: c.ragRef.code,
          ragRef: c.ragRef,
        })),
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }
  );

  // =========================================================================
  // Tool 4: calc_nutrition_nrv (按家庭成员红线精确核算营养 NRV%)
  // =========================================================================
  server.registerTool(
    'calc_nutrition_nrv',
    {
      title: '个性化营养 NRV% 精确核算',
      description:
        '结合家庭成员（控糖减脂/高血压糖尿病长辈/儿童）的每日营养红线，确定性精确计算游离糖、钠、总脂肪与能量占每日上限百分比，杜绝大模型算术幻觉。',
      inputSchema: {
        servingLabel: z.string().max(80).default('每份').describe('计量基准，如 "每瓶 480mL"'),
        sugarG: z.number().finite().min(0).max(5000).describe('游离糖/总糖（g）'),
        sodiumMg: z.number().finite().min(0).max(200000).describe('钠含量（mg）'),
        fatG: z.number().finite().min(0).max(5000).describe('脂肪（g）'),
        energyKj: z.number().finite().min(0).max(200000).describe('能量（kJ）'),
        dailySugarLimitG: z.number().finite().positive().max(1000).default(25).describe('每日糖上限（g）'),
        dailySodiumLimitMg: z.number().finite().positive().max(50000).default(2000).describe('每日钠上限（mg）'),
        dailyFatLimitG: z.number().finite().positive().max(1000).default(55).describe('每日脂肪上限（g）'),
        dailyEnergyLimitKj: z.number().finite().positive().max(100000).default(7500).describe('每日能量上限（kJ）'),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    async (args) => {
      const evaluated = calculateNutritionNrv({
        nutrition: {
          servingLabel: args.servingLabel,
          sugarG: args.sugarG,
          sodiumMg: args.sodiumMg,
          fatG: args.fatG,
          energyKj: args.energyKj,
          proteinG: 0,
          carbG: args.sugarG,
        },
        dailyLimits: {
          sugarGrams: args.dailySugarLimitG,
          sodiumMg: args.dailySodiumLimitMg,
          fatGrams: args.dailyFatLimitG,
          energyKj: args.dailyEnergyLimitKj,
        },
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                servingLabel: args.servingLabel,
                highestRisk: evaluated.highestRisk,
                metrics: evaluated.metrics,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // =========================================================================
  // Tool 5: export_med_schedule_ics (生成 RFC 5545 手机服药提醒日历)
  // =========================================================================
  server.registerTool(
    'export_med_schedule_ics',
    {
      title: '生成标准手机服药提醒日历 (.ics)',
      description:
        '依据成员名称、药名、每日服药时刻与安全避忌提示，确定性生成可一键导入 iOS / Android / 鸿蒙日历的 RFC 5545 .ics 文本。',
      inputSchema: {
        medTitle: z.string().trim().min(1).max(120).describe('药品或提醒主题'),
        profileName: z.string().trim().min(1).max(60).describe('家庭成员姓名/称呼'),
        times: z
          .array(z.string().regex(/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/))
          .max(6)
          .optional()
          .describe('每日提醒时间 HHMMSS 列表（最多 6 个），默认 ["083000", "193000"]'),
        days: z.number().int().min(1).max(30).default(7).describe('持续天数（1~30）'),
        note: z.string().max(400).default('请按说明书核对剂量并避开冲突饮食').describe('服药忌口与核对提醒'),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: false,
      },
    },
    async ({ medTitle, profileName, times, days, note }) => {
      const resolvedTimes = times && times.length > 0 ? times : ['083000', '193000'];
      const icsContent = buildMedicationIcs({
        medTitle,
        profileName,
        times: resolvedTimes,
        days,
        note,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                filename: `medikagami-${profileName}-服药提醒.ics`,
                mimeType: 'text/calendar;charset=utf-8',
                days,
                times: resolvedTimes,
                icsContent,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // =========================================================================
  // 3 个只读权威知识库 Resources（在 MCP Inspector Resources 面板全量可查）
  // =========================================================================
  server.registerResource(
    'gb2760-2024-additives',
    'medikagami://standards/gb2760-2024',
    {
      title: 'GB 2760-2024 食品添加剂与过敏原国标库',
      description: `收录 ${GB2760_ADDITIVES_DB.length} 条高频食品添加剂、甜味剂、防腐剂、致敏原及 2025 实施新国标条款。`,
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              stats: KNOWLEDGE_BASE_STATS,
              items: GB2760_ADDITIVES_DB,
            },
            null,
            2
          ),
        },
      ],
    })
  );

  server.registerResource(
    'pharmacopoeia-drug-conflicts',
    'medikagami://pharmacopoeia/drug-conflicts',
    {
      title: '常见居家 OTC 与慢病药品冲突禁忌库',
      description: `收录 ${DRUG_CONFLICT_DB.length} 组高危/致命多药碰撞与成分叠加禁忌规则。`,
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(DRUG_CONFLICT_DB, null, 2),
        },
      ],
    })
  );

  server.registerResource(
    'clinical-food-drug-interactions',
    'medikagami://clinical/food-drug-interactions',
    {
      title: '临床食药跨界冲突规则库',
      description: `收录 ${FOOD_DRUG_INTERACTION_DB.length} 组日常饮食 × 在服慢病药物跨界相互作用红线。`,
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(FOOD_DRUG_INTERACTION_DB, null, 2),
        },
      ],
    })
  );

  // =========================================================================
  // 1 个标准 MCP Prompt 模板
  // =========================================================================
  server.registerPrompt(
    'family-safety-audit',
    {
      title: '家庭食药安全跨界审查工作流 Prompt',
      description: '引导 AI Agent 严格依次调用 MediKagami 确定性 MCP 工具并禁止覆盖红灯警告',
      argsSchema: {
        profileSummary: z.string().max(1000).describe('家庭成员健康画像与在服小药箱摘要'),
        scannedContent: z.string().max(2000).describe('扫描得到的配料表或药盒信息'),
      },
    },
    async ({ profileSummary, scannedContent }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              '你是「食药明鉴 · MediKagami」临床食药安全审查 Agent。',
              `家庭成员画像：${profileSummary}`,
              `待审食药内容：${scannedContent}`,
              '执行铁律：1）必须先调用 query_gb2760_additive / check_drug_interaction / check_food_drug_interaction / calc_nutrition_nrv 对应确定性 MCP 工具；2）若任一工具返回 FATAL 或 HIGH 且 deterministicOverride=true，严禁给出宽松误判，必须置顶红色禁服警示并附带国标/药典引用编号；3）末尾固定声明“非执业医师诊断，仅供参考”。',
            ].join('\n'),
          },
        },
      ],
    })
  );

  return server;
}
