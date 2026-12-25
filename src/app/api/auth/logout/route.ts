import { NextResponse } from 'next/server';
import {
  clearSessionCookie,
  deleteSessionByToken,
  extractSessionTokenFromRequest,
} from '@/lib/server/auth';
import { verifyMutationRequestOrigin } from '@/lib/server/security-gateway';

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

  const token = extractSessionTokenFromRequest(request);
  deleteSessionByToken(token);
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response, request);
  return response;
}
