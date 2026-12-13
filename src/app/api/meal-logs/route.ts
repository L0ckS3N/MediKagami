import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedUser } from '@/lib/server/auth';
import {
  listUserMealLogs,
  saveUserMealLog,
} from '@/lib/server/profile-repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MealFoodItemSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  portionLabel: z.string().max(80),
  estimatedGrams: z.number().nonnegative(),
  cookingMethod: z.string().max(48).optional(),
  caloriesKcal: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
  carbG: z.number().nonnegative(),
  sugarG: z.number().nonnegative(),
  sodiumMg: z.number().nonnegative(),
  fiberG: z.number().nonnegative().optional(),
  giLevel: z.enum(['low', 'medium', 'high']).optional(),
  riskNote: z.string().max(200).optional(),
});

const MealLogPostSchema = z.object({
  id: z.string().min(1).max(80),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  profileId: z.string().min(1).max(64),
  profileName: z.string().min(1).max(32),
  mealSlot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  title: z.string().min(1).max(80),
  caloriesKcal: z.number().nonnegative(),
  energyKj: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
  carbG: z.number().nonnegative(),
  sugarG: z.number().nonnegative(),
  sodiumMg: z.number().nonnegative(),
  fiberG: z.number().nonnegative().default(0),
  portionMultiplier: z.number().positive().max(5).default(1),
  items: z.array(MealFoodItemSchema).max(20).default([]),
  overallRisk: z.enum(['SAFE', 'CAUTION', 'HIGH', 'FATAL']).default('SAFE'),
  createdAt: z.number().optional(),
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
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 });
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

  const mealLogs = saveUserMealLog(user.id, {
    ...parsed.data,
    createdAt: parsed.data.createdAt ?? Date.now(),
  });
  return NextResponse.json({ mealLogs });
}
