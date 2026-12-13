import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { listUserProfiles, upsertUserProfile } from '@/lib/server/profile-repo';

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
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录后保存人群档案' }, { status: 401 });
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

  const profiles = upsertUserProfile(user.id, parsed.data);
  return NextResponse.json({ profiles });
}
