import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  attachSessionCookie,
  authenticateUserCredentials,
  createSessionForUser,
  getUserQuotaInfo,
} from '@/lib/server/auth';
import { listUserProfiles, listUserScanHistory } from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  getClientIp,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LoginSchema = z.object({
  account: z.string().min(1).max(100),
  password: z.string().min(1).max(64),
});

export async function POST(request: Request): Promise<NextResponse> {
  const ip = getClientIp(request);
  const rate = checkSlidingWindowRateLimit(`auth:login:${ip}`, 15, 5 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `登录尝试过多，请在 ${rate.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: '请输入账号和密码' }, { status: 400 });
  }

  const outcome = authenticateUserCredentials(parsed.data);
  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  const session = createSessionForUser(
    outcome.user.id,
    request.headers.get('user-agent')
  );
  const profiles = listUserProfiles(outcome.user.id);
  const history = listUserScanHistory(outcome.user.id);
  const quota = getUserQuotaInfo(outcome.user);

  const response = NextResponse.json({
    user: outcome.user,
    quota,
    profiles,
    history,
  });
  attachSessionCookie(response, session.token, request);
  return response;
}
