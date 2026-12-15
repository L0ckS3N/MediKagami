import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { KNOWLEDGE_BASE_STATS } from '@/data/knowledge-base';
import {
  checkSlidingWindowRateLimit,
  getClientIp,
  getMcpRateLimitPerMinute,
} from '@/lib/server/security-gateway';
import { createMediKagamiMcpServer } from '@/mcp/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Last-Event-ID',
};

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

  try {
    await server.connect(transport);
    const res = await transport.handleRequest(request);
    return withCors(res);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'MCP request error';
    return withCors(
      Response.json(
        {
          jsonrpc: '2.0',
          error: { code: -32603, message },
          id: null,
        },
        { status: 500 }
      )
    );
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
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
  return handleMcpRequest(request);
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
