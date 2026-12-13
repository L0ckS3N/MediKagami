import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { deleteUserMealLog } from '@/lib/server/profile-repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.length > 80) {
    return NextResponse.json({ error: '无效的打卡记录编号' }, { status: 400 });
  }

  const mealLogs = deleteUserMealLog(user.id, id);
  return NextResponse.json({ mealLogs });
}
