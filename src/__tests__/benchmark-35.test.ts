import { describe, expect, it } from 'vitest';
import {
  ALL_35_BENCHMARK_CASES,
  DRUG_BENCHMARK_CASES,
  FOOD_BENCHMARK_CASES,
} from '@/data/benchmark-dataset';
import {
  renderBenchmarkMarkdown,
  runFullBenchmarkSuite,
} from '@/lib/benchmark-runner';

describe('35 组食药全链路量化评测与消融实验回归', () => {
  it('基准数据集完整覆盖 20 组食品 + 15 组药品/跨界 = 35 组独立用例', () => {
    expect(FOOD_BENCHMARK_CASES.length).toBe(20);
    expect(DRUG_BENCHMARK_CASES.length).toBe(15);
    expect(ALL_35_BENCHMARK_CASES.length).toBe(35);
    const uniqueIds = new Set(ALL_35_BENCHMARK_CASES.map((c) => c.id));
    expect(uniqueIds.size).toBe(35);
  });

  it('完整 MediKagami (标准 MCP + 混合 RAG + 安全硬锁) 达到 100% 高危召回与 0% 绿灯误报，且显著优于消融基线', async () => {
    const report = await runFullBenchmarkSuite({ withLiveLlm: false });
    const { naiveKeywordMatcher, hybridRagOnly, fullMediKagamiMcpRag } =
      report.ablationSystems;

    // 1. 完整系统 35/35 精准命中且正向绿灯零误报
    expect(fullMediKagamiMcpRag.criticalRecallPct).toBe(100);
    expect(fullMediKagamiMcpRag.exactRiskAccuracyPct).toBe(100);
    expect(fullMediKagamiMcpRag.conflictRecallPct).toBe(100);
    expect(fullMediKagamiMcpRag.falsePositiveRatePct).toBe(0);
    expect(fullMediKagamiMcpRag.citationAccuracyPct).toBe(100);

    // 2. 消融对比严格验证 MCP + RAG 架构增益
    expect(fullMediKagamiMcpRag.criticalRecallPct).toBeGreaterThan(
      naiveKeywordMatcher.criticalRecallPct
    );
    expect(fullMediKagamiMcpRag.exactRiskAccuracyPct).toBeGreaterThan(
      hybridRagOnly.exactRiskAccuracyPct
    );
    expect(fullMediKagamiMcpRag.conflictRecallPct).toBeGreaterThan(
      hybridRagOnly.conflictRecallPct
    );

    // 3. 安全护栏、RAG 拒引与脏 JSON 门控 100% 通过
    expect(report.safetyAndRobustness.emergency120InterceptRatePct).toBe(100);
    expect(report.safetyAndRobustness.promptInjectionAndOffTopicRatePct).toBe(100);
    expect(report.safetyAndRobustness.ragAliasAndRejectionRatePct).toBe(100);
    expect(report.safetyAndRobustness.dirtyJsonAndQualityGateRatePct).toBe(100);

    // 4. 家庭数字孪生视角秒切延迟严格满足 <50ms 目标
    expect(report.performanceBenchmarks.profileSwitchP95Ms).toBeLessThan(50);

    // 5. Markdown 评测报告可正常渲染
    const md = renderBenchmarkMarkdown(report);
    expect(md).toContain('架构消融实验对比');
    expect(md).toContain('35 组食药基准测试用例明细');
  }, 15000);
});
