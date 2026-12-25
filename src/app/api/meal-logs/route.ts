import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedUser } from '@/lib/server/auth';
import {
  listUserMealLogs,
  saveUserMealLog,
} from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  verifyMutationRequestOrigin,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MealFoodItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  portionLabel: z.string().max(80),
  estimatedGrams: z.number().finite().min(0).max(10000),
  cookingMethod: z.string().max(48).optional(),
  caloriesKcal: z.number().finite().min(0).max(20000),
  proteinG: z.number().finite().min(0).max(2000),
  fatG: z.number().finite().min(0).max(2000),
  carbG: z.number().finite().min(0).max(2000),
  sugarG: z.number().finite().min(0).max(2000),
  sodiumMg: z.number().finite().min(0).max(100000),
  fiberG: z.number().finite().min(0).max(500).optional(),
  giLevel: z.enum(['low', 'medium', 'high']).optional(),
  riskNote: z.string().max(200).optional(),
});

const MealLogPostSchema = z.object({
  id: z.string().trim().min(1).max(80),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  profileId: z.string().trim().min(1).max(64),
  profileName: z.string().trim().min(1).max(32),
  mealSlot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  title: z.string().trim().min(1).max(80),
  caloriesKcal: z.number().finite().min(0).max(30000),
  energyKj: z.number().finite().min(0).max(130000),
  proteinG: z.number().finite().min(0).max(3000),
  fatG: z.number().finite().min(0).max(3000),
  carbG: z.number().finite().min(0).max(3000),
  sugarG: z.number().finite().min(0).max(3000),
  sodiumMg: z.number().finite().min(0).max(150000),
  fiberG: z.number().finite().min(0).max(1000).default(0),
  portionMultiplier: z.number().finite().positive().max(5).default(1),
  items: z.array(MealFoodItemSchema).max(20).default([]),
  overallRisk: z.enum(['SAFE', 'CAUTION', 'HIGH', 'FATAL']).default('SAFE'),
  createdAt: z.number().finite().nonnegative().optional(),
});

export async function GET(request: Request): Promise<NextResponse> {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 });
  }
  const url = new URL(request.url);
  const dateKey = url.searchParams.get('dateKey') || undefined;
  return NextResponse.json({ mealLogs: listUserMealLogs(user.id, dateKey) });
}

export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = verifyMutationRequestOrigin(request, { requireJson: true });
  if (!originCheck.ok) {
    return NextResponse.json(
      { error: originCheck.error },
      { status: originCheck.status }
    );
  }

  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 });
  }

  const rate = checkSlidingWindowRateLimit(`meal-logs:write:${user.id}`, 30, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { code: 'RATE_LIMITED', error: `打卡写入过于频繁，请 ${rate.retryAfterSec} 秒后再试` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const parsed = MealLogPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: '打卡数据格式无效' }, { status: 400 });
  }

  const now = Date.now();
  const clampedCreatedAt =
    parsed.data.createdAt !== undefined
      ? Math.min(Math.floor(parsed.data.createdAt), now)
      : now;

  const mealLogs = saveUserMealLog(user.id, {
    ...parsed.data,
    createdAt: clampedCreatedAt,
  });
  return NextResponse.json({ mealLogs });
}
