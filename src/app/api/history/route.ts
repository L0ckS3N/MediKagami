import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedUser } from '@/lib/server/auth';
import {
  listUserScanHistory,
  saveUserScanHistory,
} from '@/lib/server/profile-repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HistoryPostSchema = z.object({
  id: z.string().min(1).max(80),
  mode: z.enum(['food', 'meal', 'drug']),
  itemTitle: z.string().min(1).max(80),
  profileName: z.string().min(1).max(32),
  overallRisk: z.enum(['SAFE', 'CAUTION', 'HIGH', 'FATAL']),
  sampleId: z.string().max(64).optional(),
  summary: z.string().max(240).optional(),
  createdAt: z.number().optional(),
});

export async function GET(request: Request): Promise<NextResponse> {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 });
  }
  return NextResponse.json({ history: listUserScanHistory(user.id) });
}

export async function POST(request: Request): Promise<NextResponse> {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const parsed = HistoryPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: '历史记录格式无效' }, { status: 400 });
  }

  const history = saveUserScanHistory(user.id, parsed.data);
  return NextResponse.json({ history });
}
