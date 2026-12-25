import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedUser } from '@/lib/server/auth';
import {
  listUserProfiles,
  MAX_USER_PROFILES,
  ProfileLimitExceededError,
  upsertUserProfile,
} from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  verifyMutationRequestOrigin,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MedicationSchema = z.object({
  id: z.string().min(1).max(64),
  brandName: z.string().min(1).max(48),
  activeIngredients: z.array(z.string().min(1).max(40)).max(12),
  dosageNote: z.string().max(64).default(''),
  scheduleHint: z.string().max(64).default(''),
});

const ProfileSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(24),
  roleLabel: z.string().min(1).max(32),
  age: z.number().min(0).max(120),
  avatarEmoji: z.string().max(8).default('🙂'),
  accentColor: z.string().max(24).default('#0F766E'),
  conditions: z.array(z.string().max(32)).max(12).default([]),
  allergens: z.array(z.string().max(32)).max(12).default([]),
  medications: z.array(MedicationSchema).max(20).default([]),
  dailyLimits: z.object({
    sugarGrams: z.number().min(1).max(200),
    sodiumMg: z.number().min(100).max(10000),
    fatGrams: z.number().min(5).max(300),
    energyKj: z.number().min(1000).max(25000),
  }),
  summaryNote: z.string().max(120).default(''),
});

export async function GET(request: Request): Promise<NextResponse> {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录后同步人群档案' }, { status: 401 });
  }
  return NextResponse.json({ profiles: listUserProfiles(user.id) });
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
    return NextResponse.json({ error: '请先登录后保存人群档案' }, { status: 401 });
  }

  const rate = checkSlidingWindowRateLimit(`profiles:write:${user.id}`, 30, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { code: 'RATE_LIMITED', error: `档案保存过于频繁，请 ${rate.retryAfterSec} 秒后再试` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const parsed = ProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: '人群档案数据格式不完整' }, { status: 400 });
  }

  try {
    const profiles = upsertUserProfile(user.id, parsed.data);
    return NextResponse.json({ profiles });
  } catch (err) {
    if (err instanceof ProfileLimitExceededError) {
      return NextResponse.json(
        {
          code: 'PROFILE_LIMIT_EXCEEDED',
          error: `每个账号最多支持保存 ${MAX_USER_PROFILES} 个健康档案，请先删除闲置档案后再新建`,
        },
        { status: 400 }
      );
    }
    throw err;
  }
}
