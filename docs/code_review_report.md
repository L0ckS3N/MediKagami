# 食药明鉴 · MediKagami 全仓二次深度代码审查报告

> **审查日期**：2026-12-24  
> **目标仓库**：`e:\chuanzhibei\medilens-ai`（HEAD `0cd4d36`，含近期黑盒修复与端侧 WASM 向量 RAG 新增代码）  
> **基线验证**：`npm run typecheck` 通过、`npm run lint` 通过、`npm test`（9 个测试文件 / 102 个用例）全部通过。  
> **修复进度（2026-12-25 更新）**：**Batch A（13/13）、Batch B（12/12）与 Batch C（15/15）已全部完成（P0 5/5 + P1 14/14 + P2 15/15 + P3 6/6，累计 40/40 项全部清零）**；已重建 395 条知识库离线向量矩阵与版本清单（`corpusDigest: faa97289`），并刷新 [benchmark-report.md](file:///e:/chuanzhibei/medilens-ai/docs/benchmark-report.md)；`npm run typecheck`、`npm run lint`（0 错误 0 警告）、`npm test`（**14 个测试文件 / 214 个用例**，含 [p0-security-and-clinical.test.ts](file:///e:/chuanzhibei/medilens-ai/src/__tests__/p0-security-and-clinical.test.ts) 58 例、[batch-a-security-and-clinical.test.ts](file:///e:/chuanzhibei/medilens-ai/src/__tests__/batch-a-security-and-clinical.test.ts) 17 例、[batch-a-stream-quota.test.ts](file:///e:/chuanzhibei/medilens-ai/src/__tests__/batch-a-stream-quota.test.ts) 4 例、[batch-b-workbench-and-privacy.test.ts](file:///e:/chuanzhibei/medilens-ai/src/__tests__/batch-b-workbench-and-privacy.test.ts) 14 例、[batch-c-final-polish.test.ts](file:///e:/chuanzhibei/medilens-ai/src/__tests__/batch-c-final-polish.test.ts) 13 例与 [local-vector-rag.test.ts](file:///e:/chuanzhibei/medilens-ai/src/__tests__/local-vector-rag.test.ts) 11 例）及 `npm run benchmark` 全部通过。

## 审查结论概览

前次审查（2026-12-15 的 15 项缺陷）与 12-22 黑盒测试的绝大多数问题已实质修复（标准 MCP 入参对齐与 Stage 3/5 贯通、BYOK 彻底移除、`next/font/google` 自托管、Dexie v4 按 `ownerId` 隔离、涂抹弹窗真取消上传、Docker 时区与权限、自定义 404 等均已落地）。

本次对全部后端 API、安全网关、MCP/RAG、确定性/餐食引擎、工作台前端、首页动效与 12-24 新增端侧 WASM 向量模块进行了穿透式复审，共确认 **40 项经源码与运行/SDK 验证的缺陷**：

| 严重级别 | 数量 | 修复状态 | 核心风险领域 |
| :--- | :---: | :---: | :--- |
| **P0（严重阻断）** | **5** | ✅ **5/5 已修复** | `imageDataUrl` 服务端 SSRF/OOM、食药跨界别名大面积漏检、内置海鲜/牛奶等过敏原漏检、急症 120 漏拦、多药同类叠加/人群禁忌缺失 |
| **P1（高危缺陷）** | **14** | ✅ **14/14 已修复（Batch A + B 全部清零）** | ~~`/api/mcp` 免鉴权 DoS~~、~~Prompt 注入突破隔离标签~~、~~伪造 `clientVectorHints` 污染可信引用~~、~~`ai@7.1.5` 吞错与额度白嫖~~、~~限流器绕过/连坐~~、~~切号隐私竞态~~、~~上传历史双写~~、~~新建核验按钮锁死~~、~~追问第 8 轮必 400~~、~~`RichText` 截断小数~~、~~否定词误报~~、~~餐食解析丢菜/错标过敏原~~、~~嵌套弹窗焦点死锁~~、~~Reduced-Motion 水合崩溃~~ |
| **P2（中危缺陷）** | **15** | ✅ **15/15 已修复（全部清零）** | ~~端侧 WASM 向量加载死锁与缓存策略~~、~~`toPng` 触发 200+ 次无缓存字体请求~~、~~份量缩放与旧 AI 解读矛盾~~、~~认证/Cookie/CSRF 与演示账号隔离~~、~~`/api/chat` 硬锁与 `/api/mcp` SSE 生命周期~~、~~SQLite 事务与 Schema 边界~~、~~摄像头/涂抹黑图隐患~~、~~追问断流与拍图假 `60/100`~~、~~`FamilyDrawer` 上限与并发覆写~~、~~药品商品名矩阵高亮与 RAG 词边界防御~~、~~餐食宏量最大余数法与量词换算~~、~~ICS 75 字节折行合规~~、~~健身碗虾仁图文致敏对齐~~、~~评测脚本公平化与报告刷新~~、~~首页 1024px 视口与无障碍缺陷~~ |
| **P3（低危与规范）** | **6** | ✅ **6/6 已修复（全部清零）** | ~~配置向导/文档同步~~、~~人群与药模式文案微渗漏与数据修正~~、~~静态向量 CDN 分流与死代码清理~~、~~移动端悬浮提示与多端打卡同步边角~~、~~后台 Embedding `abortSignal`/配额预占/轻量探活~~、~~弹窗订阅粒度与 ARIA 细节~~ |

---

## 一、P0 — 严重缺陷（安全漏洞 / 核心临床漏检）✅ 全部已修复

### ✅ [P0-1] `imageDataUrl` 未校验 Data URL 格式，存在服务端 SSRF 与大文件 OOM DoS（已修复）
- **涉及位置**：[analyze/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/analyze/route.ts#L103)、[vision-extractor.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/vision-extractor.ts#L376-L382)
- **根因与实证**：
  - `AnalyzeRequestSchema` 仅校验 `imageDataUrl: z.string().max(1_600_000).optional()`，未限制必须为 `data:image/...;base64,`。
  - `extractPackagingFromImage` 直接将其传入 Vercel AI SDK `generateText({ messages: [{ content: [{ type: 'image', image: params.imageDataUrl }] }] })`。
  - 核查已安装的 `ai@7.1.5` + `@ai-sdk/provider-utils`：`validateDownloadUrl` 允许 `http:` / `https:` URL 且**不做 DNS 解析校验**；对任何远程/内网 URL，Node.js 服务端会通过 `downloadAssets()` 发起服务端 GET 请求并缓冲下载，且存在 2 次重试循环。
- **影响**：任何已登录用户（含 1 秒一键登录的演示账号）均可借 `/api/analyze` 探测内网/容器服务或指向超大响应体打爆 2C4G 容器内存，并通过 `quality_reject.rejection.reason` 回显上游错误信息。
- **修复建议**：在 `AnalyzeRequestSchema` 与 `extractPackagingFromImage` 双向强制校验 `/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/`，并在服务端解码为 `Uint8Array` 以 `{ type: 'file', data, mediaType }` 传入 AI SDK，彻底关闭 SDK URL 下载路径。
- **修复落地（2026-12-24）**：已在 [vision-extractor.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/vision-extractor.ts#L22-L95)、[analyze/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/analyze/route.ts#L106-L113) 与 [agent-orchestrator.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/agent-orchestrator.ts#L397-L421) 实现 `parseImageDataUrl` / `isValidImageDataUrl` 强校验与 `Uint8Array` 二进制解码直传 `{ type: 'file', data, mediaType }`，并通过 [p0-security-and-clinical.test.ts](file:///e:/chuanzhibei/medilens-ai/src/__tests__/p0-security-and-clinical.test.ts) 验证。

### ✅ [P0-2] `evaluateFoodDrugInteractions` 绕过国标别名表，食药跨界冲突大面积漏检（已修复）
- **涉及位置**：[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L686-L705)、[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L1539-L1595)、[kb-food-drug-and-profiles.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-food-drug-and-profiles.ts#L163-L274)
- **根因与实证**：
  - `evaluateFoodDrugInteractions` 仅通过 `INGREDIENT_ALIAS_MAP` 归一化食材，完全未复用 `GB2760_ADDITIVES_DB` 的别名映射（而 `mcpTrace` 日志中却打印了经过国标库归一化的名称）。
  - `INGREDIENT_ALIAS_MAP` 遗漏了绝大多数高频日常食材词：
    - `食用酒精` 缺 `啤酒 / 红酒 / 黄酒 / 白酒 / 朗姆酒 / 米酒`（`红酒` 在添加剂库中还被单向归到了 `高酪胺发酵食品`）；
    - `牛奶蛋白`、`高钾食材`、`大豆蛋白` 几乎全缺别名（`牛奶 / 生牛乳 / 酸奶 / 香蕉 / 紫菜 / 海带 / 椰子水 / 豆浆 / 豆腐`）；
    - `高维生素K蔬菜` 缺 `西兰花 / 羽衣甘蓝 / 动物肝脏`；`甘草` 缺 `甘草片 / 甘草茶`；`咖啡因` 缺 `咖啡 / 拿铁 / 美式`。
- **实测漏检案例**：`['啤酒']` 或 `['朗姆酒']` + 头孢克肟、`['生牛乳']` + 左氧氟沙星、`['纯牛奶']`/`['无糖豆浆']` + 优甲乐、`['香蕉']`/`['紫菜']` + 螺内酯、`['甘草片']` + 地高辛、`['西兰花']` + 华法林，**全部返回 `SAFE`（0 冲突）**。基准用例 `DRUG-10` 因手动同时塞入 `'牛奶蛋白'` 掩盖了此缺陷。
- **修复建议**：抽取统一的食材多标签归一化器，同时融合 `INGREDIENT_ALIAS_MAP` 与 `GB2760_ADDITIVES_DB`（允许一条食材映射到多个规范触发标签，如 `红酒 → [食用酒精, 高酪胺发酵食品]`），补全全部酒类、乳制品、豆制品、高钾、高维 K 与咖啡/甘草别名。
- **修复落地（2026-12-24）**：已在 [deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L365-L424) 新增多标签归一化器 `resolveIngredientCanonicalTags`，在 [kb-food-drug-and-profiles.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-food-drug-and-profiles.ts#L163-L390) 与 [kb-additives.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-additives.ts#L1400-L1620) 补全全部日常食材别名及防误伤规则，并接入 `evaluateFoodDrugInteractions` 与成分矩阵高亮，上述实测漏检用例已全部回归通过。

### ✅ [P0-3] 内置过敏原选项（海鲜/牛奶）与常见致敏原（小麦/大豆/酒精/阿莫西林）漏检（已修复）
- **涉及位置**：[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L479)、[kb-additives.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-additives.ts#L925)、[kb-additives.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-additives.ts#L1383-L1548)、[FamilyDrawer.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/FamilyDrawer.tsx#L69)
- **根因与实证**：
  1. `甲壳类海鲜` 的别名 `['虾', '蟹', ...]` 为单字，而 `deterministic-engine.ts:479` 要求 `aLower.length >= 2` 才子串匹配，导致内置「海鲜」过敏原对 `虾仁 / 大虾 / 螃蟹 / 鱼虾`（含 `meal-engine.ts` 自己生成的 `'鱼虾'`）全部漏检报 `SAFE`。
  2. `kb-additives.ts:1548` 将 **`全麦粉`** 与 **`糙米`** 误放入 **`燕麦`** 别名列表：小麦过敏者吃 `全麦粉 / 全麦吐司` 报 `SAFE`，燕麦过敏者吃 `糙米` 却误报 `FATAL`。
  3. `酪蛋白酸钠`（其自身说明写明“乳蛋白过敏者禁止食用”）、`酸奶`、`炼乳` 未关联到 `牛奶蛋白`；`大豆蛋白` 漏 `豆浆 / 豆腐`；儿童默认 `食用酒精` 过敏漏 `啤酒 / 红酒 / 黄酒`。
  4. 药品模式下 `expandDrugBrandToActives('阿莫西林')` 输出 `['青霉素类']`，用户登记自定义过敏原 `'阿莫西林'` 时扫描 `阿莫西林` 报 `SAFE`。
- **修复建议**：补齐 2 字以上海鲜别名（`虾仁 / 大虾 / 鲜虾 / 螃蟹 / 鱼虾` 等）并允许 `虾/蟹` 安全致敏匹配；将 `全麦粉` 迁回 `小麦麸质`、`糙米` 独立条目；为衍生物添加剂（`酪蛋白酸钠`、`溶菌酶`、`壳聚糖`、`炼乳`）增加 `allergenGroups` 显式关联；在药品模式同时保留原药名与药理类参与过敏原比对。
- **修复落地（2026-12-24）**：已补齐海鲜别名与安全 `虾/蟹` 匹配（排除 `蟹味菇/海鲜菇/鱼香`）、拆分 `全麦粉` 至 `小麦麸质` 并独立 `糙米` 条目、移除 `鸡蛋蛋白` 泛词 `'蛋白粉'`、为 `酪蛋白酸钠`/`炼乳`/`溶菌酶`/`壳聚糖` 接入 `allergenGroups`，并在药品模式同时以原药名与药理类比对 `profile.allergens`，全部用例回归通过。

### ✅ [P0-4] 急症 120 硬拦截关键词过窄，急性过量服药与窒息危象直接漏网（已修复）
- **涉及位置**：[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L210-L232)、[kb-food-drug-and-profiles.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-food-drug-and-profiles.ts#L348-L362)
- **根因与实证**：`detectEmergencyCrisis` 仅以 13 个窄字符串 `EMERGENCY_KEYWORDS` 作为触发入口；`ACUTE_CRISIS_MARKERS`（包含 `误服 / 整盒 / 过量 / 喘不上气 / 喘不过气 / 抽搐 / 晕倒了`）只用于反排除科普句式，无法独立触发拦截。
- **实测漏拦输入**：`"孩子吃了30片退烧药怎么办"`、`"儿童误服过量对乙酰氨基酚怎么处理"`、`"我吃了一整盒布洛芬"`、`"吃了一整板降压药"`、`"服药过量了怎么办"`、`"全身起疹子喘不上气"`、`"突发呼吸急促嘴唇发紫"` 全部返回 `false`。
- **修复建议**：将急性过量剂量模式（如 `过量` + 用药/服药上下文、`误服/误食` + 药品/数量、`\d+片|一整盒|整盒|一整板`）及气道/神经急症（`喘不上气|喘不过气|呼吸急促|嘴唇发紫|抽搐|晕倒`）纳入一级触发规则，继续保留纯科普提问放行逻辑。
- **修复落地（2026-12-24）**：已在 [kb-food-drug-and-profiles.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-food-drug-and-profiles.ts#L540-L575) 与 [deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L270-L355) 将上述过量剂量、误服与窒息/过敏/神经危象纳入一级触发规则，并保留纯科普提问及常规单次服药/食物表达放行。

### ✅ [P0-5] 多药同服缺失同类叠加与关键配伍、无群体用药禁忌检查、复方单片被截断（已修复）
- **涉及位置**：[kb-drugs.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-drugs.ts#L65-L575)、[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L107-L166)、[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L609-L684)
- **根因与实证**：
  1. `DRUG_CONFLICT_DB` 仅 2 条 `same_active_overlap` 规则（对乙酰氨基酚、氯苯那敏），同类重复叠加全漏：`芬必得+美林`（双布洛芬）、`络活喜+拜新同`（双地平）、`厄贝沙坦+缬沙坦`（双 ARB）、`依那普利+卡托普利`（双 ACEI）、`立普妥+舒降之`（双他汀）、`安定+思诺思`（双镇静安眠）均报 **`SAFE`（98/100）**。
  2. 缺失高危配伍：`华法林 × 双氯芬酸(扶他林)/塞来昔布(西乐葆)`、`ACEI/ARB × 双氯芬酸/塞来昔布`、`阿司匹林/氨氯地平 × 含醇藿香正气水` 均报 **`SAFE`**。
  3. 药品模式完全未核验人群禁忌：5 岁儿童扫 `左氧氟沙星`（<18 岁禁用）或 `阿司匹林`（瑞氏综合征风险）、孕妇扫 `布洛芬` / `左氧氟沙星`、服 `氯沙坦` 的高血压患者扫 `新康泰克`（伪麻黄碱）均报 **`SAFE`（98/100）**。
  4. `expandDrugBrandToActives` 仅取最长 1 个匹配项，导致常见复方单片丢成分（如 `缬沙坦氨氯地平片` 丢 `沙坦类(ARB)`，与 `依那普利` 同服漏报致命 ACEI+ARB 冲突）。
- **修复建议**：补齐同类活性成分通用叠加检测与缺失配伍规则；新增确定性人群用药禁忌表（儿童/孕妇/高血压等）；`expandDrugBrandToActives` 改为收集所有非重叠药典命中项。
- **修复落地（2026-12-24）**：已在 [kb-drugs.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-drugs.ts#L600-L1200) 补齐 35 条同类叠加/高危配伍规则与 25 条 `POPULATION_DRUG_CONTRAINDICATION_DB` 群体用药禁忌，在 [deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L110-L250) 改造 `expandDrugBrandToActives` / `resolveMedicationActives` 支持复方单片非重叠多匹配与通用同类叠加兜底，同步贯通至 [mcp/server.ts](file:///e:/chuanzhibei/medilens-ai/src/mcp/server.ts#L140-L185)、[agent-orchestrator.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/agent-orchestrator.ts#L897-L910) 与 [rag-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rag-engine.ts#L190-L220) 并重建离线向量矩阵。

---

## 二、P1 — 高危缺陷（安全绕过 / 隐私竞态 / 功能断裂 / 临床误判）

### ✅ [P1-1] 公网免鉴权 `/api/mcp` 无入参上限，单次请求可引发 CPU 阻塞或 OOM（已修复）
- **涉及位置**：[mcp/server.ts](file:///e:/chuanzhibei/medilens-ai/src/mcp/server.ts#L54-L360)、[api/mcp/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/mcp/route.ts#L13-L100)
- **根因**：`/api/mcp` 面向公网免登录开放（`CORS: *`），5 个工具的 Zod Schema 均无数组长度、字符串长度与数值上限。`export_med_schedule_ics` 可通过超大 `times × note` 瞬间耗尽内存；`query_gb2760_additive` 内层嵌套动态 `new RegExp` 与 `check_drug_interaction` $O(N^2)$ 循环可单请求锁死事件循环；`calc_nutrition_nrv` 传入 `1e308` 会溢出产生 `Infinity / null`。
- **修复建议**：为 5 个 MCP 工具补齐严格 `.max()` 数组/字符串/数值边界，并在 `WebStandardStreamableHTTPServerTransport` 或路由层限制请求体大小（如 `≤ 64 KB`）。
- **修复落地（2026-12-24）**：已为 5 个 MCP 工具与 `family-safety-audit` Prompt 补齐严格数组/字符串/有限数值与 `HHMMSS` 合法时间上限；在 [api/mcp/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/mcp/route.ts) 增加流式 64 KB 请求体硬拦截（超限返回 `413` + JSON-RPC 错误 + CORS，并补齐 `Mcp-Protocol-Version` 允许头）；同时将 `evaluateGb2760Additives` 过敏原元数据预编译移出内层循环。

### ✅ [P1-2] Prompt 注入突破 `<untrusted_user_input>` 隔离边界（已修复）
- **涉及位置**：[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L396-L900)、[agent-orchestrator.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/agent-orchestrator.ts#L170-L270)、[persona-guard.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/persona-guard.ts#L25-L41)
- **根因**：
  1. 未清洗的 `profile.allergens` 与 `extractedItems`（可来自图片 OCR）在命中自定义过敏原时被直接拼入 `RagReference.title` / `excerpt`，随后在 `buildAiSynthesisPrompt` 中注入到**可信区** `权威 RAG 依据：`（位于 `<untrusted_user_input>` 之外）。
  2. `wrapUntrustedUserData` 采用单次正则替换移除闭合标签，嵌套构造（如 `</untrusted_<untrusted_user_input>user_input>`）可在一次替换后还原出真实闭合标签逃逸隔离框。
- **修复建议**：生成自定义 `RagReference` 前先清洗/截断输入，且不将用户输入文本置入可信 `ragSummary`；`wrapUntrustedUserData` 改用不动点循环清除标签或将 `<`/`>` 转义为全角字符。
- **修复落地（2026-12-24）**：`wrapUntrustedUserData` 升级为不动点循环剥离隔离与控制标签并将残余 `<`/`>` 转义为全角字符；`deterministic-engine.ts` 生成自定义过敏原引用前执行清洗截断；`agent-orchestrator.ts` 新增 `formatTrustedRagSummary` 仅允许服务端静态知识库原文或固定法规模板进入可信 `权威 RAG 依据` 区，杜绝用户/OCR 自由文本越界。

### ✅ [P1-3] 客户端伪造 `clientVectorHints` 污染服务端可信检索与引用 + 无版本 `immutable` 向量缓存永不更新（已修复）
- **涉及位置**：[rag-vector-shared.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rag-vector-shared.ts#L130-L185)、[rag-vector-manifest.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rag-vector-manifest.ts)、[rag-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rag-engine.ts#L590-L760)、[api/chat/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/chat/route.ts#L255-L375)、[local-vector-rag.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/browser/local-vector-rag.ts#L150-L255)、[next.config.ts](file:///e:/chuanzhibei/medilens-ai/next.config.ts#L29-L55)
- **根因**：
  1. 客户端可向 `/api/analyze`、`/api/chat` 提交任意语料库 `doc.id`（在 `/rag/bge-small-zh-v1.5.meta.json` 中公开）并附 `score: 1.0`。在 `searchHybridAsync` 中 rank-0 向量权重（`1.15/61`）高于 BM25（`1.0/61`），可让纯噪声查询绕过 `rejectedLowConfidence`、强行向报告和 `/api/chat` 的「服务端可信检索」Prompt 块注入任意条款（实测噪声词可注入 `add-三聚氰胺`）；传入低于阈值或不存在的 ID 还会错误阻断服务端 `AI_EMBEDDING_MODEL` 回退并误标 `vectorUsed: true`。
  2. `next.config.ts` 给无内容哈希的 `/rag/bge-small-zh-v1.5.{meta.json,f32.bin}` 设了 1 年 `immutable` 缓存，且 `local-vector-rag.ts` 的 `loadRagMatrix` 从未校验 `meta.corpusDigest`，知识库一旦更新老浏览器将长期加载错位向量矩阵。
- **修复建议**：服务端先按阈值与真实语料集过滤 `clientVectorHints`；限制客户端提示仅用于重排或降权融合，绝不将其标注为「服务端可信检索」且在零词法命中时谨慎注入；给 `/rag/` 文件URL附加 `corpusDigest` 版本参数或改为短缓存+`corpusDigest` 校验自动刷新 Cache API。
- **修复落地（2026-12-24）**：`createVectorScorerFromHints` 强制按真实语料 `docId` 集合与 `minThreshold` 过滤（过滤为空返回 `null` 不阻断服务端回退）；`searchHybridAsync` 对 `browser-onnx` 外部提示启用词法锚定门控与降权融合（权重 `0.55 < 1.0 < 1.35`）并保留完整词法排名，纯噪声/无关查询伪造 `add-三聚氰胺` 被完全拦截；`/api/chat` 区分标注来源不再误标「服务端可信检索」；新增 [rag-vector-manifest.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rag-vector-manifest.ts) 由 [build-rag-vectors.mjs](file:///e:/chuanzhibei/medilens-ai/scripts/build-rag-vectors.mjs) 自动写入 `LOCAL_VECTOR_CORPUS_DIGEST`（`52c3af84`），端侧按 `/rag/*?v=<digest>` 拉取并校验 `meta.corpusDigest` 错配自动清缓存刷新，`next.config.ts` 按是否携带 `?v` 区分 `immutable` 与 `max-age=300, must-revalidate`。

### ✅ [P1-4] 首字前断连白嫖模型额度 + `ai@7.1.5` `textStream` 静默吞掉上游模型错误（已修复）
- **涉及位置**：[api/chat/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/chat/route.ts#L200-L470)、[api/analyze/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/analyze/route.ts#L245-L315)、[agent-orchestrator.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/agent-orchestrator.ts#L930-L1200)
- **根因**：
  1. 文本分析与追问仅在收到首个 `text-delta` 后才置 `streamedAiDelta = true`；客户端在发出请求至首字返回（TTFB）之间主动断连，服务端已向上游发起 `streamText`（及可选 Embedding API）计费调用，却通过 `releaseAiQuotaSlot` 全额退还了每日配额。
  2. 实查 `node_modules/ai/dist/index.js` 的 `toTextStream`：其仅转发 `part.type === "text-delta"`，**静默丢弃 `{ type: "error" }` 分片且不抛异常**。上游 401/429/500/超时在首字前不会触发 `catch`（无降级提示），在吐出 ≥1 字后静默截断却仍标 `runtimeMode: 'live-ai'`。
- **修复建议**：在发起 `streamText()` / Embedding 请求前通过 `onLlmDispatched` 锁定配额扣减；改用 `stream.fullStream` 显式处理 `text-delta` 与 `error` 分片并配置 `onError`。
- **修复落地（2026-12-24）**：已在 `/api/analyze`、`agent-orchestrator.ts` 与 `/api/chat` 接入 `onLlmDispatched` / `llmDispatched` 派发即锁额度机制（覆盖 `streamText` 与可选 API Embedding），并全面切换为 `fullStream` + `onError` 显式捕获 `error` / `abort` 分片；无论首字前或吐字后出错均清除截断残句并诚实降级 `demo-protection`，已由 [batch-a-stream-quota.test.ts](file:///e:/chuanzhibei/medilens-ai/src/__tests__/batch-a-stream-quota.test.ts) 验证。

### ✅ [P1-5] 限流器跨窗口误删、IP 头可伪造、默认 `'direct'` 全局连坐、`POST /api/profiles` 无限存储膨胀（已修复）
- **涉及位置**：[security-gateway.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/security-gateway.ts#L5-L145)、[api/chat/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/chat/route.ts#L100-L115)、[api/profiles/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/profiles/route.ts)、[profile-repo.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/profile-repo.ts#L150-L270)、[.env.example](file:///e:/chuanzhibei/medilens-ai/.env.example)
- **根因**：
  1. 所有限流桶共用同一 Map，超过 2000 桶清理时统一按**当前请求的 `windowMs`**（如 60 秒）淘汰所有键，1 分钟接口会将 5 分钟 `login:acct:*` 暴力破解锁与 10 分钟注册限流提前清掉。
  2. `TRUST_PROXY=true` 时 `x-real-ip` 优先级高于 `x-forwarded-for`，在仅维护 XFF 的反代后伪造 `X-Real-IP` 可绕过注册/登录/MCP/追问（`chat:${user.id}:${ip}`）限流；而默认未设 `TRUST_PROXY` 时全网用户共享 `'direct'`，单人即可触发全站 429 拒绝服务。
  3. `POST /api/profiles` 无限流且无单账号档案上限，可在共享演示号上灌入数千条档案拖垮 `/api/auth/demo` 与 `/api/auth/me`。
- **修复建议**：限流条目记录各自 `expiresAt` 与硬容量上限；`/api/chat` 仅按 `chat:${user.id}` 限流；默认优先取 XFF 最右可信跳或显式配置代理头，并在 `.env.example` 中说明 `TRUST_PROXY`；`upsertUserProfile` 限制单用户最多 12 个档案并对 `/api/profiles`、`/api/history`、`/api/meal-logs` 加限流。
- **修复落地（2026-12-24）**：限流桶改为逐条记录 `expiresAt` + 10,000 硬容量上限与 10% 均摊批量淘汰；`TRUST_PROXY=true` 默认优先取 `x-forwarded-for` 最右跳并支持 `TRUST_PROXY_HEADER`（同步补齐 `.env.example` 说明）；`/api/chat` 收敛为 `chat:${user.id}` 限流；`upsertUserProfile` 强制单用户最多 12 档案并在事务 `ROLLBACK` 加 `try/catch`；为 `/api/profiles`、`/api/profiles/[id]`、`/api/history`、`/api/meal-logs`、`/api/meal-logs/[id]` 补齐按用户写限流。

### ✅ [P1-6] 退出/切号竞态可导致跨账号本地隐私串号，且慢网 `refreshAuth()` 会将刚登录用户踢出（已修复）
- **涉及位置**：[useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts#L171-L391)、[useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts#L408-L722)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L364-L389)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L933-L964)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L1726-L1785)
- **根因**：
  1. `setCachedReport`、`setCachedChat`、`recordHistory` 在写入瞬间读取 `resolveOwnerId(get().user)`，而非发起请求时的 `expectedOwnerId`；且 `WorkbenchShell` 仅在 React `useEffect([user?.id])` 中延迟中止流，`handleFollowUp` 的 `consumeSseResponse` 回调也未检查 `controller.signal.aborted`。用户 A 退出或切到用户 B 时，未完成流回调会把用户 A 的原图、报告与对话写入访客或用户 B 的 IndexedDB 分区。
  2. `refreshAuth()` 无代次（epoch）保护：首屏弱网下用户先点「一键体验」登录成功，随后较早发出的 `GET /api/auth/me` 返回 `authenticated: false`，命中 `wasLoggedIn === true` 直接清空登录态并切回访客数据。
- **修复建议**：在 store 维护递增 `authEpoch`，所有认证与写入动作携带并校验发起时的 `expectedOwnerId` / `authEpoch`；退出/切号时同步中止在途 `AbortController`，并在 `handleFollowUp` 的 SSE 回调中校验 `controller.signal.aborted`。
- **修复落地（2026-12-25）**：在 [useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts) 维护递增 `authEpoch` 与 `subscribeAuthBoundaryChange` 同步通知，在 `refreshAuth` / `applyAuthSuccess` / `logout` 全程校验 `authEpoch` 并在 `setCachedReport` / `setCachedChat` / `recordHistory` / `setQuota` 强制校验 `OwnerWriteGuard`；[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx) 订阅边界信号在切号/退出瞬间同步中止在途流，且在分析/追问 SSE 回调逐帧校验 `aborted` 与代次。

### ✅ [P1-7] 登录后自定义/实拍检测在「我的上传」重复双写，切人群反复产生云端孤儿记录（已修复）
- **涉及位置**：[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L939-L963)、[analyze/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/analyze/route.ts#L306-L322)、[useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts#L120-L146)
- **根因**：后端 `/api/analyze` 对所有非 `sample` 请求（含切换人群时的 `extracted`）均以新生成的 `analysis-${Date.now()}-${profile.id}` 写入 SQLite `scan_history`；前端却以完全不同的 `stableRecordId`（`custom-...` / `image-...`）写入 IndexedDB 并跳过云同步。页面刷新后 `mergeCloudAndScopedLocalHistory` 按 `id` 无法合并，导致单次拍照变两条重复记录（云端那条缺缩略图且点开成「跨设备摘要」死胡同），切换 3 个人群更会产生 4 条记录，挤占 20 条历史上限。
- **修复建议**：前后端统一使用同一条规范 `recordId`（前端生成传给后端或后端下发前端复用），并对 `inputType === 'extracted'` 的人群切换采用原地更新或跳过重复插入云端历史。
- **修复落地（2026-12-25）**：在 [workbench-helpers.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/workbench-helpers.ts) 新增确定性 `buildStableUploadRecordId`；[analyze/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/analyze/route.ts) 接入 `recordId` 并在 SSE `final` 原样回传、仅对 `text` / `image` 落库（跳过 `extracted` 切人群孤儿插入）且统一实拍标题前缀；前端复写本地历史使用同 ID 精准 1:1 合并。

### ✅ [P1-8] 流式分析中点击「新建核验」永久锁死 `isAnalyzing = true`，欢迎页提交按钮卡死（已修复）
- **涉及位置**：[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L978-L983)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L1285-L1293)、[WorkbenchWelcome.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchWelcome.tsx#L408)
- **根因**：`runServerAnalysis` 的 `finally` 仅在 `!controller.signal.aborted` 时复位 `isAnalyzing = false`；而 `handleNewSession`（及访客历史早退分支）调用 `abort()` 后未复位 `isAnalyzing` / `isStreamingAi`。切回欢迎页后，提交按钮永久显示转圈并处于 `disabled`，点击与回车提交全部失效。
- **修复建议**：`finally` 改为比对 `analyzeAbortRef.current === controller` 复位状态，并在 `handleNewSession` 显式复位 `isAnalyzing` 与 `isStreamingAi`；报告底栏按钮改用 `activeIsAnalyzing`。
- **修复落地（2026-12-25）**：已在 [WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx) 将 `finally` 改为比对 `analyzeAbortRef.current === controller` 复位状态，在 `handleNewSession` 与访客历史早退分支显式复位 `isAnalyzing` / `isStreamingAi`，欢迎态固定解除分析锁，报告底栏按钮改用 `activeIsAnalyzing` / `activeChatStreaming`。

### ✅ [P1-9] 多轮追问从第 8 轮起永久报 HTTP 400（药箱 ≥17 药 / 长餐食摘要首轮即失败）（已修复）
- **涉及位置**：[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L1640-L1698)、[api/chat/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/chat/route.ts#L41-L78)
- **根因**：`handleFollowUp` 将未截断的完整 `followUpMessages` 作为 `history` 发给 `/api/chat`，而后端 `ChatRequestSchema` 限制 `history.max(12)`、`text.max(1500)`。第 7 轮结束后产生 14 条消息，第 8 轮及以后永久触发 HTTP 400（失败后还会再追加 2 条消息）。此外 `medications`（前端档案允许多达 20 药，`/api/chat` 仅允许 16）、`mealSummary`（服务端限 600 字）、`question`（800 字）等在客户端均未做截断保护。
- **修复建议**：发送前按后端 Schema 严格切片与截断（`history.slice(-12)`、单条 `text.slice(0, 1500)`、`mealSummary.slice(0, 600)`、`question.slice(0, 800)`），并将 `/api/chat` 的 `medications` 上限统一放宽至 20 与档案一致。
- **修复落地（2026-12-25）**：已在 [workbench-helpers.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/workbench-helpers.ts) 抽取 `buildSanitizedChatRequestPayload` 严格切片与截断全部字段，在 [api/chat/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/chat/route.ts) 将 `medications` 上限放宽至 20 与档案一致，实测 18 条超长历史 + 20 药 + 超长餐食摘要稳定返回 HTTP 200。

### ✅ [P1-10] `RichText` 有序列表正则截断小数数值，造成临床剂量/营养克重误读（已修复）
- **涉及位置**：[RichText.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/ui/RichText.tsx#L110-L125)、[rich-text-parser.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rich-text-parser.ts)
- **根因**：`const olMatch = line.match(/^(\d+[.、])\s*(.+)$/)` 允许英文句点 `.` 后零空格，导致行首小数被拆成“序号 + 残余数字”：
  - `"1.5g 游离糖"` → 渲染为有序项 **`1.`** + 正文 **`5g 游离糖`**；
  - `"0.3g 反式脂肪"` → 渲染为 **`0.`** + **`3g 反式脂肪`**；
  - `"39.2g 已超标"` → 渲染为 **`39.`** + **`2g 已超标`**。
- **修复建议**：要求英文句点后必须有至少一个空白字符：`line.match(/^(\d+\.)\s+(.+)$/) || line.match(/^(\d+、)\s*(.+)$/)`。
- **修复落地（2026-12-24）**：已抽离纯解析函数 `parseOrderedListLine` 至 [rich-text-parser.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rich-text-parser.ts) 并接入 [RichText.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/ui/RichText.tsx)，英文句点后强制至少 1 个空白符，所有小数克重均不再被截断。

### ✅ [P1-11] 否定词保护缺失与别名劫持，导致广泛误报与关键过敏原/PKU 漏报（已修复）
- **涉及位置**：[kb-food-drug-and-profiles.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-food-drug-and-profiles.ts#L455-L560)、[kb-additives.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-additives.ts#L463-L473)、[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L400-L820)
- **根因与实证**：
  1. `isExcludedCanonicalMapping` 仅覆盖 `食用酒精 / 花生蛋白 / 白砂糖` 3 项，且药品展开未识 `无醇`：`不含脱氢乙酸钠`、`无明矾`、`不含亚硝酸钠`、`无咖啡因`、`不含味精`、`无西柚` 全部误报 `HIGH`/`FATAL`；`无醇藿香正气水 + 头孢克肟` 仍误报致命 `DRUG-002`。
  2. `阿斯巴甜安赛蜜盐` 被前序 `安赛蜜 → 乙酰磺胺酸钾` 抢先匹配，丢失阿斯巴甜/苯丙酮尿症（PKU）警告。
  3. `鸡蛋蛋白` 含泛词别名 `'蛋白粉'`，导致 **`乳清蛋白粉`** 被误判为 `鸡蛋蛋白`（误报鸡蛋过敏 + **漏检牛奶过敏**）。
  4. `磷酸` 2 字别名劫持营养强化剂 `磷酸氢钙` 致儿童报 `HIGH`；自定义单字过敏原 `'蛋'` 误命中 `大豆蛋白/蛋糕`，`'奶'` 误命中 `燕麦奶/椰奶`。
- **修复建议**：对所有添加剂/食药/药品展开通用化前置否定词过滤；`evaluateGb2760Additives` 优先按原始文本精确匹配再查归一化名；移除 `鸡蛋蛋白` 中的泛词 `'蛋白粉'`；为 `磷酸` 增加盐类排除负向前瞻；单字自定义过敏原增加复合词保护。
- **修复落地（2026-12-24）**：已全面补齐通用前置否定词守卫 `isTermNegatedInText`（含 `不含/未添加/...` 到 `的` 的子句边界及 `硝酸钠` 排除 `亚硝酸`，且不误放行 `无水乙醇`/`无糖豆浆`/`不含防腐剂的纯牛奶`）、`磷酸` 盐类/酯类排除（`磷酸氢钙` 等不再报 `HIGH`）、`阿斯巴甜安赛蜜盐` 原始文本精确匹配与 PKU 警示完善，以及单字自定义过敏原 `'蛋'`/`'奶'` 复合词保护与精准致敏关联。

### ✅ [P1-12] `parseCustomMealText` 空格丢菜、组合菜误归类与错误过敏原标签（已修复）
- **涉及位置**：[meal-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/meal-engine.ts#L525-L1080)
- **根因与实证**：
  1. 分词正则 `/[、,，+＋/；;\n与和配]+/` **漏掉空白符 `\s`** 却无条件按 `和/配` 切分：空格分隔的 `"红烧肉 白米饭 西兰花"` 或 `"红烧肉 啤酒"` 会被当作单个词只匹配 `红烧肉`，静默丢掉 `白米饭 / 啤酒(酒精) / 西柚`；而 `"和牛汉堡"` 被劈成 `"牛汉堡"`。
  2. 目录匹配按数组顺序 `.find()` 而非最长/多词匹配：`"宫保鸡丁盖饭"` 命中第 2 条 `盖饭`（丢失 `花生蛋白`）；`"西柚果茶"` 命中 `果茶`（丢失 `西柚浓缩汁`，漏报致命食药冲突）；`"无酒精啤酒"` 命中 `啤酒` 强注 `食用酒精` 触发致命误报。
  3. 合并条目配料错误：`美式` 混在 `拿铁` 里注入 `牛奶蛋白`（误报牛奶过敏）；`鱼香肉丝 / 糖醋排骨 / 糖醋里脊` 共用 `宫保鸡丁` 的 `花生蛋白`（儿童吃糖醋排骨误报致命花生过敏）；`蛋花汤` 漏注 `鸡蛋` 且误注 `高嘌呤提取物`。
- **修复建议**：分词支持空白符并保护 `和牛/配菜` 等整词；单条文本内按最长优先收集全部非重叠菜品并尊重否定词；将 `美式`、`宫保鸡丁`、`糖醋排骨/鱼香肉丝`、`蛋花汤` 拆分为独立准确条目。
- **修复落地（2026-12-24）**：已重写 `tokenizeMealInput` 支持空白符与独立克重黏合并保护 `和牛/和风/配菜` 等整词；新增 `findNonOverlappingCatalogMatches` 按最长关键词非重叠收集组合菜全量配料并尊重无酒精/无糖/无花生/无奶/无蛋否定修饰；拆分 `美式/黑咖啡`、`拿铁`、`西柚果茶`、`果茶`、`奶茶`、`宫保鸡丁`、`糖醋/鱼香`、`紫菜蛋花汤`、`清淡蛋花汤`、`味增汤` 与 `排骨/肉汤` 独立条目。

### ✅ [P1-13] 嵌套弹窗焦点陷阱死锁与平板旋屏键盘卡死（已修复）
- **涉及位置**：[use-dialog-focus.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/use-dialog-focus.ts#L19-L27)、[use-dialog-focus.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/use-dialog-focus.ts#L70-L125)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L1911-L1962)、[FamilyDrawer.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/FamilyDrawer.tsx#L108-L112)
- **根因**：`useDialogFocusTrap` 直接在 `document` 注册捕获级 `keydown` 监听但无弹窗栈管理。移动端侧栏或 `FamilyDrawer` 上叠开 `AuthModal` / `CameraScannerModal` 时，底层弹窗的监听器先触发将焦点抢回底层，顶层再抢回首位，导致 `Tab` 永久锁死在第一个控件，`Escape` 则同时关闭两层弹窗；此外移动端侧栏通过 `lg:hidden` 隐藏时若平板旋屏至 `≥1024px`，`mobileSidebarOpen` 仍为 `true` 且可见控件为 0，直接锁死全页 `Tab`。
- **修复建议**：在 `use-dialog-focus.ts` 维护模块级活跃弹窗栈，仅栈顶弹窗响应 `Tab`/`Escape`（并调用 `stopImmediatePropagation()`）；触发登录/上传/拍照及屏幕跨越 `1024px` 时自动关闭 `mobileSidebarOpen`。
- **修复落地（2026-12-25）**：已在 [use-dialog-focus.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/use-dialog-focus.ts) 实现模块级活跃弹窗焦点栈（仅栈顶响应 `Tab`/`Escape` 并调用 `stopImmediatePropagation()`，并跳过已隐藏容器、关闭顶层时向父弹窗安全归还焦点）；[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx) 新增 `min-width: 1024px` 媒体查询监听与登录/上传/拍照触发时自动收起移动端侧栏。

### ✅ [P1-14] `prefers-reduced-motion: reduce` 必现 React 19 水合错误 + `media.ts` 路径穿越与弱 URL 校验（已修复）
- **涉及位置**：[ScrollDepthSection.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/landing/ScrollDepthSection.tsx#L107-L128)、[ArchitectureBento.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/landing/ArchitectureBento.tsx#L67)、[DrugCollisionStage.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/landing/DrugCollisionStage.tsx#L161)、[media.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/media.ts#L6-L39)
- **根因**：
  1. `framer-motion` 的 `useReducedMotion()` 在 SSR 恒返 `false`，在开启系统减弱动态的客户端首帧水合时同步返回 `true`，而 `ScrollDepthSection`、`ArchitectureBento`（`"0"` vs `"334"` 及条件 `<motion.rect>`）、`DrugCollisionStage` 直接按其切换 DOM/文本结构，必抛 React 19 hydration mismatch。
  2. `media.ts` 的 `encodeAssetPath` 放行 `..`（`encodeURIComponent('..') === '..'`），`normalizeAssetBaseUrl` 未用 `new URL()` 校验，允许带 query/hash 或 `/\evil.com`（浏览器会归一化为协议相对 `//evil.com`）。
- **修复建议**：减弱动态结构/文本分支改为挂载后生效（且统计数字初始即渲染真实值 `334`/`5`）；`media.ts` 使用 `new URL()` 严格校验源地址并拒绝 `.` / `..` / `\` 路径段。
- **修复落地（2026-12-25）**：新增 [use-hydrated-reduced-motion.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/use-hydrated-reduced-motion.ts) 并替换 `ScrollDepthSection`、`ArchitectureBento`（`AnimatedMetricCount` 初始态改为 `useState(target)`）与 `DrugCollisionStage` 中的同步 `useReducedMotion` 分支；[media.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/media.ts) 升级为 `new URL()` 强校验并彻底拒绝 `/\`、`?`、`#`、凭证与 `.`/`..`/`%2e%2e` 路径穿越。

---

## 三、P2 — 中危缺陷（端侧 RAG / 导出 / 一致性 / 安全加固 / 无障碍）

### ✅ [P2-1] 端侧 WASM 向量 RAG 健壮性缺口（`loading` 死锁、清缓存重弹、无 `try/catch`）（已修复）
- **涉及位置**：[local-vector-rag.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/browser/local-vector-rag.ts#L63-L74)、[local-vector-rag.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/browser/local-vector-rag.ts#L179-L345)、[local-vector-rag.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/browser/local-vector-rag.ts#L419-L463)、[LocalVectorPrompt.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/LocalVectorPrompt.tsx#L34-L112)、[LocalVectorBadge.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/LocalVectorBadge.tsx#L31)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L770-L792)
- **问题清单**：
  1. `preloadBrowserVectorModel()` 中若 `loadExtractor()` 成功而 `loadRagMatrix()` 失败，异常被 `catch` 吞掉且未更新状态，`state.status` **永久卡死在 `'loading'`**，无法重试。
  2. `clearBrowserVectorCache()` 未释放 ONNX 会话且可能被在途加载 Promise 覆写回 `ready`；同时清除后发 `{ status: 'idle', isCached: false }` 但未写入 `DISMISS_VECTOR_PROMPT_KEY`，导致刚删缓存立刻又被 `LocalVectorPrompt` 弹窗催下载。
  3. 多处 `window.sessionStorage` 直接读写未包 `try/catch`，在严格隐私/内嵌 WebView 禁用存储时会抛 `SecurityError` 崩溃页面。
  4. `scoreQueryWithBrowserVector` 的 `Promise.race([work, timeout])` 未对 `work` 挂载 `.catch()`，超时后延迟失败会产生未处理 Rejection；`readBrowserAutoDownloadAllowed` 未检查 `navigator.onLine === false`；首次拍图上传时 `vectorQueryText` 为空导致 `autoTriggerLoad: 'download'` 未生效；不支持 WASM 时点击下载会让提示框静默消失。
- **修复落地（2026-12-25）**：[local-vector-rag.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/browser/local-vector-rag.ts) 补齐 `preloadBrowserVectorModel` 失败转 `error`、`sessionEpoch` 隔离与 `dispose()` 释放、清缓存同步写入 `DISMISS_VECTOR_PROMPT_KEY`、`safeSessionStorage*` 全量防崩溃封装、`safeWork.catch()` 防未捕获异常与 `navigator.onLine` 检查；[LocalVectorPrompt.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/LocalVectorPrompt.tsx) 支持 `unsupported` 友好反馈与清缓存静默；[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx) 首次拍图空 query 仍触发 `triggerBrowserVectorWarmup('download')`。

### ✅ [P2-2] `SharePosterModal` 导出长图触发 200+ 次无缓存中文字体请求、裸露 Markdown 与非法文件名（已修复）
- **涉及位置**：[SharePosterModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/SharePosterModal.tsx#L49-L59)、[SharePosterModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/SharePosterModal.tsx#L265-L277)
- **根因**：`toPng(posterRef.current, { cacheBust: true, ... })` 会遍历页面所有 `Noto_Sans_SC` / `Noto_Serif_SC` unicode-range `@font-face` 分片并追加时间戳绕过缓存，单次点击触发 200+ 个 `.woff2` 请求；海报内直接 `<p>{result.aiInsight}</p>` 未经 `<RichText>` 渲染（偶发 Markdown 符号裸露），且下载文件名未清洗 `/`、`*` 等非法字符。
- **修复建议**：移除 `cacheBust: true` 并配置 `skipFonts: true`（或轻量 `fontEmbedCSS`）；使用 `<RichText>` 渲染 `aiInsight`；清洗 `a.download` 非法字符并挂载 DOM 后点击。
- **修复落地（2026-12-25）**：[SharePosterModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/SharePosterModal.tsx) 已移除 `cacheBust: true` 并改用 `skipFonts: true`，接入 `<RichText>` 渲染 `aiInsight`，并通过 `sanitizeDownloadFilename` 清洗下载文件名后挂载 `document.body` 触发下载并清理节点。

### ✅ [P2-3] 餐食份量缩放与旧 1× `aiInsight` 矛盾，且红烧肉 0.5× 全绿 NRV 仍判红灯 `HIGH`（已修复）
- **涉及位置**：[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L1109-L1258)、[VerdictHeroCard.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/VerdictHeroCard.tsx#L338)、[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L512-L546)
- **根因**：
  1. 切换 `portionMultiplier`（如 `0.5×` / `1.5×`）后 `displayResult` 保留了未缩放的 1× `aiInsight`，而 `VerdictHeroCard` 未像 `SharePosterModal` 那样在缩放态回退至重算后的 `aiRecommendations`，导致文字仍报原热量/旧风险。
  2. `evaluateGb2760Additives` 对 `白砂糖` 只要命中 `控糖减脂` 即无条件升为 `HIGH`，导致「红烧肉盖饭」在 `0.5×` 青年视角下 4 项 NRV 全绿 `SAFE`（糖 24%/钠 40%/脂 36%/能 22%、0 冲突）却仍被判红灯 `HIGH (38/100)`。
- **修复落地（2026-12-25）**：[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx) 与 [VerdictHeroCard.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/VerdictHeroCard.tsx) 在份量缩放态清空旧 1× `aiInsight` 并展示重算建议与 `份量校准` 标识；[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts) 在具备定量营养数据时对非糖尿病的 `控糖减脂` 人群按实测游离糖占比（`< 40%`）将糖源从 `HIGH` 校准回 `CAUTION` 并重算总评。

### ✅ [P2-4] 认证、Cookie、CSRF 与演示账号安全/体验细节（已修复）
- **涉及位置**：[server/auth.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/auth.ts#L78-L86)、[server/auth.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/auth.ts#L270-L329)、[server/db.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/db.ts#L302-L329)、[AuthModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/auth/AuthModal.tsx#L48-L363)、[useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts#L155)
- **问题清单**：
  1. `shouldUseSecureCookie` 在未开 `TRUST_PROXY` 时也盲信 `x-forwarded-proto`；变更接口均未校验 `Origin`/`Sec-Fetch-Site` 与 `Content-Type: application/json`。
  2. 每次 `/api/auth/demo` 都调用 `ensureDemoUserSeeded()` 在主线程执行同步 `scryptSync`（~50–100ms 阻塞）；登录账号不存在时跳过 `scryptSync` 存在用户名枚举计时侧信道；重登不销毁旧 Session；全网演示访客共用 `user-demo-judge` 可互相删改档案。
  3. `AuthModal` 关闭后未清空已输入密码、`minLength`/`maxLength` 与后端 Schema 不一致（如 `displayName > 24` 返回误导性 400）、`demoLoginEnabled` 默认 `true` 在关闭演示登录的生产环境首帧闪现、未对非 JSON 502/504 响应做 `.catch()`。
- **修复落地（2026-12-25）**：`shouldUseSecureCookie` 仅在 `TRUST_PROXY` 开启时采信 `x-forwarded-proto`；[security-gateway.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/security-gateway.ts) 新增 `verifyMutationRequestOrigin` 并在全部变更接口强制校验 `Sec-Fetch-Site`、`Origin` 与 `Content-Type: application/json`；`ensureDemoUserSeeded` 增加配置签名缓存避免重复 `scryptSync`；`authenticateUserCredentials` 对不存在账号执行等耗时虚拟 `scrypt` 消除计时侧信道；`/api/auth/login`、`/api/auth/register`、`/api/auth/demo` 重登前销毁旧会话；`/api/auth/demo` 改为 `loginOrCreateIsolatedDemoUser` 为每位访客分配独立隔离且 48 小时自动回收的沙箱演示号；`useMediLensStore` 默认 `demoLoginEnabled: false`；`AuthModal` 改为原子选择器、锁定 `body` 滚动、关闭清密码、对齐长度上限并兜底非 JSON 响应。

### ✅ [P2-5] `/api/chat` 缺确定性安全硬锁、原始错误泄漏与 `/api/mcp` 协议缺陷（已修复）
- **涉及位置**：[api/chat/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/chat/route.ts#L435-L496)、[api/mcp/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/mcp/route.ts#L13-L59)、[vision-extractor.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/vision-extractor.ts#L421)、[agent-orchestrator.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/agent-orchestrator.ts#L520)
- **问题清单**：
  1. `/api/chat` 未调用 `applyDeterministicSafetyLock`，对 `FATAL`/`HIGH` 报告未拦截模型口误放松警示。
  2. 多处接口直接将上游/底层 `err.message` 返回客户端（可能暴露内网 URL、上游状态码或 SQLite 细节）。
  3. `/api/mcp` 的 `CORS_HEADERS` 遗漏 `Mcp-Protocol-Version`（已在 Batch A 顺带补齐）；`GET /api/mcp` 带 `Accept: text/event-stream` 时 `finally` 在流返回前即调用 `transport.close()`，立即切断为空流。
- **修复落地（2026-12-25）**：在 [agent-orchestrator.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/agent-orchestrator.ts) 抽离 `enforceCriticalSafetyTextLock` 并接入 `/api/chat` 对 `FATAL`/`HIGH` 追问回复强制防放松口误硬锁；全面净化 `/api/analyze`、`/api/chat`、`/api/mcp`、`vision-extractor.ts` 与 `agent-orchestrator.ts` 对外异常文案杜绝底层细节泄漏；`/api/mcp` 对 `text/event-stream` 响应改为代理流托管，在流结束、取消或请求中止时再关闭 `transport` 与 `server`。

### ✅ [P2-6] SQLite 事务、Schema 上限与 MCP 空串错配（已修复）
- **涉及位置**：[api/meal-logs/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/meal-logs/route.ts#L16-L48)、[api/history/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/history/route.ts#L20)、[profile-repo.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/profile-repo.ts#L96-L504)、[server/db.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/db.ts#L212)、[mcp/server.ts](file:///e:/chuanzhibei/medilens-ai/src/mcp/server.ts#L354)
- **问题清单**：`/api/meal-logs` 与 `/api/history` 数值缺 `.max()` 且信任客户端 `createdAt`（传超大时间戳可永久置顶）；`AnalyzeRequestSchema`/`VisionExtractionSchema`/`ChatRequestSchema` 多处字符串缺 `.min(1)` 导致透传给 MCP 时触发可避免的 `isError`；`db.ts` 迁移的 `ROLLBACK` 缺 `try/catch`（`upsertUserProfile`/`deleteUserProfile` 已在 Batch A 补齐）；`saveUserScanHistory`/`saveUserMealLog` 插入与裁剪未包事务且 `ON CONFLICT` 漏更 `date_key/profile_id/profile_name`；`listUserProfiles` 每次 GET 都执行 3 条 `UPDATE` 迁移。
- **修复落地（2026-12-25）**：为 `/api/meal-logs` 与 `/api/history` 补齐严格 `.finite().max()` 上限并将客户端 `createdAt` 截断至服务端当前时间；在 `AnalyzeRequestSchema`、`VisionExtractionSchema`、`ChatRequestSchema` 与 `agent-orchestrator.ts` 全面收紧 `.trim().min(1)` 与空串过滤；`db.ts` 迁移与 Savepoint 的 `ROLLBACK` 均加 `try/catch`，并将旧档案改名迁入 `initializeSchema` 一次性执行（移除 `listUserProfiles` 每次 GET 的 3 次写操作）；`saveUserScanHistory`/`saveUserMealLog` 包入 `BEGIN IMMEDIATE` 事务并补全 `ON CONFLICT` 更新字段。

### ✅ [P2-7] 摄像头流泄漏/黑帧抓拍 与 涂抹弹窗未加载黑图/重编码膨大（已修复）
- **涉及位置**：[CameraScannerModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/CameraScannerModal.tsx#L75-L117)、[PrivacyRedactionModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/PrivacyRedactionModal.tsx#L39-L110)
- **根因**：`CameraScannerModal` 在 `videoEl.play()` 抛错时未调用 `stopActiveStream()` 致摄像头常亮泄漏，且 `handleSnap` 未校验 `video.readyState >= 2 && video.videoWidth > 0`；`PrivacyRedactionModal` 未等 `img.onload` 即可点「确认并分析」提交纯黑 JPEG，且即便未涂抹也会以 `maxW=720`、`quality=0.85` 重编码（既降低高清配料表字迹辨识度，又绕过 `compressImageFile` 的体积压降阈值，且未更新 `compressedBytes` 和清空 `customInput`）。
- **修复落地（2026-12-25）**：[CameraScannerModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/CameraScannerModal.tsx) 在 `catch` 立即 `stopActiveStream()` 并等待首帧就绪、抓拍严格校验 `readyState >= 2 && videoWidth > 0`；[PrivacyRedactionModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/PrivacyRedactionModal.tsx) 等待 `imageLoaded` 后才启用画笔与确认、保留已压缩原图分辨率且未涂抹时直传原图、涂抹后经 `compressDataUrl` 自适应控体积；[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx) 同步更新 `compressedBytes` 并清空 `customInput`。

### ✅ [P2-8] 追问流断流持久化失效、全局 `chatStreaming` 误锁、拒答/120 态隐藏追问回复、拍图失败卡假 `60/100`（已修复）
- **涉及位置**：[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L640-L688)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L859-L870)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L1615-L1796)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L2290-L2441)、[useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts#L709-L722)
- **根因**：SSE 提前 EOF 无终结事件时消息永久保持 `streaming: true`，令 `setCachedChat` 跳过该会话所有后续 IndexedDB 持久化；`chatStreaming` 未按 `chatScopeKey` 隔离且切换/清空/卸载未中止流；`qualityRejection` / `emergencyIntercept` 视图隐藏了追问列表却仍默认底栏为「追问鏡音」，提交扣额后界面毫无反馈；实拍图 `/api/analyze` 返回 401/429/500 或断网后，报告停留在“正在识别… · 安全指数 60/100”假态且无重试按钮。
- **修复落地（2026-12-25）**：[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx) 改为按 `chatScopeKey` 隔离流式态并在切换/清空/卸载时中止流，SSE 提前 EOF 自动落盘收口 `streaming: false`；拒答/120/识图失败态自动将底栏切为「新核验」并禁用无效追问；[VerdictHeroCard.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/VerdictHeroCard.tsx) 新增实拍加载中与失败可重试卡片（附「重新识别此图」按钮），彻底消除假 `60/100`。

### ✅ [P2-9] `FamilyDrawer` 缺输入上限致云同步永久 400、并发编辑覆盖与退出残留状态（已修复）
- **涉及位置**：[FamilyDrawer.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/FamilyDrawer.tsx#L215-L278)、[FamilyDrawer.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/FamilyDrawer.tsx#L747-L845)、[useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts#L408-L495)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L364-L389)
- **根因**：`FamilyDrawer` 未限制档案名 `maxLength=24`、药名 `maxLength=48`、药箱上限 `20`，超限写入本地后每次 `POST /api/profiles` 均报 400 永久锁死同步；连续快速点击多个标签/药物无序号防抖，旧响应会覆写新状态；退出登录未清空 `customInput / followUpInput / cameraOpen / posterOpen / selectedCitation / mobileSidebarOpen`。
- **修复落地（2026-12-25）**：[FamilyDrawer.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/FamilyDrawer.tsx) 与 `sanitizeProfileForSync` 补齐档案名 24 字、药名 48 字、药箱 20 药、档案 12 个全量上限；[useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts) 改为串行同步队列 + `profileMutationSeq` 序号守卫防旧响应覆写；[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx) 退出/切号全量复位输入框、弹窗与抽屉状态。

### ✅ [P2-10] 视觉提取商品名在 `IngredientWall` 显示绿灯 `SAFE` + 混合 RAG 词法噪声误召回（已修复）
- **涉及位置**：[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts#L1647-L1665)、[rag-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rag-engine.ts#L263-L295)、[rag-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rag-engine.ts#L611-L644)
- **根因与实证**：
  1. 药品模式下若 `extractedItems` 为商品名（如视觉提取 `['999感冒灵胶囊', '感康']`），`IngredientWall` 仅查别名表不展开目录，顶栏红灯 `FATAL` 而下方两项全显绿灯 `SAFE`。
  2. `rag-engine.ts` 对整句调用 `normalizeIngredientName`（`"不含味精的纯鸡汤"` → `谷氨酸钠`）且对无词边界的 2 字符 `exactKeys`（`排序 / 120 / ye / pg`）做子串匹配：实测 `"Python 快速排序算法怎么写"` 命中 `GB 7718 · GEN-01 (0.99)`、`"RTX 5090 价格 12000元"` 命中 `120` 急救、`"hello yes"` 命中 `酵母抽提物`、`"photo.jpg"` 命中 `没食子酸丙酯`；`matchedChannel` 在 `bm25Score === 0` 时已修正为 `'exact+vector'`。
- **修复落地（2026-12-25）**：[deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts) 在药品模式缺少 `drugItems` 时按 `extractedItems` 逐项拆药，并在成分矩阵高亮中同时展开商品名活性成分且双向匹配 `sourceNode`/`targetNode`/`sharedOrTriggerIngredient`；[rag-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/rag-engine.ts) 新增纯 ASCII/数字词边界校验 `containsWithBoundary` 与否定词守卫 `resolveSafeRagNormalizedQuery` + `isTermNegatedInText`，并将 `GD-37` 泛词 `'排序'` 收窄为 `'配料表排序'`，彻底拦截全部 5 类噪声误召回。

### ✅ [P2-11] `meal-engine.ts` 宏量占比合计 101%、`NaN` 传播与份量换算失真（已修复）
- **涉及位置**：[meal-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/meal-engine.ts#L11-L22)、[meal-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/meal-engine.ts#L147-L170)、[meal-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/meal-engine.ts#L269)、[meal-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/meal-engine.ts#L779-L821)
- **根因**：`computeMacroRatios` 独立四舍五入蛋白与脂肪占比，在零碳水边界（如 `proteinG: 10.1, fatG: 4.4, carbG: 0`）得出 `51% + 50% = 101%`；`kjToKcal`/`getProfileDailyCalorieLimit` 未防 `NaN`；`"2000g米饭"` 标签显示 2000g 实际按 1500g 算；`"0.1g米饭"` 经 `|| 100` 篡改为 `100g / 0 kcal`；`"2个包子"` 按整份 180g×2=360g、`"5个水饺"` 按 900g（1962 kcal）计算。
- **修复落地（2026-12-25）**：[meal-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/meal-engine.ts) 改用最大余数法（Hamilton 配额）严格保证非零宏量占比恒等于 100%，全链路防御 `NaN`/`Infinity`，统一截断克重与展示标签（`2000g` → `1500g`，`0.1g` → `1g`），并为包子（90g/个）、水饺（22g/个）、小笼包（25g/个）、馄饨（18g/个）拆分独立常模与 `unitGrams` 单件换算。

### ✅ [P2-12] `buildMedicationIcs` RFC 5545 边界合规问题（已修复）
- **涉及位置**：[utils.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/utils.ts#L159-L243)、[mcp/server.ts](file:///e:/chuanzhibei/medilens-ai/src/mcp/server.ts#L344)
- **根因**：传入显式空数组 `times: []` 产出 0 个 `VEVENT` 的非法日历；`padEnd(6, '0')` 使非数字时间（如 `'abc'`）落成 `00:00:00` 午夜闹钟且 `Number.isFinite` 兜底成死代码；缺少 RFC 5545 §3.1 75-octet 折行，长中文 `DESCRIPTION`（200–430+ 字节）在严格日历客户端易被截断或拒收。
- **修复落地（2026-12-25）**：[utils.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/utils.ts) 已对空数组 `times: []` 默认回退早晚 2 条事件，改写 `parseIcsTimeParts` 使非法/非数字时间回落 `08:30:00`，并实现按 UTF-8 码点切分的 `foldIcsLine(line, 75)` 满足 RFC 5545 §3.1 75 字节折行规范。

### ✅ [P2-13] 图文致敏原严重不符：`meal-fitness-bowl.webp` 含大虾仁却零海鲜过敏预警（已修复）
- **涉及位置**：[preset-samples.ts](file:///e:/chuanzhibei/medilens-ai/src/data/preset-samples.ts#L84-L160)、[preset-samples.ts](file:///e:/chuanzhibei/medilens-ai/src/data/preset-samples.ts#L419-L447)、[meal-fitness-bowl.webp](file:///e:/chuanzhibei/medilens-ai/public/samples/meal-fitness-bowl.webp)
- **实测证据**：核验实拍图 `meal-fitness-bowl.webp`，碗中醒目包含**两大只去壳大虾仁**、玉米粒、蟹味菇、煎鸡胸、牛油果、圣女果与半颗溏心蛋（画面中无西兰花与藜麦饭）；但 `FITNESS_BOWL_MEAL` 与 `extractedItems` 写的是藜麦+西兰花，完全遗漏**甲壳类海鲜（虾仁）**，海鲜过敏用户测该示例会看到满碗虾仁却获绿灯 `SAFE (92/100)`。
- **修复落地（2026-12-25）**：[preset-samples.ts](file:///e:/chuanzhibei/medilens-ai/src/data/preset-samples.ts) 已按实拍图完整对齐为「轻食煎鸡胸虾仁能量碗」（490 kcal · 54.0g 蛋白：黑椒嫩煎鸡胸肉 + 去壳大虾仁 + 甜玉米粒与蟹味菇 + 牛油果圣女果半颗溏心蛋），显式纳入 `'虾仁'` 与 `'蟹味菇'`；实测海鲜过敏人群准确触发 `FATAL` 甲壳类海鲜拦截且绝不误报蟹味菇。

### ✅ [P2-14] 评测脚本 `benchmark-runner.ts` 指标失真与报告过期（已修复）
- **涉及位置**：[benchmark-runner.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/benchmark-runner.ts#L389)、[benchmark-runner.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/benchmark-runner.ts#L425-L646)、[docs/benchmark-report.md](file:///e:/chuanzhibei/medilens-ai/docs/benchmark-report.md)
- **根因**：`isKnownStandardCode` 拒绝真实国标/指南编号（`WS/T 578`、`GB 14880`、`中国居民膳食指南`、`WHO`、`EFSA`）却放行内部前缀（`fdi-/otc-`）并硬编码己方伪造引用率为 `0%`（未执行 LLM 时还硬编码精确率/召回率 `100%`）；`fullConflictMatched` 算出后从未汇总或校验；`maxRisk(mcp, full)` 掩盖单边退化；`docs/benchmark-report.md` 仍停留在 `2026-12-15` 未随 12-22/12-24 改动重跑刷新。
- **修复落地（2026-12-25）**：重构 `isKnownStandardCode` 公平认可真实国标/国内外临床指南并剔除内部前缀，真实校验己方引用且未运行 LLM 时不硬编码 100%；移除 `maxRisk(mcp, full)` 掩盖、直接消费集成结果并汇总 `conflictExactMatchPct`（[run-benchmark.mjs](file:///e:/chuanzhibei/medilens-ai/scripts/run-benchmark.mjs) 同步校验 `fullConflictMatched`）；已重跑刷新 [docs/benchmark-report.md](file:///e:/chuanzhibei/medilens-ai/docs/benchmark-report.md) 与 `docs/benchmark-results.json`。

### ✅ [P2-15] 首页、组件交互、样式与无障碍缺陷汇总（已修复）
- **涉及位置**：[HeroParallax.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/landing/HeroParallax.tsx#L172-L211)、[RichText.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/ui/RichText.tsx#L32-L95)、[use-showcase-asset.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/use-showcase-asset.ts#L31-L43)、[ShowcaseImage.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/ui/ShowcaseImage.tsx#L35-L38)、[not-found.tsx](file:///e:/chuanzhibei/medilens-ai/src/app/not-found.tsx#L8)、[error.tsx](file:///e:/chuanzhibei/medilens-ai/src/app/error.tsx#L15-L24)、[workbench/error.tsx](file:///e:/chuanzhibei/medilens-ai/src/app/workbench/error.tsx#L15-L24)、[DrugCollisionStage.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/landing/DrugCollisionStage.tsx#L197-L237)、[DrugCollisionStage.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/landing/DrugCollisionStage.tsx#L683-L709)、[FamilyScrollytelling.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/landing/FamilyScrollytelling.tsx#L546-L577)、[WorkbenchShell.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/WorkbenchShell.tsx#L408-L490)
- **修复落地（2026-12-25）**：
  1. `HeroParallax` 优化 1024px 卡片宽度/阈值与容器高度防裁剪，并修复 `pointercancel` 下 `releasePointerCapture` 异常卡死拖动状态。
  2. `RichText` 替换为合法 `bg-[#0F1916]/[0.07]`、收紧标准编号角标匹配、去除内部硬编码字色以继承急症红字、有序列表改用语义 `<ol>`。
  3. `useShowcaseAssetFallback` 按 `candidateKey` 同步归零尝试索引消除切图闪烁，`ShowcaseImage` 兜底耗尽渲染等尺寸占位框防布局塌陷。
  4. `not-found.tsx` / `error.tsx` / `workbench/error.tsx` 统一补齐 `<main id="main-content">` 并隐藏原始英文 `error.message`。
  5. 首页 3 组 `role="tablist"` 补齐 roving `tabIndex` 与左右/Home/End 键盘导航；`DrugCollisionStage` SVG 红框底色调整为 `#B42318` 配 `#FFFFFF`（对比度 >6.4:1，超越 WCAG AA）。
  6. `WorkbenchShell` 为冷启动自定义 `?profile=<customId>` 增加 `pendingUrlProfileId` 门控，等待档案与鉴权水合期间不覆写 URL 亦不发出废弃的默认人群 `/api/analyze` 请求。

---

## 四、P3 — 低危缺陷（文档同步 / 文案细节 / 死代码 / 微交互）✅ 全部已修复

1. **✅ [P3-1] 配置脚本与文档过期（已修复）**
   - 已清理 [setup.mjs](file:///e:/chuanzhibei/medilens-ai/scripts/setup.mjs) 旧“右上角设置弹窗 / BYOK Key”文案并在 [setup.mjs](file:///e:/chuanzhibei/medilens-ai/scripts/setup.mjs) 与 [setup.sh](file:///e:/chuanzhibei/medilens-ai/setup.sh) 同步 `TRUST_PROXY` / `COOKIE_SECURE` 配置项；
   - 已更新 [README.md](file:///e:/chuanzhibei/medilens-ai/README.md) 补充 395 条规则与浏览器端侧 WASM 向量 RAG（`bge-small-zh-v1.5 q8`）及 `download:rag-model` / `build:rag-vectors` 命令；
   - 已同步 [public/samples/README.md](file:///e:/chuanzhibei/medilens-ai/public/samples/README.md) 样本说明（999 感冒灵胶囊 + 泰诺林 / 头孢克肟胶囊 / 轻食煎鸡胸虾仁能量碗）及 [ArchitectureBento.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/landing/ArchitectureBento.tsx) 文案为 `'999 感冒灵 × 泰诺林'`。
2. **✅ [P3-2] 人群与药品模式文案微渗漏及小数据瑕疵（已修复）**
   - 已修正 [kb-additives.ts](file:///e:/chuanzhibei/medilens-ai/src/data/kb-additives.ts) `食用盐`/`辣椒精` 的通用控压/服药人群表述并移除 `浓缩果汁` 重复别名 `'浓缩橙汁'`；
   - 已在 [deterministic-engine.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/deterministic-engine.ts) 补齐 `DRUG-026` 非老年适配文案与药品模式 `SAFE`/`CAUTION`/`HIGH` 纯净用药裁决文案；
   - 已在 [FamilyDrawer.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/FamilyDrawer.tsx) 为新建儿童（≤12 岁）与老人（≥60 岁）档案匹配对应钠/脂肪/能量上限。
3. **✅ [P3-3] 死代码与静态模型资源分流（已修复）**
   - 已将 [media.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/media.ts) 的 `resolveStaticAssetCandidates` 接入 [local-vector-rag.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/browser/local-vector-rag.ts) 与 [AssetConfigProvider.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/providers/AssetConfigProvider.tsx) 实现 `/rag` 静态向量 CDN 分流与本地兜底；
   - 已清理 [Navbar.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/layout/Navbar.tsx) 未使用的 `variant="workbench"` 分支与 [globals.css](file:///e:/chuanzhibei/medilens-ai/src/app/globals.css) 未引用 CSS 类及变量。
4. **✅ [P3-4] 工作台微交互与多端同步边角（已修复）**
   - [HorizontalModeSlider.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/HorizontalModeSlider.tsx) 拖动结束复位 `moved` 并区分键盘 `Enter`/`Space`（`e.detail === 0`）与鼠标拖尾点击；
   - [useMediLensStore.ts](file:///e:/chuanzhibei/medilens-ai/src/store/useMediLensStore.ts) `syncMealLogs` 自动清理其他设备已删除的 `source: 'cloud'` 打卡防复活；
   - [VerdictHeroCard.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/VerdictHeroCard.tsx) 改用稳定语义 `key` 消除服务端到达时的重挂载闪烁与失焦；
   - [LocalVectorPrompt.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/workbench/LocalVectorPrompt.tsx) 移动端改用 `bottom-[96px]` 避免遮挡顶部错误告警与欢迎标题。
5. **✅ [P3-5] 服务端次要性能与生命周期（已修复）**
   - [rag-vector.ts](file:///e:/chuanzhibei/medilens-ai/src/lib/server/rag-vector.ts) 全批次接入请求 `abortSignal`；
   - `/api/analyze` 与 `/api/chat` 未配置 AI Key 时跳过无意义的 SQLite 预占与释放；
   - [health/route.ts](file:///e:/chuanzhibei/medilens-ai/src/app/api/health/route.ts) 改用轻量 `pingDb()`（`SELECT 1`）替代 3 次全表 `COUNT(*)`。
6. **✅ [P3-6] 弹窗订阅粒度与 ARIA 细节（已修复）**
   - [AuthModal.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/auth/AuthModal.tsx) 改为原子选择器订阅并在打开期间锁定 `body` 滚动；
   - [MediKagamiMark.tsx](file:///e:/chuanzhibei/medilens-ai/src/components/brand/MediKagamiMark.tsx) 移除外层 `<span>` 违规 `aria-label`。

---

## 五、建议修复批次（距离国赛截止 12 月 27 日冲刺排期）

1. **Batch A（安全阻断 + 临床红线，优先立即修复）✅ 已全部完成（13/13）**：
   - 安全：~~`P0-1`（`imageDataUrl` 强校验禁 SSRF/OOM）~~ ✅、~~`P1-1`（`/api/mcp` Zod 上限 + 64 KB 体积拦截）~~ ✅、~~`P1-2`（Prompt 注入隔离加固）~~ ✅、~~`P1-3`（`clientVectorHints` 信任边界与向量缓存版本化）~~ ✅、~~`P1-4`（`fullStream` 错误捕获 + 派发即锁额度）~~ ✅、~~`P1-5`（限流器过期键修复 + `profiles` 上限 + `TRUST_PROXY`）~~ ✅。
   - 临床引擎：~~`P0-2`（食药全别名归一）~~ ✅、~~`P0-3`（海鲜/牛奶/小麦/酒精/阿莫西林过敏原修复）~~ ✅、~~`P0-4`（急症 120 过量/窒息扩展）~~ ✅、~~`P0-5`（同类多药叠加 + 儿童/孕妇禁忌 + 复方多匹配）~~ ✅、~~`P1-10`（`RichText` 小数截断）~~ ✅、~~`P1-11`（通用否定词与别名防劫持）~~ ✅、~~`P1-12`（餐食分词/配料修正）~~ ✅。
2. **Batch B（核心工作台体验与隐私隔离）✅ 已全部完成（12/12）**：
   - P1（6/6 清零）：~~`P1-6`（切号隐私竞态 & `authEpoch`）~~ ✅、~~`P1-7`（历史 ID 统一消除双写）~~ ✅、~~`P1-8`（新建核验 `isAnalyzing` 复位）~~ ✅、~~`P1-9`（多轮追问切片不 400）~~ ✅、~~`P1-13`（弹窗焦点栈）~~ ✅、~~`P1-14`（Reduced-Motion 水合 & `media.ts` 校验）~~ ✅。
   - P2（6/6 完成）：~~`P2-1`（端侧 WASM `loading` 死锁与 `sessionStorage` 保护）~~ ✅、~~`P2-2`（长图导出禁 200+ 字体重拉）~~ ✅、~~`P2-3`（份量缩放去旧 AI 解读与 0.5× 风险校准）~~ ✅、~~`P2-7`（摄像头释放/防黑帧与涂抹保真）~~ ✅、~~`P2-8`（追问断流收口/局部隔离/拍图失败可重试）~~ ✅、~~`P2-9`（档案表单上限/串行防覆写/退出清态）~~ ✅。
3. **Batch C（评审材料与收口精修）✅ 已全部完成（15/15）**：
   - P2（9/9 清零）：~~`P2-4`（认证/Cookie/CSRF 与演示账号沙箱隔离）~~ ✅、~~`P2-5`（`/api/chat` 硬锁/错误净化与 `/api/mcp` SSE 生命周期）~~ ✅、~~`P2-6`（SQLite 事务/时间戳截断/Schema 空串过滤）~~ ✅、~~`P2-10`（药品商品名矩阵高亮与 RAG 词边界防御）~~ ✅、~~`P2-11`（餐食宏量最大余数法/防 NaN/量词换算）~~ ✅、~~`P2-12`（ICS 75 字节折行与异常时间兜底）~~ ✅、~~`P2-13`（健身碗虾仁图文致敏对齐）~~ ✅、~~`P2-14`（评测脚本公平化与报告刷新）~~ ✅、~~`P2-15`（首页 1024px 视口/无障碍/错误页与冷启动 URL 门控）~~ ✅。
   - P3（6/6 清零）：~~`P3-1`（脚本与文档同步）~~ ✅、~~`P3-2`（文案微渗漏与儿童上限）~~ ✅、~~`P3-3`（静态向量 CDN 分流与死代码清理）~~ ✅、~~`P3-4`（工作台微交互与多端同步）~~ ✅、~~`P3-5`（服务端次要性能与探活）~~ ✅、~~`P3-6`（弹窗订阅与 ARIA 细节）~~ ✅。
