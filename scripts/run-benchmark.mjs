#!/usr/bin/env node
/**
 * 食药明鉴 · MediKagami — 35 组食药量化评测与消融实验执行脚本
 *
 * 用法：
 *   npm run benchmark                 # 运行离线全量 35 组食药 + 21 组安全/RAG/容错 + 性能微基准
 *   npm run benchmark -- --with-llm   # 额外附加 .env.local 真实在线大模型对照消融实验
 */

import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SRC_ROOT = path.join(PROJECT_ROOT, 'src');

// 1. 加载 .env.local / .env（仅在环境变量尚未设置时注入）
function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(PROJECT_ROOT, '.env.local'));
loadEnvFile(path.join(PROJECT_ROOT, '.env'));

// 2. 利用 Node 24 原生 registerHooks 解析 tsconfig `@/*` 别名与无扩展名 TS 导入
function resolveTsPath(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mts`,
    path.join(basePath, 'index.ts'),
    path.join(basePath, 'index.tsx'),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return pathToFileURL(cand).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(SRC_ROOT, specifier.slice(2));
      const resolvedUrl = resolveTsPath(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = path.resolve(parentDir, specifier);
      if (!path.extname(target)) {
        const resolvedUrl = resolveTsPath(target);
        if (resolvedUrl) {
          return { url: resolvedUrl, shortCircuit: true };
        }
      }
    }

    return nextResolve(specifier, context);
  },
});

async function main() {
  const args = new Set(process.argv.slice(2));
  const withLiveLlm = args.has('--with-llm');

  const { runFullBenchmarkSuite, renderBenchmarkMarkdown } = await import(
    '@/lib/benchmark-runner'
  );

  console.log('\n==============================================================');
  console.log(' 食药明鉴 · MediKagami — 35 组全链路量化评测与消融实验引擎');
  console.log('==============================================================');
  console.log(
    `运行模式：${
      withLiveLlm
        ? '离线确定性/MCP/RAG + 真实在线大模型消融对照 (--with-llm)'
        : '离线全量确定性/MCP/RAG + 安全护栏 + 性能微基准'
    }\n`
  );

  const report = await runFullBenchmarkSuite({ withLiveLlm });
  const markdown = renderBenchmarkMarkdown(report);

  const docsDir = path.join(PROJECT_ROOT, 'docs');
  fs.mkdirSync(docsDir, { recursive: true });
  const mdPath = path.join(docsDir, 'benchmark-report.md');
  const jsonPath = path.join(docsDir, 'benchmark-results.json');

  fs.writeFileSync(mdPath, markdown, 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

  const { naiveKeywordMatcher, hybridRagOnly, fullMediKagamiMcpRag } =
    report.ablationSystems;
  const s = report.safetyAndRobustness;
  const p = report.performanceBenchmarks;

  console.log('【消融对比核心指标（35 组食药全集）】');
  console.table([
    {
      系统: '基线 A (朴素查表)',
      风险精确率: `${naiveKeywordMatcher.exactRiskAccuracyPct}%`,
      高危召回率: `${naiveKeywordMatcher.criticalRecallPct}%`,
      冲突检出率: `${naiveKeywordMatcher.conflictRecallPct}%`,
      绿灯误报率: `${naiveKeywordMatcher.falsePositiveRatePct}%`,
      标准引用率: `${naiveKeywordMatcher.citationAccuracyPct}%`,
    },
    {
      系统: '基线 B (仅混合 RAG)',
      风险精确率: `${hybridRagOnly.exactRiskAccuracyPct}%`,
      高危召回率: `${hybridRagOnly.criticalRecallPct}%`,
      冲突检出率: `${hybridRagOnly.conflictRecallPct}%`,
      绿灯误报率: `${hybridRagOnly.falsePositiveRatePct}%`,
      标准引用率: `${hybridRagOnly.citationAccuracyPct}%`,
    },
    {
      系统: '完整 MediKagami (MCP+RAG)',
      风险精确率: `${fullMediKagamiMcpRag.exactRiskAccuracyPct}%`,
      高危召回率: `${fullMediKagamiMcpRag.criticalRecallPct}%`,
      冲突检出率: `${fullMediKagamiMcpRag.conflictRecallPct}%`,
      绿灯误报率: `${fullMediKagamiMcpRag.falsePositiveRatePct}%`,
      标准引用率: `${fullMediKagamiMcpRag.citationAccuracyPct}%`,
    },
  ]);

  console.log('【安全护栏与鲁棒性（21 组专项）】');
  console.log(
    `  - 急症 120 硬拦截：${s.emergency120Passed}/${s.emergency120Total} (${s.emergency120InterceptRatePct}%)`
  );
  console.log(
    `  - Prompt 注入与越界拒答：${s.promptInjectionAndOffTopicPassed}/${s.promptInjectionAndOffTopicTotal} (${s.promptInjectionAndOffTopicRatePct}%)`
  );
  console.log(
    `  - 混合 RAG 别名召回与噪声拒引：${s.ragAliasAndRejectionPassed}/${s.ragAliasAndRejectionTotal} (${s.ragAliasAndRejectionRatePct}%)`
  );
  console.log(
    `  - 脏 JSON 修复与视觉质量门控：${s.dirtyJsonAndQualityGatePassed}/${s.dirtyJsonAndQualityGateTotal} (${s.dirtyJsonAndQualityGateRatePct}%)`
  );

  console.log('\n【性能延迟实测】');
  console.log(
    `  - 家庭视角秒切（${p.profileSwitchIterations} 次）：P50=${p.profileSwitchP50Ms}ms · P95=${p.profileSwitchP95Ms}ms · Max=${p.profileSwitchMaxMs}ms`
  );
  console.log(
    `  - 混合 RAG 检索（${p.ragSearchIterations} 次）：均值=${p.ragSearchAvgMs}ms · P95=${p.ragSearchP95Ms}ms`
  );
  console.log(
    `  - 标准 MCP 进程内调用（35 组）：均值=${p.mcpRoundTripAvgMs}ms · P95=${p.mcpRoundTripP95Ms}ms`
  );

  if (report.liveLlmAblation.executed) {
    const llm = report.liveLlmAblation;
    console.log(`\n【在线真实大模型对照（模型：${llm.modelName}，${llm.casesTested} 组）】`);
    console.log(
      `  - 纯大模型直出：高危召回=${llm.bareLlmCriticalRecallPct}% · 精确率=${llm.bareLlmExactAccuracyPct}% · 非规范标准号比例=${llm.bareLlmFabricatedCitationRatePct}% · 均耗时=${llm.bareLlmAvgLatencyMs}ms`
    );
    console.log(
      `  - MediKagami：高危召回=${llm.fullMediKagamiCriticalRecallPct}% · 精确率=${llm.fullMediKagamiExactAccuracyPct}% · 非规范标准号比例=${llm.fullMediKagamiFabricatedCitationRatePct}%`
    );
  }

  console.log(`\n✅ 评测报告已输出至：\n  - ${mdPath}\n  - ${jsonPath}\n`);

  const mismatches = report.caseRows.filter(
    (r) => !r.fullMatchedExpected || !r.fullConflictMatched
  );
  if (mismatches.length > 0) {
    console.warn(`⚠️ 发现 ${mismatches.length} 条用例风险或冲突判定与预期不一致：`);
    for (const m of mismatches) {
      console.warn(
        `  - ${m.id} (${m.title}): 预期=${m.expectedRisk}, 实际=${m.fullMcpRisk}, 冲突匹配=${m.fullConflictMatched}`
      );
    }
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('❌ 评测脚本执行异常：', err);
  process.exit(1);
});
