import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  attachSessionCookie,
  createSessionForUser,
  deleteSessionByToken,
  extractSessionTokenFromRequest,
  getUserQuotaInfo,
  registerUserAccount,
} from '@/lib/server/auth';
import { listUserProfiles, listUserScanHistory } from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  getClientIp,
  verifyMutationRequestOrigin,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RegisterSchema = z.object({
  username: z.string().min(2).max(20),
  password: z.string().min(6).max(64),
  displayName: z.string().max(24).optional(),
  email: z.string().max(100).optional(),
});

export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = verifyMutationRequestOrigin(request, { requireJson: true });
  if (!originCheck.ok) {
    return NextResponse.json(
      { error: originCheck.error },
      { status: originCheck.status }
    );
  }

  const ip = getClientIp(request);
  const rate = checkSlidingWindowRateLimit(`auth:register:${ip}`, 8, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `注册请求过于频繁，请在 ${rate.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: '请填写 2~20 位用户名和至少 6 位密码' },
      { status: 400 }
    );
  }

  const outcome = registerUserAccount(parsed.data);
  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.error },
      { status: outcome.status ?? 400 }
    );
  }

  deleteSessionByToken(extractSessionTokenFromRequest(request));

  const session = createSessionForUser(
    outcome.user.id,
    request.headers.get('user-agent')
  );
  const profiles = listUserProfiles(outcome.user.id);
  const history = listUserScanHistory(outcome.user.id);
  const quota = getUserQuotaInfo(outcome.user);

  const response = NextResponse.json(
    {
      user: outcome.user,
      quota,
      profiles,
      history,
    },
    { status: 201 }
  );
  attachSessionCookie(response, session.token, request);
  return response;
}
