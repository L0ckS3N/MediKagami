import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { deleteUserProfile } from '@/lib/server/profile-repo';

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
