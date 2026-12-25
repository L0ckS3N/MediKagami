import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { streamTextMock } = vi.hoisted(() => ({
  streamTextMock: vi.fn(),
}));

vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ai')>();
  return {
    ...actual,
    streamText: streamTextMock,
  };
});

import { POST as analyzePost } from '@/app/api/analyze/route';
import { POST as chatPost } from '@/app/api/chat/route';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import {
  createSessionForUser,
  getUserQuotaInfo,
  registerUserAccount,
  SESSION_COOKIE_NAME,
} from '@/lib/server/auth';
import { resetDatabaseForTests } from '@/lib/server/db';
import { resetRateLimitersForTests } from '@/lib/server/security-gateway';

const [YOUTH_PROFILE] = DEFAULT_FAMILY_PROFILES;

async function readSseEvents(
  response: Response
): Promise<Array<{ event: string; data: Record<string, unknown> }>> {
  const raw = await response.text();
  const blocks = raw.split('\n\n').filter((b) => b.trim().length > 0);
  return blocks.map((block) => {
    let event = 'message';
    let dataStr = '{}';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      if (line.startsWith('data:')) dataStr = line.slice(5).trim();
    }
    return { event, data: JSON.parse(dataStr) as Record<string, unknown> };
  });
}

function makeChatBody(question = '这份报告需要注意什么？') {
  return {
    question,
    reportContext: {
      itemTitle: '鲜榨红西柚气泡饮',
      mode: 'food' as const,
      overallRisk: 'HIGH' as const,
      verdictTitle: '高危警示',
      verdictSummary: '单份含糖过高',
      profileName: '青年',
      profileAge: 22,
      conditions: ['控糖减脂'],
      allergens: [],
      medications: [],
      dailySugarLimit: 25,
      dailySodiumLimit: 2000,
      conflicts: [],
      recommendations: ['建议换无糖气泡水'],
      saferAlternatives: ['无糖气泡水'],
    },
  };
}

describe('P1-4: fullStream 错误分片捕获与派发即锁额度（防首字前断连白嫖）', () => {
  const prevBaseUrl = process.env.AI_BASE_URL;
  const prevApiKey = process.env.AI_API_KEY;
  const prevChatModel = process.env.AI_CHAT_MODEL;

  beforeEach(() => {
    resetDatabaseForTests(':memory:');
    resetRateLimitersForTests();
    streamTextMock.mockReset();
    process.env.AI_BASE_URL = 'https://mock-llm.local/v1';
    process.env.AI_API_KEY = 'sk-mock-valid-test-key-123456';
    process.env.AI_CHAT_MODEL = 'mock-chat-model';
  });

  afterEach(() => {
    if (prevBaseUrl === undefined) delete process.env.AI_BASE_URL;
    else process.env.AI_BASE_URL = prevBaseUrl;
    if (prevApiKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = prevApiKey;
    if (prevChatModel === undefined) delete process.env.AI_CHAT_MODEL;
    else process.env.AI_CHAT_MODEL = prevChatModel;
  });

  it('/api/analyze 在 streamText 派发后首字前断连，配额不可退还（防白嫖）', async () => {
    const reg = registerUserAccount({ username: 'analyze_abort_u', password: 'Password123' });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const session = createSessionForUser(reg.user.id, 'Vitest');
    const abortCtrl = new AbortController();

    streamTextMock.mockImplementation((opts: { abortSignal?: AbortSignal }) => {
      // 模拟首字返回前客户端立即断开连接
      queueMicrotask(() => abortCtrl.abort());
      return {
        fullStream: (async function* () {
          await new Promise<void>((resolve) => {
            if (opts.abortSignal?.aborted) {
              resolve();
              return;
            }
            opts.abortSignal?.addEventListener('abort', () => resolve(), { once: true });
          });
        })(),
      };
    });

    const res = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
        },
        body: JSON.stringify({
          inputType: 'text',
          mode: 'food',
          rawText: '配料：水、白砂糖、脱氢乙酸钠',
          profile: YOUTH_PROFILE,
        }),
        signal: abortCtrl.signal,
      })
    );
    expect(res.status).toBe(200);
    await res.text();

    expect(streamTextMock).toHaveBeenCalledTimes(1);
    expect(getUserQuotaInfo(reg.user).usedToday).toBe(1);
  });

  it('/api/chat 在 streamText 派发后首字前断连，配额不可退还（防白嫖）', async () => {
    const reg = registerUserAccount({ username: 'chat_abort_u', password: 'Password123' });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const session = createSessionForUser(reg.user.id, 'Vitest');
    const abortCtrl = new AbortController();

    streamTextMock.mockImplementation((opts: { abortSignal?: AbortSignal }) => {
      queueMicrotask(() => abortCtrl.abort());
      return {
        fullStream: (async function* () {
          await new Promise<void>((resolve) => {
            if (opts.abortSignal?.aborted) {
              resolve();
              return;
            }
            opts.abortSignal?.addEventListener('abort', () => resolve(), { once: true });
          });
        })(),
      };
    });

    const res = await chatPost(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
        },
        body: JSON.stringify(makeChatBody()),
        signal: abortCtrl.signal,
      })
    );
    expect(res.status).toBe(200);
    await res.text();

    expect(streamTextMock).toHaveBeenCalledTimes(1);
    expect(getUserQuotaInfo(reg.user).usedToday).toBe(1);
  });

  it('/api/analyze 捕获 fullStream 中的 { type: "error" } 分片（首字前与吐字后均准确降级 demo-protection）', async () => {
    const reg = registerUserAccount({ username: 'analyze_err_u', password: 'Password123' });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const session = createSessionForUser(reg.user.id, 'Vitest');

    // Case 1: 首字前直接吐出 error part
    streamTextMock.mockImplementationOnce(() => ({
      fullStream: (async function* () {
        yield { type: 'error', error: new Error('429 Upstream Rate Limited') };
      })(),
    }));

    const res1 = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
        },
        body: JSON.stringify({
          inputType: 'text',
          mode: 'food',
          rawText: '配料：水、白砂糖',
          profile: YOUTH_PROFILE,
        }),
      })
    );
    const events1 = await readSseEvents(res1);
    const final1 = events1.find((e) => e.event === 'final');
    expect(final1?.data.runtimeMode).toBe('demo-protection');
    expect(String(final1?.data.runtimeNotice ?? '')).toContain('确定性');

    // Case 2: 吐出半截文本后上游报错 -> 绝不误标 live-ai，且清除半截 aiInsight
    streamTextMock.mockImplementationOnce(() => ({
      fullStream: (async function* () {
        yield { type: 'text-delta', text: '这是一段尚未说完的半截话' };
        yield { type: 'error', error: new Error('500 Upstream Crashed') };
      })(),
    }));

    const res2 = await analyzePost(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
        },
        body: JSON.stringify({
          inputType: 'text',
          mode: 'food',
          rawText: '配料：水、白砂糖',
          profile: YOUTH_PROFILE,
        }),
      })
    );
    const events2 = await readSseEvents(res2);
    const final2 = events2.find((e) => e.event === 'final');
    expect(final2?.data.runtimeMode).toBe('demo-protection');
    expect((final2?.data.result as { aiInsight?: string }).aiInsight).toBeUndefined();
  });

  it('/api/chat 捕获 fullStream 半途 { type: "error" } 分片，降级完整确定性回复且标为 demo-protection', async () => {
    const reg = registerUserAccount({ username: 'chat_err_u', password: 'Password123' });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const session = createSessionForUser(reg.user.id, 'Vitest');

    streamTextMock.mockImplementationOnce(() => ({
      fullStream: (async function* () {
        yield { type: 'text-delta', text: '半截内容' };
        yield { type: 'error', error: new Error('502 Bad Gateway') };
      })(),
    }));

    const res = await chatPost(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
        },
        body: JSON.stringify(makeChatBody()),
      })
    );
    expect(res.status).toBe(200);
    const events = await readSseEvents(res);
    const finalEvt = events.find((e) => e.event === 'final');
    expect(finalEvt?.data.runtimeMode).toBe('demo-protection');
    expect(String(finalEvt?.data.text ?? '')).toContain('鏡音');
    expect(String(finalEvt?.data.text ?? '')).not.toContain('半截内容');
  });
});
