import { NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSessionForUser,
  getUserQuotaInfo,
  loginOrGetDemoUser,
} from '@/lib/server/auth';
import { listUserProfiles, listUserScanHistory } from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  getClientIp,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const ip = getClientIp(request);
  const rate = checkSlidingWindowRateLimit(`auth:demo:${ip}`, 20, 5 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${rate.retryAfterSec} 秒后重试` },
      { status: 429 }
    );
  }

  const outcome = loginOrGetDemoUser();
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
