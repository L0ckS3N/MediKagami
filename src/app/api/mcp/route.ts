import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { KNOWLEDGE_BASE_STATS } from '@/data/knowledge-base';
import {
  checkSlidingWindowRateLimit,
  getClientIp,
  getMcpRateLimitPerMinute,
} from '@/lib/server/security-gateway';
import {
  createMediKagamiMcpServer,
  MAX_MCP_REQUEST_BODY_BYTES,
} from '@/mcp/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
};

function payloadTooLargeResponse(): Response {
  return withCors(
    Response.json(
      {
        jsonrpc: '2.0',
        error: {
          code: -32600,
          message: `MCP 请求体过大，单次请求上限为 ${Math.round(MAX_MCP_REQUEST_BODY_BYTES / 1024)} KB`,
        },
        id: null,
      },
      { status: 413 }
    )
  );
}

/**
 * 流式读取并强限制 POST 请求体字节数（防止免鉴权超大 JSON DoS/OOM，同时防伪造或缺失 Content-Length）
 */
async function readBoundedMcpRequest(
  request: Request
): Promise<{ ok: true; request: Request } | { ok: false; response: Response }> {
  const declaredLen = request.headers.get('content-length');
  if (declaredLen !== null) {
    const parsedLen = Number.parseInt(declaredLen, 10);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_MCP_REQUEST_BODY_BYTES) {
      return { ok: false, response: payloadTooLargeResponse() };
    }
  }

  if (!request.body) {
    return { ok: true, request };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_MCP_REQUEST_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return { ok: false, response: payloadTooLargeResponse() };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const headers = new Headers(request.headers);
  headers.set('content-length', String(totalBytes));
  const boundedRequest = new Request(request.url, {
    method: request.method,
    headers,
    body: combined,
  });
  return { ok: true, request: boundedRequest };
}

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * 标准 MCP Streamable HTTP 端点（无状态模式：零持久会话内存占用，极度友好 2C4G 与 Serverless）
 * 可直接被 MCP Inspector / Cursor / Claude Desktop 通过 http://<host>/api/mcp 接入核验！
 */
async function handleMcpRequest(request: Request): Promise<Response> {
  const server = createMediKagamiMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  let closed = false;
  const cleanup = async () => {
    if (closed) return;
    closed = true;
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  };

  try {
    await server.connect(transport);
    const res = await transport.handleRequest(request);
    const contentType = res.headers.get('content-type') || '';

    // 若返回 SSE 流（如 GET /api/mcp 带 Accept: text/event-stream），严禁在返回前立即 close 切断流，
    // 改为跟随流结束、客户端断开或请求 abort 再释放 transport 与 server（防定时 keep-alive 泄漏）。
    if (contentType.includes('text/event-stream') && res.body) {
      const upstreamReader = res.body.getReader();
      const onAbort = () => {
        void upstreamReader.cancel().catch(() => {});
        void cleanup();
      };
      if (request.signal.aborted) {
        onAbort();
      } else {
        request.signal.addEventListener('abort', onAbort, { once: true });
      }

      const managedBody = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const { done, value } = await upstreamReader.read();
            if (done) {
              request.signal.removeEventListener('abort', onAbort);
              await cleanup();
              controller.close();
              return;
            }
            if (value) {
              controller.enqueue(value);
            }
          } catch {
            request.signal.removeEventListener('abort', onAbort);
            await cleanup();
            try {
              controller.close();
            } catch {
              // controller already closed
            }
          }
        },
        async cancel() {
          request.signal.removeEventListener('abort', onAbort);
          await upstreamReader.cancel().catch(() => {});
          await cleanup();
        },
      });

      return withCors(
        new Response(managedBody, {
          status: res.status,
          statusText: res.statusText,
          headers: res.headers,
        })
      );
    }

    await cleanup();
    return withCors(res);
  } catch {
    await cleanup();
    return withCors(
      Response.json(
        {
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal MCP server error' },
          id: null,
        },
        { status: 500 }
      )
    );
  }
}

function enforceMcpRateLimit(request: Request): Response | null {
  const ip = getClientIp(request);
  const rate = checkSlidingWindowRateLimit(
    `mcp:${ip}`,
    getMcpRateLimitPerMinute(),
    60 * 1000
  );
  if (!rate.allowed) {
    return withCors(
      Response.json(
        {
          jsonrpc: '2.0',
          error: {
            code: -32029,
            message: `MCP 请求过于频繁，请 ${rate.retryAfterSec} 秒后再试`,
          },
          id: null,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rate.retryAfterSec),
          },
        }
      )
    );
  }
  return null;
}

export async function POST(request: Request): Promise<Response> {
  const limited = enforceMcpRateLimit(request);
  if (limited) return limited;
  const bounded = await readBoundedMcpRequest(request);
  if (!bounded.ok) return bounded.response;
  return handleMcpRequest(bounded.request);
}

/**
 * 便于浏览器/评审直接 GET 访问 /api/mcp 快速查看端点自检元数据；
 * 若客户端带 Accept: text/event-stream 则按 MCP Streamable HTTP 规范转交传输层。
 */
export async function GET(request: Request): Promise<Response> {
  const limited = enforceMcpRateLimit(request);
  if (limited) return limited;

  const accept = request.headers.get('accept') || '';
  if (accept.includes('text/event-stream')) {
    return handleMcpRequest(request);
  }

  return withCors(
    Response.json({
      service: 'MediKagami · 食药明鉴 Standard MCP Server',
      protocol: 'Model Context Protocol (Streamable HTTP, stateless)',
      endpoint: '/api/mcp',
      tools: [
        'query_gb2760_additive',
        'check_drug_interaction',
        'check_food_drug_interaction',
        'calc_nutrition_nrv',
        'export_med_schedule_ics',
      ],
      resources: [
        'medikagami://standards/gb2760-2024',
        'medikagami://pharmacopoeia/drug-conflicts',
        'medikagami://clinical/food-drug-interactions',
      ],
      prompts: ['family-safety-audit'],
      knowledgeBaseStats: KNOWLEDGE_BASE_STATS,
      inspectorHint:
        '使用 npx @modelcontextprotocol/inspector 选择 Streamable HTTP 并填入本 URL 即可直连调试',
    })
  );
}

export async function DELETE(request: Request): Promise<Response> {
  const limited = enforceMcpRateLimit(request);
  if (limited) return limited;
  return handleMcpRequest(request);
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
