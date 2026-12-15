export interface ParsedSseMessage {
  event: string;
  data: unknown;
}

function normalizeSseBuffer(
  prevBuffer: string,
  chunk: string,
  isFinal: boolean
): string {
  let combined = `${prevBuffer}${chunk}`.replace(/\r\n/g, '\n');
  if (isFinal) {
    combined = combined.replace(/\r/g, '\n');
  } else {
    // 保留末尾孤立的 \r，防止跨分片的 \r\n 被误拆成两个换行造成虚假事件边界
    combined = combined.replace(/\r(?!$)/g, '\n');
  }
  return combined;
}

function dispatchSseBlock(
  rawBlock: string,
  onEvent: (msg: ParsedSseMessage) => void
): void {
  if (!rawBlock.trim()) return;

  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of rawBlock.split('\n')) {
    // 按 SSE 规范忽略空行与以冒号开头的注释/心跳行
    if (!line || line.startsWith(':')) continue;

    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    // 按 WHATWG SSE 规范：冒号后若紧跟单个空格，仅剥离这一个前导空格
    let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      eventName = value.trim() || 'message';
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) return;

  const rawData = dataLines.join('\n');
  if (rawData.length === 0) return;

  try {
    onEvent({ event: eventName, data: JSON.parse(rawData) });
  } catch {
    onEvent({ event: eventName, data: rawData });
  }
}

/**
 * 轻量浏览器端 SSE 流读取器（支持 POST fetch 流式响应、CRLF/LF 归一化、多行 data 拼接与 EOF 尾块刷新）
 */
export async function consumeSseResponse(
  response: Response,
  onEvent: (msg: ParsedSseMessage) => void
): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = '';

  const drainCompleteBlocks = () => {
    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const rawBlock = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      dispatchSseBlock(rawBlock, onEvent);
      boundary = buffer.indexOf('\n\n');
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      buffer = normalizeSseBuffer(buffer, chunk, false);
      drainCompleteBlocks();
    }

    // 刷出残余多字节 UTF-8 字符并处理末尾无 \n\n 结束符的最后一个事件块
    const trailing = decoder.decode();
    buffer = normalizeSseBuffer(buffer, trailing, true);
    drainCompleteBlocks();
    if (buffer.trim()) {
      dispatchSseBlock(buffer, onEvent);
    }
  } finally {
    reader.releaseLock();
  }
}
