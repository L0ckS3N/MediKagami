# 食药明鉴 · MediKagami

> 传智杯 AI Web 开发挑战赛（国赛 · C 组）参赛作品  
> **主题**：智启未来 —— AI 驱动的 Web 应用创新挑战（赛道 6：AI 健康与生活服务）

## 项目简介

**食药明鉴 · MediKagami**（`MediK·A·gam·I`，取日语罗马音 `Kagami / 鏡` 呼应“明鉴”，以艺术字暗嵌 `AI`）是一款面向中国家庭的 AI Native 食药安全透镜 Web 应用。项目以 **视差滚动叙事 + Generative UI 流式交互工作台** 双模式构建，覆盖食品配料、日常餐食热量与多药安全三大核验场景，聚焦四大核心创新：

1. **多人群数字孪生视角秒切（<50ms 重算 + 流式 AI 补齐）**：同一份食品配料表、餐盘或药品，一键切换「青年（控糖减脂）/ 老人（高血压+2型糖尿病·在服 3 药）/ 儿童（花生与酒精过敏防护）」或自定义人群档案，确定性红绿灯裁决、营养 NRV% 标尺与禁忌提醒瞬时动态重算，AI 个性化深度解读同步流式补齐。
2. **「食药联动」+「家庭小药箱」增量扫雷**：登录用户的人群档案、在服药箱与每日饮食热量打卡持久化于 SQLite 实现多端同步；扫描西柚饮品、含醇糕点或高钠餐食时自动联动在服药物触发**食药跨界冲突红灯**；新购 OTC 药品自动与常备药箱交叉碰撞。
3. **确定性 MCP + 权威混合 RAG（含浏览器端侧 WASM 向量）+ 安全硬锁防幻觉**：395 条国标/药典与群体用药禁忌规则 + 170+ 条别名归一化词典 + 5 个标准 MCP 工具 + 浏览器端侧 `bge-small-zh-v1.5 (q8)` WASM 向量检索 + 急症 120 硬拦截 + 图像质量门控拒答；MCP 判定 `FATAL / HIGH` 冲突强制锁定红灯，大模型无法弱化覆盖。
4. **端云分层隐私与防刷配额体系**：采用 `scrypt` 加盐密码与 `HttpOnly` 数据库会话认证，模型密钥由服务端 `.env` 统一托管（绝不经浏览器透传）；未登录访客可零门槛体验 8 组内置示例（0 消耗 API 额度），登录后（含评委一键演示通道）解锁拍照识图、文本解析、每日餐食打卡与多轮 AI 追问；**用户实拍原图仅在浏览器 Canvas 压缩与涂抹脱敏，按账号隔离留存本机 IndexedDB，绝不落盘服务器数据库**。

## 技术架构

- **全栈框架与字体自托管**：Next.js 15 (App Router, `standalone`) + TypeScript (Strict Mode) + `next/font/google`（Noto Sans SC / Noto Serif SC / JetBrains Mono 构建期自托管，零外链阻塞）
- **AI 与协议层**：Vercel AI SDK (`ai` + `@ai-sdk/openai-compatible`，服务端 `.env` 统一托管多模态与对话模型) + `Zod` + `jsonrepair` + `@modelcontextprotocol/sdk` (MCP) + `@huggingface/transformers`（浏览器端侧 WASM 向量检索 `bge-small-zh-v1.5 q8`，零外网依赖 + 双层缓存与语料指纹自校准）
- **数据与端侧隐私**：Node 原生 `node:sqlite`（7 张规范关系表：用户、会话、人群档案、常备药箱、摘要历史、每日配额审计、每日饮食打卡）+ 浏览器 `Dexie.js v4 (IndexedDB)`（按 `ownerId` 复合主键实现多账号与访客端侧隐私隔离）
- **交互与可视化**：Tailwind CSS + Framer Motion + 定制 SVG / CSS 确定性交互图谱（营养标尺、多药/食药冲突警戒连线）+ html-to-image（家庭群防坑长图）
- **测试与部署**：Vitest 自动化单测 + Docker / Docker Compose 一键部署（支持 `TRUST_PROXY` 反代可信 IP 识别与滑动窗口限流）

## 一键配置与启动脚本

项目内置跨平台交互式配置向导（[scripts/setup.mjs](scripts/setup.mjs)）及 Windows / Linux 配套脚本：

- **Windows 本地开发**：
  - 快速配置环境变量：双击或运行 `setup.bat`（也可用 `npm run setup`）
  - 快速启动服务：双击或运行 `start.bat`（支持 `start.bat dev` / `start.bat prod` / `start.bat docker`）
- **Linux服务器（Docker 推荐）**：
  ```bash
  chmod +x setup.sh start.sh
  ./setup.sh           # 交互式配置 OpenAI 兼容模型与配额，自动生成 .env（无 Node 宿主机亦可用）
  ./start.sh docker    # 一键构建启动容器并自动健康自检（支持 logs / stop / dev / prod）
  ```

## 快速启动（手动命令）

> 运行环境要求：**Node.js 22.15+ 或 Node.js 24**（原生内置 `node:sqlite` 无需实验标记，零 C++ 编译依赖）。

```bash
# 1. 复制环境变量模板，填入任意 OpenAI 兼容模型（如阿里云百炼 / 智谱 / DeepSeek）
# 若暂不填写 Key，系统将自动进入「演示保护模式」，标准 MCP 与 395 条国标/药典 RAG 仍完整可用
cp .env.example .env.local

# 2. 安装依赖
npm install

# 3. 本地开发
npm run dev

# 4. 离线向量模型下载与矩阵构建（仓库已内置预构建产物，仅在更新知识库或重拉模型时需执行）
# npm run download:rag-model   # 下载自托管 Xenova/bge-small-zh-v1.5 (q8) 与 ONNX Runtime WASM
# npm run build:rag-vectors    # 重建 public/rag/bge-small-zh-v1.5.{f32.bin,meta.json} 与版本清单

# 5. 代码规范检查、类型检查、自动化单测、35 组量化评测与生产构建
npm run lint
npm run typecheck
npm test
npm run benchmark            # 生成 35 组食药量化评测与消融报告（docs/benchmark-report.md）
# npm run benchmark -- --with-llm   # 可选：附加真实在线大模型对照消融实验
npm run build
```

访问 `http://localhost:3000` 查看视差滚动叙事首页，访问 `http://localhost:3000/workbench` 进入全屏交互工作台。

## Docker 一键部署

```bash
# 1. 复制并编辑生产环境变量（填入服务端 OpenAI 兼容模型 Key 与自定义配额）
# 如前置 Nginx / Caddy / Cloudflare 等反向代理，可按需设置 TRUST_PROXY=true 与 COOKIE_SECURE=true
cp .env.example .env

# 2. 构建并后台启动（自动挂载 ./data:/app/data 持久化 SQLite 数据库）
docker compose up -d --build

# 3. 只读健康自检（验证 SQLite + MCP + RAG + AI 配置状态）
curl http://127.0.0.1:3000/api/health
```

## 标准 MCP Server 与混合 RAG

- **标准协议端点**：`POST /api/mcp`（基于 `@modelcontextprotocol/sdk` `WebStandardStreamableHTTPServerTransport` 无状态模式，零子进程开销）
- **进程内零开销调用**：`src/mcp/client.ts` 使用官方 `InMemoryTransport` 与 `createMediKagamiMcpServer()` 走标准 JSON-RPC 2.0 握手，已被 `/api/analyze` 与 `/api/chat` 自主规划 Agent 真实调用
- **5 大确定性 Tools**：`query_gb2760_additive`、`check_drug_interaction`、`check_food_drug_interaction`、`calc_nutrition_nrv`、`export_med_schedule_ics`
- **3 个权威 Resources**：`medikagami://standards/gb2760-2024`、`medikagami://pharmacopoeia/drug-conflicts`、`medikagami://clinical/food-drug-interactions`
- **1 个标准 Prompt**：`family-safety-audit`
- **混合 RAG 引擎与端侧 WASM 向量**：395 条权威结构化规则（含 25 条群体用药禁忌）+ 170+ 条别名归一化词典 + 中文 2-gram BM25 + 浏览器端侧 `Xenova/bge-small-zh-v1.5 (q8)` WASM 离线语义向量（按需懒加载 + `Cache API / HTTP` 双层缓存 + `corpusDigest` 版本自动校验，服务端校验过滤后低权协同重排；亦可配置 `AI_EMBEDDING_MODEL` 服务端向量，1800ms 超时自动降级词法通道）+ 低置信度阈值拒引
- **MCP Inspector 直连核验**：启动服务后运行 `npx @modelcontextprotocol/inspector`，传输类型选 `Streamable HTTP`，填入 `http://localhost:3000/api/mcp` 即可可视化调测全部 Tools / Resources / Prompts。

> **免责声明**：本应用基于《GB 2760-2024 食品添加剂使用标准》《GB 28050》及公开 OTC 药品说明书提供辅助信息核验，不构成执业医师医疗诊断或处方建议。如遇急性中毒或危重症状，请立即拨打 120 急救电话。
