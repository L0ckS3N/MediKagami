import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedUser } from '@/lib/server/auth';
import {
  listUserScanHistory,
  saveUserScanHistory,
} from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  verifyMutationRequestOrigin,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HistoryPostSchema = z.object({
  id: z.string().trim().min(1).max(80),
  mode: z.enum(['food', 'meal', 'drug']),
  itemTitle: z.string().trim().min(1).max(80),
  profileName: z.string().trim().min(1).max(32),
  overallRisk: z.enum(['SAFE', 'CAUTION', 'HIGH', 'FATAL']),
  sampleId: z.string().max(64).optional(),
  summary: z.string().max(240).optional(),
  createdAt: z.number().finite().nonnegative().optional(),
});

export async function GET(request: Request): Promise<NextResponse> {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 });
  }
  return NextResponse.json({ history: listUserScanHistory(user.id) });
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

  const rate = checkSlidingWindowRateLimit(`history:write:${user.id}`, 30, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { code: 'RATE_LIMITED', error: `历史记录同步过于频繁，请 ${rate.retryAfterSec} 秒后再试` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const parsed = HistoryPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: '历史记录格式无效' }, { status: 400 });
  }

  const now = Date.now();
  const clampedCreatedAt =
    parsed.data.createdAt !== undefined
      ? Math.min(Math.floor(parsed.data.createdAt), now)
      : now;

  const history = saveUserScanHistory(user.id, {
    ...parsed.data,
    createdAt: clampedCreatedAt,
  });
  return NextResponse.json({ history });
}
