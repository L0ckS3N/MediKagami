import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runAutonomousAgentAnalysis } from '@/lib/server/agent-orchestrator';
import { resolveAiConfig } from '@/lib/server/ai-provider';
import {
  getAuthenticatedUser,
  getUserQuotaInfo,
  recordAiUsageLog,
} from '@/lib/server/auth';
import { saveUserScanHistory } from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  evaluateAiQuotaGate,
  getAnalyzeRateLimitPerMinute,
  getClientIp,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const AnalyzeRequestSchema = z.object({
  inputType: z.enum(['sample', 'text', 'image']),
  mode: z.enum(['food', 'meal', 'drug']).default('food'),
  sampleId: z.string().max(80).optional(),
  rawText: z.string().max(2500).optional(),
  imageDataUrl: z.string().max(1_600_000).optional(),
  profile: z.object({
    id: z.string(),
    name: z.string(),
    roleLabel: z.string(),
    age: z.number(),
    avatarEmoji: z.string(),
    accentColor: z.string(),
    conditions: z.array(z.string()),
    allergens: z.array(z.string()),
    medications: z.array(
      z.object({
        id: z.string(),
        brandName: z.string(),
        activeIngredients: z.array(z.string()),
        dosageNote: z.string(),
        scheduleHint: z.string(),
      })
    ),
    dailyLimits: z.object({
      sugarGrams: z.number(),
      sodiumMg: z.number(),
      fatGrams: z.number(),
      energyKj: z.number(),
    }),
    summaryNote: z.string(),
  }),
  byok: z
    .object({
      baseUrl: z.string().max(300).optional(),
      apiKey: z.string().max(300).optional(),
      visionModel: z.string().max(120).optional(),
      chatModel: z.string().max(120).optional(),
    })
    .optional(),
});

function encodeSse(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(
    `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  );
}

export async function POST(request: Request): Promise<Response> {
  const ip = getClientIp(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求体 JSON 格式不正确' }, { status: 400 });
  }

  const parsed = AnalyzeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: '请求参数不完整，请刷新页面后重试' },
      { status: 400 }
    );
  }

  const payload = parsed.data;
  const user = getAuthenticatedUser(request);

  // 模式 A 权限分层：
  // 1) 未登录访客仅可体验 6 组内置预设样本（纯确定性 MCP+RAG，0 消耗 AI 额度）；
  // 2) 实拍/上传识图与自定义文本深度 AI 检测需登录后使用。
  if (!user && payload.inputType !== 'sample') {
    return NextResponse.json(
      {
        code: 'AUTH_REQUIRED',
        error:
          '登录后即可解锁真实拍照识图、自定义 AI 深度检测与云端人群档案同步（支持评委演示号 1 秒一键登录）',
      },
      { status: 401 }
    );
  }

  // 单 IP 滑动窗口防刷限流（访客查看预设放宽至 30/min，登录 AI 检测按 RATE_LIMIT_PER_MINUTE 控制）
  const perMinLimit = user
    ? Math.max(getAnalyzeRateLimitPerMinute(), payload.inputType === 'sample' ? 18 : getAnalyzeRateLimitPerMinute())
    : 30;
  const rate = checkSlidingWindowRateLimit(
    `analyze:${user ? user.id : ip}`,
    perMinLimit,
    60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      {
        code: 'RATE_LIMITED',
        error: `检测请求过于频繁，请 ${rate.retryAfterSec} 秒后再试`,
      },
      { status: 429 }
    );
  }

  // 登录用户的单日配额与全局硬熔断校验
  const aiConfig = resolveAiConfig(payload.byok);
  const usingOwnByok = aiConfig.source === 'byok';
  let allowLiveAi = false;
  let quotaNotice: string | undefined;

  if (user) {
    const gate = evaluateAiQuotaGate(user, usingOwnByok);
    allowLiveAi = gate.allowLiveAi;
    quotaNotice = gate.message;
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const evt of runAutonomousAgentAnalysis({
          inputType: payload.inputType,
          mode: payload.mode,
          sampleId: payload.sampleId,
          rawText: payload.rawText,
          imageDataUrl: payload.imageDataUrl,
          profile: payload.profile,
          byok: payload.byok,
          allowLiveAi,
          quotaNotice,
          isGuest: !user,
        })) {
          if (evt.type === 'final') {
            // 记录 AI 调用日志（仅真实调用平台模型才扣减日额度）
            if (user) {
              recordAiUsageLog({
                userId: user.id,
                ipAddress: ip,
                endpoint: '/api/analyze',
                runtimeMode:
                  evt.usedLiveAi && !usingOwnByok ? 'live-ai' : 'demo-protection',
              });

              // 云端数据库保存检测摘要（隐私分级：绝不保存原始实拍图片）
              if (!evt.result.emergencyIntercept?.triggered) {
                saveUserScanHistory(user.id, {
                  id: evt.result.id,
                  mode: evt.result.mode,
                  itemTitle: evt.result.itemTitle,
                  profileName: evt.result.profileSnapshotName,
                  overallRisk: evt.result.overallRisk,
                  sampleId: payload.sampleId,
                  summary: evt.result.verdictTitle,
                  createdAt: evt.result.timestamp,
                });
              }
            }

            const updatedQuota = user ? getUserQuotaInfo(user) : null;
            controller.enqueue(
              encodeSse('final', {
                result: evt.result,
                runtimeMode: evt.runtimeMode,
                runtimeNotice: evt.runtimeNotice,
                quota: updatedQuota,
              })
            );
          } else {
            controller.enqueue(encodeSse(evt.type, evt));
          }
        }
      } catch (err) {
        controller.enqueue(
          encodeSse('error', {
            error:
              err instanceof Error ? err.message : '分析过程中发生意外，请稍后重试',
          })
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
