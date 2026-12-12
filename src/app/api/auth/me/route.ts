import { NextResponse } from 'next/server';
import { resolveAiConfig } from '@/lib/server/ai-provider';
import {
  getAuthenticatedUser,
  getUserQuotaInfo,
  isDemoLoginEnabled,
} from '@/lib/server/auth';
import { listUserProfiles, listUserScanHistory } from '@/lib/server/profile-repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  const user = getAuthenticatedUser(request);
  const aiConfig = resolveAiConfig();

  if (!user) {
    return NextResponse.json({
      authenticated: false,
      user: null,
      quota: null,
      profiles: null,
      history: null,
      demoLoginEnabled: isDemoLoginEnabled(),
      aiConfigured: aiConfig.configured,
    });
  }

  return NextResponse.json({
    authenticated: true,
    user,
    quota: getUserQuotaInfo(user),
    profiles: listUserProfiles(user.id),
    history: listUserScanHistory(user.id),
    demoLoginEnabled: isDemoLoginEnabled(),
    aiConfigured: aiConfig.configured,
  });
}
