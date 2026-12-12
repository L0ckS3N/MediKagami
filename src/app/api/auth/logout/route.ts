import { NextResponse } from 'next/server';
import {
  clearSessionCookie,
  deleteSessionByToken,
  extractSessionTokenFromRequest,
} from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const token = extractSessionTokenFromRequest(request);
  deleteSessionByToken(token);
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response, request);
  return response;
}
