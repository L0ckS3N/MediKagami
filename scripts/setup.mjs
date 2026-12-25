#!/usr/bin/env node
/**
 * 食药明鉴 · MediKagami 跨平台交互式快速配置向导
 * 支持 Windows / Linux / macOS，零外部依赖（仅用 Node 内置模块）
 *
 * 用法：
 *   node scripts/setup.mjs              # 交互式配置向导
 *   node scripts/setup.mjs --defaults   # 按默认演示模式快速生成 .env.local 与 .env
 *   node scripts/setup.mjs --check      # 仅检查当前环境与配置状态
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const PROVIDER_PRESETS = [
  {
    id: '1',
    label: '阿里云百炼 DashScope（推荐，香港/国内直连，中文配料与药盒识别极稳）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    visionModel: 'qwen-vl-plus',
    chatModel: 'qwen-plus',
    embeddingModel: '',
  },
  {
    id: '2',
    label: '智谱 BigModel（提供免费/低价多模态档位）',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    visionModel: 'glm-4v-flash',
    chatModel: 'glm-4-flash',
    embeddingModel: '',
  },
  {
    id: '3',
    label: '硅基流动 SiliconFlow（多模型聚合，OpenAI 兼容）',
    baseUrl: 'https://api.siliconflow.cn/v1',
    visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    chatModel: 'Qwen/Qwen2.5-72B-Instruct',
    embeddingModel: '',
  },
  {
    id: '4',
    label: '自定义 OpenAI 兼容接口（手动填写 Base URL 与模型名）',
    baseUrl: '',
    visionModel: 'qwen-vl-plus',
    chatModel: 'qwen-plus',
    embeddingModel: '',
  },
  {
    id: '5',
    label: '暂不配置 API Key（演示保护模式：0 费用体验全量国标/药典 RAG + 5 大 MCP 工具）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    visionModel: 'qwen-vl-plus',
    chatModel: 'qwen-plus',
    embeddingModel: '',
    skipKey: true,
  },
];

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const map = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    map[key] = val;
  }
  return map;
}

function renderEnvContent(cfg, forDocker) {
  return [
    '# =============================================================================',
    '# 食药明鉴 · MediKagami 环境配置（由 scripts/setup.mjs 生成）',
    '# 切勿将包含真实 API Key 的文件提交到任何 Git 仓库！',
    '# =============================================================================',
    '',
    '# 1. OpenAI 兼容模型配置',
    `AI_BASE_URL=${cfg.AI_BASE_URL}`,
    `AI_API_KEY=${cfg.AI_API_KEY}`,
    `AI_VISION_MODEL=${cfg.AI_VISION_MODEL}`,
    `AI_CHAT_MODEL=${cfg.AI_CHAT_MODEL}`,
    `AI_EMBEDDING_MODEL=${cfg.AI_EMBEDDING_MODEL}`,
    '',
    '# 2. SQLite 关系型数据库路径',
    `DATABASE_PATH=${forDocker ? '/app/data/medikagami.db' : cfg.DATABASE_PATH}`,
    '',
    '# 3. 用户系统与评委演示体验账号',
    `ENABLE_DEMO_LOGIN=${cfg.ENABLE_DEMO_LOGIN}`,
    `DEMO_USER_PASSWORD=${cfg.DEMO_USER_PASSWORD}`,
    `DEMO_DAILY_AI_LIMIT=${cfg.DEMO_DAILY_AI_LIMIT}`,
    '',
    '# 4. API 防刷限流、反向代理信任与每日配额熔断',
    `USER_DAILY_AI_LIMIT=${cfg.USER_DAILY_AI_LIMIT}`,
    `DAILY_REQUEST_LIMIT=${cfg.DAILY_REQUEST_LIMIT}`,
    `RATE_LIMIT_PER_MINUTE=${cfg.RATE_LIMIT_PER_MINUTE}`,
    `CHAT_RATE_LIMIT_PER_MINUTE=${cfg.CHAT_RATE_LIMIT_PER_MINUTE}`,
    '# 若部署在 Nginx / Caddy / Cloudflare 等反向代理之后，请开启 TRUST_PROXY=true（可按需配置 TRUST_PROXY_HEADER 与 COOKIE_SECURE）',
    `TRUST_PROXY=${cfg.TRUST_PROXY}`,
    `COOKIE_SECURE=${cfg.COOKIE_SECURE}`,
    '',
    '# 5. 可选：静态示例图对象存储 / CDN 域名（留空默认回退本地 /samples，远端失败自动回退本地）',
    `ASSET_BASE_URL=${cfg.ASSET_BASE_URL}`,
    '',
    '# 6. 服务端口',
    `APP_PORT=${cfg.APP_PORT}`,
    '',
  ].join('\n');
}

function checkNodeVersion() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  const ok = major > 22 || (major === 22 && minor >= 5);
  return { version: process.versions.node, ok };
}

function maskKey(key) {
  if (!key || key === 'your_api_key_here') return '未配置（演示保护模式）';
  if (key.length <= 8) return '****';
  return `${key.slice(0, 4)}****${key.slice(-4)}`;
}

async function runCheck() {
  const nodeInfo = checkNodeVersion();
  const envLocalPath = path.join(ROOT_DIR, '.env.local');
  const envDockerPath = path.join(ROOT_DIR, '.env');
  const hasNodeModules = fs.existsSync(path.join(ROOT_DIR, 'node_modules'));
  const hasDataDir = fs.existsSync(path.join(ROOT_DIR, 'data'));

  console.log('\n=== 食药明鉴 · MediKagami 环境自检 ===');
  console.log(
    `Node.js 版本 : v${nodeInfo.version} ${nodeInfo.ok ? '[OK - 原生支持 node:sqlite]' : '[警告 - 需 Node 22.5+ 或使用 Docker]'}`
  );
  console.log(`依赖目录     : ${hasNodeModules ? '已安装 node_modules' : '未安装（运行 npm install）'}`);
  console.log(`SQLite 目录  : ${hasDataDir ? './data 已就绪' : './data 将在首次启动时自动创建'}`);

  for (const [label, filePath] of [
    ['本地开发 .env.local', envLocalPath],
    ['Docker 生产 .env   ', envDockerPath],
  ]) {
    if (!fs.existsSync(filePath)) {
      console.log(`${label}: 未创建`);
    } else {
      const parsed = parseEnvFile(filePath);
      console.log(
        `${label}: 已存在 | 接口=${parsed.AI_BASE_URL || '未设'} | Key=${maskKey(parsed.AI_API_KEY)} | 端口=${parsed.APP_PORT || '3000'}`
      );
    }
  }
  console.log('');
}

async function testConnectivity(cfg) {
  if (!cfg.AI_API_KEY || cfg.AI_API_KEY === 'your_api_key_here' || !cfg.AI_BASE_URL) {
    return;
  }
  console.log('\n正在测试 OpenAI 兼容模型接口连通性...');
  try {
    const url = `${cfg.AI_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: cfg.AI_CHAT_MODEL,
        messages: [{ role: 'user', content: '请仅回复 OK' }],
        max_tokens: 12,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      console.log(`[成功] 模型 ${cfg.AI_CHAT_MODEL} 接口连通正常！`);
    } else {
      const txt = await res.text().catch(() => '');
      console.log(`[提示] 接口返回 HTTP ${res.status}：${txt.slice(0, 140)}`);
    }
  } catch (err) {
    console.log(
      `[提示] 连通性探测未通过（${err instanceof Error ? err.message : '超时'}），配置仍已保存，可核对 .env.local / .env 后重新运行 npm run setup 测试。`
    );
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--check')) {
    await runCheck();
    return;
  }

  const nodeInfo = checkNodeVersion();
  console.log('============================================================');
  console.log('   食药明鉴 · MediKagami  快速配置向导 (Setup Wizard)');
  console.log('============================================================');
  if (!nodeInfo.ok) {
    console.log(
      `[警告] 当前 Node.js 为 v${nodeInfo.version}，本地运行建议升级至 Node 22.5+ / 24（Docker 部署不受宿主机 Node 版本影响）。`
    );
  }

  const envLocalPath = path.join(ROOT_DIR, '.env.local');
  const envDockerPath = path.join(ROOT_DIR, '.env');
  const existing = {
    ...parseEnvFile(path.join(ROOT_DIR, '.env.example')),
    ...parseEnvFile(envDockerPath),
    ...parseEnvFile(envLocalPath),
  };

  const defaults = {
    AI_BASE_URL: existing.AI_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    AI_API_KEY: existing.AI_API_KEY || 'your_api_key_here',
    AI_VISION_MODEL: existing.AI_VISION_MODEL || 'qwen-vl-plus',
    AI_CHAT_MODEL: existing.AI_CHAT_MODEL || 'qwen-plus',
    AI_EMBEDDING_MODEL: existing.AI_EMBEDDING_MODEL || '',
    DATABASE_PATH: existing.DATABASE_PATH || './data/medikagami.db',
    ENABLE_DEMO_LOGIN: existing.ENABLE_DEMO_LOGIN || 'true',
    DEMO_USER_PASSWORD: existing.DEMO_USER_PASSWORD || 'MediKagami2026!',
    DEMO_DAILY_AI_LIMIT: existing.DEMO_DAILY_AI_LIMIT || '30',
    USER_DAILY_AI_LIMIT: existing.USER_DAILY_AI_LIMIT || '20',
    DAILY_REQUEST_LIMIT: existing.DAILY_REQUEST_LIMIT || '300',
    RATE_LIMIT_PER_MINUTE: existing.RATE_LIMIT_PER_MINUTE || '6',
    CHAT_RATE_LIMIT_PER_MINUTE: existing.CHAT_RATE_LIMIT_PER_MINUTE || '20',
    TRUST_PROXY: existing.TRUST_PROXY || 'false',
    COOKIE_SECURE: existing.COOKIE_SECURE || '',
    ASSET_BASE_URL:
      existing.ASSET_BASE_URL ||
      existing.NEXT_PUBLIC_ASSET_BASE_URL ||
      existing.NEXT_PUBLIC_EDGEONE_ASSET_BASE ||
      '',
    APP_PORT: existing.APP_PORT || '3000',
  };

  fs.mkdirSync(path.join(ROOT_DIR, 'data'), { recursive: true });

  if (args.has('--defaults')) {
    if (!fs.existsSync(envLocalPath)) {
      fs.writeFileSync(envLocalPath, renderEnvContent(defaults, false), 'utf8');
      console.log('已生成默认 .env.local');
    } else {
      console.log('.env.local 已存在，保持原样未覆盖');
    }
    if (!fs.existsSync(envDockerPath)) {
      fs.writeFileSync(envDockerPath, renderEnvContent(defaults, true), 'utf8');
      console.log('已生成默认 .env（Docker）');
    } else {
      console.log('.env 已存在，保持原样未覆盖');
    }
    console.log('配置完成！可执行 start.bat / ./start.sh 启动服务。');
    return;
  }

  const rl = readline.createInterface({ input, output });
  const ask = async (question, defaultVal = '') => {
    const suffix = defaultVal !== '' ? ` [${defaultVal}]` : '';
    const answer = (await rl.question(`${question}${suffix}: `)).trim();
    return answer === '' ? defaultVal : answer;
  };

  try {
    console.log('\n【步骤 1/4】选择写入目标配置文件：');
    console.log('  1) 同时生成 .env.local（本地开发）与 .env（Docker 部署）[推荐]');
    console.log('  2) 仅生成 .env.local（本地 Node 开发）');
    console.log('  3) 仅生成 .env（Docker / 云服务器生产部署）');
    const targetChoice = await ask('请输入序号', '1');

    console.log('\n【步骤 2/4】选择 OpenAI 兼容模型平台：');
    for (const p of PROVIDER_PRESETS) {
      console.log(`  ${p.id}) ${p.label}`);
    }
    const providerChoice = await ask('请输入序号', '1');
    const preset =
      PROVIDER_PRESETS.find((p) => p.id === providerChoice) || PROVIDER_PRESETS[0];

    const cfg = { ...defaults };

    if (preset.skipKey) {
      cfg.AI_BASE_URL = preset.baseUrl;
      cfg.AI_API_KEY = 'your_api_key_here';
      cfg.AI_VISION_MODEL = preset.visionModel;
      cfg.AI_CHAT_MODEL = preset.chatModel;
      cfg.AI_EMBEDDING_MODEL = '';
      console.log('-> 已选择演示保护模式（后续可随时重新运行 npm run setup 或编辑 .env.local / .env 填入服务端 API Key）。');
    } else {
      cfg.AI_BASE_URL = await ask(
        'OpenAI 兼容 Base URL',
        preset.baseUrl || defaults.AI_BASE_URL
      );
      const hasExistingKey =
        defaults.AI_API_KEY && defaults.AI_API_KEY !== 'your_api_key_here';
      const keyPrompt = hasExistingKey
        ? `API Key（直接回车保留当前 ${maskKey(defaults.AI_API_KEY)}）`
        : 'API Key（留空则进入演示保护模式）';
      const rawKey = (await rl.question(`${keyPrompt}: `)).trim();
      cfg.AI_API_KEY = rawKey || (hasExistingKey ? defaults.AI_API_KEY : 'your_api_key_here');

      cfg.AI_VISION_MODEL = await ask('视觉多模态模型名', preset.visionModel);
      cfg.AI_CHAT_MODEL = await ask('文本推理对话模型名', preset.chatModel);
      cfg.AI_EMBEDDING_MODEL = await ask(
        '语义向量模型名（可选，留空走极速词法+BM25 混合 RAG）',
        defaults.AI_EMBEDDING_MODEL
      );
    }

    console.log('\n【步骤 3/4】用户系统、防刷额度与端口：');
    const demoSwitch = await ask(
      '是否开启评委「演示账号一键登录」(true/false)',
      defaults.ENABLE_DEMO_LOGIN
    );
    cfg.ENABLE_DEMO_LOGIN = demoSwitch.toLowerCase() === 'false' ? 'false' : 'true';
    cfg.USER_DAILY_AI_LIMIT = await ask('单用户每日 AI 调用上限', defaults.USER_DAILY_AI_LIMIT);
    cfg.DAILY_REQUEST_LIMIT = await ask('全站每日 AI 调用硬熔断上限', defaults.DAILY_REQUEST_LIMIT);
    cfg.ASSET_BASE_URL = await ask(
      '静态示例图对象存储 / CDN 域名（可选，留空走本地 /samples）',
      defaults.ASSET_BASE_URL
    );
    cfg.APP_PORT = await ask('服务监听端口', defaults.APP_PORT);

    console.log('\n【步骤 4/4】写入配置文件与依赖检查：');
    if (targetChoice === '1' || targetChoice === '2') {
      fs.writeFileSync(envLocalPath, renderEnvContent(cfg, false), 'utf8');
      console.log(`  [已写入] ${envLocalPath}`);
    }
    if (targetChoice === '1' || targetChoice === '3') {
      fs.writeFileSync(envDockerPath, renderEnvContent(cfg, true), 'utf8');
      console.log(`  [已写入] ${envDockerPath}`);
    }

    if (cfg.AI_API_KEY && cfg.AI_API_KEY !== 'your_api_key_here') {
      const doTest = await ask('是否立即测试模型接口连通性？(y/N)', 'y');
      if (doTest.toLowerCase() === 'y') {
        await testConnectivity(cfg);
      }
    }

    if (!fs.existsSync(path.join(ROOT_DIR, 'node_modules'))) {
      const doInstall = await ask('检测到尚未安装 node_modules，是否立即执行 npm install？(Y/n)', 'y');
      if (doInstall.toLowerCase() !== 'n') {
        console.log('正在执行 npm install ...');
        const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
        spawnSync(npmCmd, ['install'], { cwd: ROOT_DIR, stdio: 'inherit' });
      }
    }

    console.log('\n============================================================');
    console.log('配置完成！接下来可以这样启动：');
    if (process.platform === 'win32') {
      console.log('  本地开发 : 运行 start.bat dev（或直接双击 start.bat）');
      console.log('  Docker   : 运行 start.bat docker');
    } else {
      console.log('  Docker 部署（推荐）: ./start.sh docker');
      console.log('  本地开发           : ./start.sh dev');
    }
    console.log(`  浏览器访问         : http://localhost:${cfg.APP_PORT}`);
    console.log('============================================================\n');
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('配置向导出错:', err);
  process.exit(1);
});
