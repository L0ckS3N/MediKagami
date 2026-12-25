import { NextResponse } from 'next/server';
import { KNOWLEDGE_BASE_STATS } from '@/data/knowledge-base';
import { resolveServerAssetBaseUrl } from '@/lib/media';
import { resolveAiConfig } from '@/lib/server/ai-provider';
import { isDemoLoginEnabled } from '@/lib/server/auth';
import { pingDb } from '@/lib/server/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Docker HEALTHCHECK 与服务只读健康自检接口
 * 不对外暴露用户数、档案数、模型名或原始内部错误栈
 */
export async function GET(): Promise<NextResponse> {
  try {
    // 轻量 SELECT 1 探活 SQLite，避免每次健康检查执行 3 次全表 COUNT(*)
    if (!pingDb()) {
      throw new Error('db_ping_failed');
    }
    const aiConfig = resolveAiConfig();
    return NextResponse.json({
      status: 'ok',
      service: 'MediKagami · 食药明鉴',
      database: {
        engine: 'sqlite',
        connected: true,
      },
      ai: {
        configured: aiConfig.configured,
      },
      assets: {
        remoteConfigured: Boolean(resolveServerAssetBaseUrl()),
      },
      mcp: {
        endpoint: '/api/mcp',
        toolsCount: 5,
      },
      rag: KNOWLEDGE_BASE_STATS,
      demoLoginEnabled: isDemoLoginEnabled(),
      timestamp: Date.now(),
    });
  } catch {
    return NextResponse.json(
      {
        status: 'error',
        error: 'Health check failed',
      },
      { status: 500 }
    );
  }
}
