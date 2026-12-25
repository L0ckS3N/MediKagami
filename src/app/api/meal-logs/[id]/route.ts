import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { deleteUserMealLog } from '@/lib/server/profile-repo';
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

  const rate = checkSlidingWindowRateLimit(`meal-logs:write:${user.id}`, 30, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { code: 'RATE_LIMITED', error: `操作过于频繁，请 ${rate.retryAfterSec} 秒后再试` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { id } = await context.params;
  if (!id || id.length > 80) {
    return NextResponse.json({ error: '无效的打卡记录编号' }, { status: 400 });
  }

  const mealLogs = deleteUserMealLog(user.id, id);
  return NextResponse.json({ mealLogs });
}
