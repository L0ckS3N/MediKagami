import { NextResponse } from 'next/server';
import { z } from 'zod';
import { KNOWLEDGE_BASE_STATS } from '@/data/knowledge-base';
import {
  resolveAiConfig,
  testAiProviderConnectivity,
} from '@/lib/server/ai-provider';
import { getAuthenticatedUser, isDemoLoginEnabled } from '@/lib/server/auth';
import { getDbStats } from '@/lib/server/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Docker HEALTHCHECK 与服务自检接口
 */
export async function GET(): Promise<NextResponse> {
  try {
    const dbStats = getDbStats();
    const aiConfig = resolveAiConfig();
    return NextResponse.json({
      status: 'ok',
      service: 'MediKagami · 食药明鉴',
      database: {
        engine: 'sqlite',
        connected: true,
        usersCount: dbStats.usersCount,
        profilesCount: dbStats.profilesCount,
      },
      ai: {
        configured: aiConfig.configured,
        source: aiConfig.source,
        chatModel: aiConfig.chatModel,
        visionModel: aiConfig.visionModel,
        embeddingConfigured: Boolean(aiConfig.embeddingModel),
      },
      mcp: {
        endpoint: '/api/mcp',
        toolsCount: 5,
      },
      rag: KNOWLEDGE_BASE_STATS,
      demoLoginEnabled: isDemoLoginEnabled(),
      timestamp: Date.now(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: 'error',
        error: err instanceof Error ? err.message : 'Health check failed',
      },
      { status: 500 }
    );
  }
}

const TestConnectivitySchema = z.object({
  baseUrl: z.string().max(300).optional(),
  apiKey: z.string().max(300).optional(),
  visionModel: z.string().max(120).optional(),
  chatModel: z.string().max(120).optional(),
});

/**
 * 设置弹窗「测试模型接口连通性」（需已登录，防止匿名探测）
 */
export async function POST(request: Request): Promise<NextResponse> {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录后测试模型连通性' }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = TestConnectivitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: '参数格式错误' }, { status: 400 });
  }

  const report = await testAiProviderConnectivity(parsed.data);
  return NextResponse.json(report, { status: report.ok ? 200 : 400 });
}
