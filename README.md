# 食药明鉴 · MediKagami

> 全国高校 AI Web 开发挑战赛（国赛 · C 组）参赛作品  
> **主题**：智启未来 —— AI 驱动的 Web 应用创新挑战（赛道 6：AI 健康与生活服务）

## 项目简介

**食药明鉴 · MediKagami**（`MediK·A·gam·I`，取日语罗马音 `Kagami / 鏡` 呼应“明鉴”，以艺术字暗嵌 `AI`）是一款面向中国家庭的 AI Native 食药安全透镜 Web 应用。项目以 **视差滚动叙事 + Generative UI 交互工作台** 双模式构建，聚焦三大核心创新：

1. **家庭数字孪生视角秒切（<50ms 重算）**：同一份食品配料表或药品，一键切换「控糖减脂的我 / 高血压+糖尿病在服药爷爷 / 花生过敏宝宝」，确定性红绿灯裁决、营养 NRV% 仪表盘与禁忌提醒瞬时动态重算。
2. **「食药联动」+「家庭小药箱」增量扫雷**：家庭成员档案与在服常备药纯本地存储于浏览器 `IndexedDB`；扫描西柚汁、含醇糕点等食品时自动联动在服药物触发**食药跨界冲突红灯**；新购 OTC 药品自动与家庭小药箱交叉碰撞。
3. **确定性 MCP + 权威混合 RAG 防幻觉**：引入 GB 2760-2024 新国标（如面包糕点禁用脱氢乙酸钠）、成分别名归一化、急症 120 硬拦截网关与标准 MCP 确定性工具，高危冲突硬锁定红灯。

## 技术架构

- **全栈框架**：Next.js 15 (App Router) + TypeScript (Strict Mode)
- **交互与动效**：Tailwind CSS + Framer Motion（多景深视差 + 300vh 固定视口滚动叙事 + 横向分子碰撞剧场）+ Recharts（动态懒加载）+ html-to-image（防坑长图导出）
- **状态与本地隐私**：Zustand + Dexie.js (`IndexedDB` 本地隐私存储，用户实拍图零云端留存，支持 Canvas 压缩与画笔涂抹脱敏)
- **静态资源托管**：公开展示图托管于 **腾讯云 EdgeOne Makers** + 本地 `public/samples/` 兜底

## 快速启动

```bash
# 1. 复制环境变量模板（后续接入模型与 EdgeOne 域名时填写）
cp .env.example .env.local

# 2. 安装依赖
npm install

# 3. 本地开发
npm run dev

# 4. 类型检查、自动化单元测试与生产构建
npm run typecheck
npm test
npm run build
```

访问 `http://localhost:3000` 查看视差滚动叙事首页，访问 `http://localhost:3000/workbench` 进入全屏交互工作台。

## 标准 MCP Server 与混合 RAG

- **标准协议端点**：`POST /api/mcp`（基于 `@modelcontextprotocol/sdk` `WebStandardStreamableHTTPServerTransport` 无状态模式，零子进程开销，适配 2C4G 与 Serverless）
- **进程内零开销调用**：`src/mcp/client.ts` 使用官方 `InMemoryTransport` 与 `createMediKagamiMcpServer()` 走标准 JSON-RPC 2.0 握手
- **5 大确定性 Tools**：`query_gb2760_additive`、`check_drug_interaction`、`check_food_drug_interaction`、`calc_nutrition_nrv`、`export_med_schedule_ics`
- **3 个权威 Resources**：`medikagami://standards/gb2760-2024`、`medikagami://pharmacopoeia/drug-conflicts`、`medikagami://clinical/food-drug-interactions`
- **1 个标准 Prompt**：`family-safety-audit`
- **知识库与混合 RAG**：334 条权威结构化规则 + 100+ 别名归一化词典 + 中文 2-gram BM25 + RRF 融合排序 + 低置信度阈值拒引
- **MCP Inspector 直连核验**：启动服务后运行 `npx @modelcontextprotocol/inspector`，传输类型选 `Streamable HTTP`，填入 `http://localhost:3000/api/mcp` 即可可视化调测全部 Tools / Resources / Prompts。

## 团队信息

- **参赛组别**：C 组（高职高专院校学生）
- **参赛院校**：（提交前填写院校全称）
- **团队成员**：（提交前填写成员姓名与分工）
- **指导教师**：（提交前填写指导教师姓名）

> **免责声明**：本应用基于《GB 2760-2024 食品添加剂使用标准》《GB 28050》及公开 OTC 药品说明书提供辅助信息核验，不构成执业医师医疗诊断或处方建议。如遇急性中毒或危重症状，请立即拨打 120 急救电话。
