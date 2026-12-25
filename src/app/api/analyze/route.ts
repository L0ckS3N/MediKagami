import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  LOCAL_VECTOR_MAX_HINTS,
} from '@/lib/rag-vector-shared';
import { runAutonomousAgentAnalysis } from '@/lib/server/agent-orchestrator';
import { resolveAiConfig } from '@/lib/server/ai-provider';
import {
  getAuthenticatedUser,
  getUserQuotaInfo,
  recordAiUsageLog,
  releaseAiQuotaSlot,
  reserveAiQuotaSlot,
} from '@/lib/server/auth';
import { saveUserScanHistory } from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  getAnalyzeRateLimitPerMinute,
  getClientIp,
  verifyMutationRequestOrigin,
} from '@/lib/server/security-gateway';
import {
  isValidImageDataUrl,
  MAX_IMAGE_DATA_URL_LENGTH,
} from '@/lib/server/vision-extractor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MealFoodItemSchema = z.object({
  id: z.string().max(80),
  name: z.string().min(1).max(80),
  portionLabel: z.string().max(60),
  estimatedGrams: z.number().finite().min(0).max(10000),
  cookingMethod: z.string().max(40).optional(),
  caloriesKcal: z.number().finite().min(0).max(20000),
  proteinG: z.number().finite().min(0).max(2000),
  fatG: z.number().finite().min(0).max(2000),
  carbG: z.number().finite().min(0).max(2000),
  sugarG: z.number().finite().min(0).max(2000),
  sodiumMg: z.number().finite().min(0).max(100000),
  fiberG: z.number().finite().min(0).max(500).optional(),
  giLevel: z.enum(['low', 'medium', 'high']).optional(),
  riskNote: z.string().max(160).optional(),
});

const MealAnalysisSchema = z.object({
  mealTitle: z.string().min(1).max(120),
  mealSlotSuggested: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
  totalCaloriesKcal: z.number().finite().min(0).max(30000),
  totalEnergyKj: z.number().finite().min(0).max(130000),
  totalProteinG: z.number().finite().min(0).max(3000),
  totalFatG: z.number().finite().min(0).max(3000),
  totalCarbG: z.number().finite().min(0).max(3000),
  totalSugarG: z.number().finite().min(0).max(3000),
  totalSodiumMg: z.number().finite().min(0).max(150000),
  totalFiberG: z.number().finite().min(0).max(1000),
  macroRatios: z.object({
    proteinPct: z.number().finite().min(0).max(100),
    fatPct: z.number().finite().min(0).max(100),
    carbPct: z.number().finite().min(0).max(100),
  }),
  items: z.array(MealFoodItemSchema).max(24),
  healthHighlights: z.array(z.string().max(160)).max(12),
  dietaryWarnings: z.array(z.string().max(160)).max(12),
  exerciseEquivalent: z.object({
    briskWalkMin: z.number().finite().min(0).max(10000),
    joggingMin: z.number().finite().min(0).max(10000),
  }),
  confidence: z.number().finite().min(0).max(1),
  estimationNote: z.string().max(300),
  isEstimated: z.boolean(),
});

const NutritionFactsSchema = z.object({
  servingLabel: z.string().max(60),
  energyKj: z.number().finite().min(0).max(130000),
  proteinG: z.number().finite().min(0).max(3000),
  fatG: z.number().finite().min(0).max(3000),
  carbG: z.number().finite().min(0).max(3000),
  sugarG: z.number().finite().min(0).max(3000),
  sodiumMg: z.number().finite().min(0).max(150000),
});

const ExtractedDataSchema = z.object({
  itemTitle: z.string().trim().min(1).max(120),
  itemSubtitle: z.string().max(160).optional(),
  extractedItems: z
    .array(z.string().max(80))
    .max(48)
    .transform((items) => items.map((s) => s.trim()).filter((s) => s.length > 0)),
  drugItems: z
    .array(
      z.object({
        brandName: z.string().trim().min(1).max(80),
        activeIngredients: z
          .array(z.string().max(64))
          .max(12)
          .transform((arr) => arr.map((s) => s.trim()).filter((s) => s.length > 0)),
        singleDoseMg: z.number().finite().nonnegative().max(100000).optional(),
        dailyFreq: z.number().finite().nonnegative().max(100).optional(),
      })
    )
    .max(24)
    .optional(),
  nutrition: NutritionFactsSchema.optional(),
  mealAnalysis: MealAnalysisSchema.optional(),
});

const AnalyzeRequestSchema = z.object({
  inputType: z.enum(['sample', 'text', 'image', 'extracted']),
  mode: z.enum(['food', 'meal', 'drug']).default('food'),
  recordId: z.string().min(1).max(80).optional(),
  sampleId: z.string().max(80).optional(),
  rawText: z.string().max(2500).optional(),
  imageDataUrl: z
    .string()
    .max(MAX_IMAGE_DATA_URL_LENGTH)
    .refine(isValidImageDataUrl, {
      message: '仅支持 JPEG、PNG 或 WebP 格式的 Base64 Data URL 图片',
    })
    .optional(),
  extractedData: ExtractedDataSchema.optional(),
  clientVectorHints: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        score: z.number().finite().min(-1).max(1),
      })
    )
    .max(LOCAL_VECTOR_MAX_HINTS)
    .optional(),
  profile: z.object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(60),
    roleLabel: z.string().max(60),
    age: z.number().finite().min(0).max(130),
    avatarEmoji: z.string().max(16),
    accentColor: z.string().max(32),
    conditions: z
      .array(z.string().max(64))
      .max(16)
      .transform((arr) => arr.map((s) => s.trim()).filter((s) => s.length > 0)),
    allergens: z
      .array(z.string().max(64))
      .max(16)
      .transform((arr) => arr.map((s) => s.trim()).filter((s) => s.length > 0)),
    medications: z
      .array(
        z.object({
          id: z.string().max(80),
          brandName: z.string().trim().min(1).max(80),
          activeIngredients: z
            .array(z.string().max(64))
            .max(12)
            .transform((arr) => arr.map((s) => s.trim()).filter((s) => s.length > 0)),
          dosageNote: z.string().max(120),
          scheduleHint: z.string().max(120),
        })
      )
      .max(24),
    dailyLimits: z.object({
      sugarGrams: z.number().finite().positive().max(1000),
      sodiumMg: z.number().finite().positive().max(50000),
      fatGrams: z.number().finite().positive().max(1000),
      energyKj: z.number().finite().positive().max(100000),
    }),
    summaryNote: z.string().max(200),
  }),
});

function encodeSse(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(
    `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  );
}

export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyMutationRequestOrigin(request, { requireJson: true });
  if (!originCheck.ok) {
    return NextResponse.json(
      { error: originCheck.error },
      { status: originCheck.status }
    );
  }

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
  // 2) 实拍/上传识图、自定义文本与结构化成分复算均需登录后使用。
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

  if (payload.inputType === 'extracted' && !payload.extractedData) {
    return NextResponse.json(
      { error: '缺少结构化成分数据，请重新发起检测' },
      { status: 400 }
    );
  }

  // 单 IP 滑动窗口防刷限流（访客查看预设放宽至 30/min，登录 AI 检测按 RATE_LIMIT_PER_MINUTE 控制）
  const perMinLimit = user
    ? Math.max(
        getAnalyzeRateLimitPerMinute(),
        payload.inputType === 'sample' ? 18 : getAnalyzeRateLimitPerMinute()
      )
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

  // 登录用户的单日配额与全局硬熔断原子预占（仅在服务端已配置 AI Key 时预占，避免演示保护模式无意义的 SQLite 预占再释放）
  const aiConfig = resolveAiConfig();
  let allowLiveAi = false;
  let quotaNotice: string | undefined;
  let reservationId: number | null = null;

  if (user && aiConfig.configured) {
    const reservation = reserveAiQuotaSlot({
      userId: user.id,
      ipAddress: ip,
      endpoint: '/api/analyze',
      user,
    });
    if (reservation.allowed) {
      allowLiveAi = true;
      reservationId = reservation.reservationId;
    } else {
      allowLiveAi = false;
      quotaNotice = reservation.message;
    }
  }

  const streamAbort = new AbortController();
  const onRequestAbort = () => {
    streamAbort.abort();
  };
  if (request.signal.aborted) {
    streamAbort.abort();
  } else {
    request.signal.addEventListener('abort', onRequestAbort, { once: true });
  }

  let visionAiCalled = false;
  let llmDispatched = false;
  let streamedAiDelta = false;
  let slotSettled = false;

  const settleQuotaSlot = (usedLiveAi: boolean) => {
    if (slotSettled || !user) return;
    slotSettled = true;
    const consumed =
      usedLiveAi || visionAiCalled || llmDispatched || streamedAiDelta;
    if (reservationId !== null) {
      if (!consumed) {
        releaseAiQuotaSlot(reservationId, 'demo-protection');
      }
    } else if (!consumed) {
      recordAiUsageLog({
        userId: user.id,
        ipAddress: ip,
        endpoint: '/api/analyze',
        runtimeMode: 'demo-protection',
      });
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const safeEnqueue = (chunk: Uint8Array) => {
        if (streamAbort.signal.aborted) return;
        try {
          controller.enqueue(chunk);
        } catch {
          streamAbort.abort();
        }
      };

      try {
        for await (const evt of runAutonomousAgentAnalysis({
          inputType: payload.inputType,
          mode: payload.mode,
          sampleId: payload.sampleId,
          rawText: payload.rawText,
          imageDataUrl: payload.imageDataUrl,
          extractedData: payload.extractedData,
          clientVectorHints: payload.clientVectorHints,
          profile: payload.profile,
          allowLiveAi,
          quotaNotice,
          isGuest: !user,
          abortSignal: streamAbort.signal,
          onVisionAiCalled: () => {
            visionAiCalled = true;
          },
          onLlmDispatched: () => {
            llmDispatched = true;
          },
        })) {
          if (streamAbort.signal.aborted) break;

          if (evt.type === 'ai_delta') {
            streamedAiDelta = true;
            safeEnqueue(encodeSse(evt.type, evt));
          } else if (evt.type === 'final') {
            // 结算预占配额：若未实际消耗云端视觉/语言模型则自动降级释放槽位
            settleQuotaSlot(evt.usedLiveAi);

            // 云端数据库保存检测摘要（隐私分级：绝不保存原始实拍图片；内置预设浏览与切人群复算 extracted 不重复写入云端孤儿记录）
            const canonicalRecordId = payload.recordId || evt.result.id;
            const shouldPersistCloudHistory =
              Boolean(user) &&
              (payload.inputType === 'text' || payload.inputType === 'image') &&
              !evt.result.emergencyIntercept?.triggered;

            if (user && shouldPersistCloudHistory) {
              const cloudItemTitle =
                payload.inputType === 'image' &&
                !evt.result.itemTitle.startsWith('实拍检测：')
                  ? `实拍检测：${evt.result.itemTitle}`
                  : evt.result.itemTitle;
              saveUserScanHistory(user.id, {
                id: canonicalRecordId,
                mode: evt.result.mode,
                itemTitle: cloudItemTitle,
                profileName: evt.result.profileSnapshotName,
                overallRisk: evt.result.overallRisk,
                sampleId: payload.sampleId,
                summary: evt.result.verdictTitle,
                createdAt: evt.result.timestamp,
              });
            }

            const updatedQuota = user ? getUserQuotaInfo(user) : null;
            safeEnqueue(
              encodeSse('final', {
                result: evt.result,
                recordId: canonicalRecordId,
                runtimeMode: evt.runtimeMode,
                runtimeNotice: evt.runtimeNotice,
                quota: updatedQuota,
              })
            );
          } else {
            safeEnqueue(encodeSse(evt.type, evt));
          }
        }
      } catch {
        if (!streamAbort.signal.aborted) {
          safeEnqueue(
            encodeSse('error', {
              error: '分析过程中发生意外，请稍后重试',
            })
          );
        }
      } finally {
        request.signal.removeEventListener('abort', onRequestAbort);
        settleQuotaSlot(false);
        try {
          controller.close();
        } catch {
          // stream already closed or cancelled
        }
      }
    },
    cancel() {
      streamAbort.abort();
      request.signal.removeEventListener('abort', onRequestAbort);
      settleQuotaSlot(false);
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
