import { NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSessionForUser,
  deleteSessionByToken,
  extractSessionTokenFromRequest,
  getUserQuotaInfo,
  loginOrCreateIsolatedDemoUser,
} from '@/lib/server/auth';
import { listUserProfiles, listUserScanHistory } from '@/lib/server/profile-repo';
import {
  checkSlidingWindowRateLimit,
  getClientIp,
  verifyMutationRequestOrigin,
} from '@/lib/server/security-gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const originCheck = verifyMutationRequestOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json(
      { error: originCheck.error },
      { status: originCheck.status }
    );
  }

  const ip = getClientIp(request);
  const rate = checkSlidingWindowRateLimit(`auth:demo:${ip}`, 20, 5 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${rate.retryAfterSec} 秒后重试` },
      { status: 429 }
    );
  }

  const outcome = loginOrCreateIsolatedDemoUser();
  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  // 重登销毁旧会话，防止旧会话令牌残存
  deleteSessionByToken(extractSessionTokenFromRequest(request));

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
