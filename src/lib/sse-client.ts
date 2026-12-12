export interface ParsedSseMessage {
  event: string;
  data: unknown;
}

/**
 * 轻量浏览器端 SSE 流读取器（支持 POST fetch 流式响应与 AbortSignal 取消）
 */
export async function consumeSseResponse(
  response: Response,
  onEvent: (msg: ParsedSseMessage) => void
): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const rawBlock = buffer.slice(0, boundary).trim();
      buffer = buffer.slice(boundary + 2);

      if (rawBlock) {
        let eventName = 'message';
        const dataLines: string[] = [];
        for (const line of rawBlock.split('\n')) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        const rawData = dataLines.join('\n');
        if (rawData) {
          try {
            onEvent({ event: eventName, data: JSON.parse(rawData) });
          } catch {
            onEvent({ event: eventName, data: rawData });
          }
        }
      }

      boundary = buffer.indexOf('\n\n');
    }
  }
}
