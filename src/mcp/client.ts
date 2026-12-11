import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMediKagamiMcpServer } from './server';

/**
 * 进程内标准 MCP Client（基于官方 InMemoryTransport）
 *
 * 完整走标准 JSON-RPC 2.0 MCP 协议握手（initialize -> listTools / callTool / readResource），
 * 零子进程开销、极低内存占用，完美适配 2C4G 服务器与 Serverless 环境。
 */
export async function withInMemoryMcpClient<T>(
  runner: (client: Client) => Promise<T>
): Promise<T> {
  const server = createMediKagamiMcpServer();
  const client = new Client(
    { name: 'medikagami-nextjs-agent', version: '1.0.0' },
    { capabilities: {} }
  );

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  try {
    return await runner(client);
  } finally {
    await client.close();
    await server.close();
  }
}

export async function listMediKagamiMcpTools() {
  return withInMemoryMcpClient(async (client) => {
    const result = await client.listTools();
    return result.tools;
  });
}

export async function callMediKagamiMcpTool<T = Record<string, unknown>>(
  name: string,
  args: Record<string, unknown>
): Promise<{
  rawText: string;
  parsed: T;
  isError: boolean;
}> {
  return withInMemoryMcpClient(async (client) => {
    const res = await client.callTool({ name, arguments: args });
    const contentList = Array.isArray(res.content) ? res.content : [];
    const textBlock = contentList.find(
      (item): item is { type: 'text'; text: string } =>
        typeof item === 'object' &&
        item !== null &&
        'type' in item &&
        item.type === 'text' &&
        'text' in item
    );
    const rawText = textBlock?.text ?? '{}';
    let parsed: T;
    try {
      parsed = JSON.parse(rawText) as T;
    } catch {
      parsed = { text: rawText } as T;
    }
    return {
      rawText,
      parsed,
      isError: Boolean(res.isError),
    };
  });
}
