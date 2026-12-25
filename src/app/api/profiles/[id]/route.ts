import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { deleteUserProfile } from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  verifyMutationRequestOrigin,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const originCheck = verifyMutationRequestOrigin(request);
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

  const rate = checkSlidingWindowRateLimit(`profiles:write:${user.id}`, 30, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { code: 'RATE_LIMITED', error: `操作过于频繁，请 ${rate.retryAfterSec} 秒后再试` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: '缺少成员 ID' }, { status: 400 });
  }

  const outcome = deleteUserProfile(user.id, id);
  if (!outcome.deleted) {
    if (outcome.reason === 'not_found') {
      return NextResponse.json(
        { error: '未找到对应的健康档案', profiles: outcome.profiles },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: '至少保留一个健康档案', profiles: outcome.profiles },
      { status: 400 }
    );
  }

  return NextResponse.json({ deleted: true, profiles: outcome.profiles });
}
