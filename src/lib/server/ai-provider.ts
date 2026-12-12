import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { generateText } from 'ai';
import { jsonrepair } from 'jsonrepair';
import type { z } from 'zod';
import type { ByokConfig } from '@/types/medilens';

export interface ResolvedAiConfig {
  configured: boolean;
  source: 'byok' | 'env' | 'none';
  baseUrl: string;
  apiKey: string;
  visionModel: string;
  chatModel: string;
  embeddingModel: string;
}

function isPlaceholderValue(val: string): boolean {
  const lower = val.trim().toLowerCase();
  if (!lower) return true;
  return (
    lower.includes('your_api_key') ||
    lower.includes('api.example.com') ||
    lower === 'sk-xxx' ||
    lower === 'changeme'
  );
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolveAiConfig(byok?: Partial<ByokConfig> | null): ResolvedAiConfig {
  const envBase = normalizeBaseUrl(process.env.AI_BASE_URL || '');
  const envKey = (process.env.AI_API_KEY || '').trim();
  const envVision = (process.env.AI_VISION_MODEL || 'qwen-vl-plus').trim();
  const envChat = (process.env.AI_CHAT_MODEL || 'qwen-plus').trim();
  const envEmbed = (process.env.AI_EMBEDDING_MODEL || '').trim();

  const byokBase = normalizeBaseUrl(byok?.baseUrl || '');
  const byokKey = (byok?.apiKey || '').trim();

  if (
    byokBase &&
    byokKey &&
    !isPlaceholderValue(byokBase) &&
    !isPlaceholderValue(byokKey) &&
    isSafeHttpUrl(byokBase)
  ) {
    return {
      configured: true,
      source: 'byok',
      baseUrl: byokBase,
      apiKey: byokKey,
      visionModel: byok?.visionModel?.trim() || envVision,
      chatModel: byok?.chatModel?.trim() || envChat,
      embeddingModel: envEmbed,
    };
  }

  if (
    envBase &&
    envKey &&
    !isPlaceholderValue(envBase) &&
    !isPlaceholderValue(envKey) &&
    isSafeHttpUrl(envBase)
  ) {
    return {
      configured: true,
      source: 'env',
      baseUrl: envBase,
      apiKey: envKey,
      visionModel: envVision,
      chatModel: envChat,
      embeddingModel: envEmbed,
    };
  }

  return {
    configured: false,
    source: 'none',
    baseUrl: '',
    apiKey: '',
    visionModel: envVision,
    chatModel: envChat,
    embeddingModel: envEmbed,
  };
}

export function createAiProviderFromConfig(config: ResolvedAiConfig) {
  const provider = createOpenAICompatible({
    name: 'medikagami-openai-compat',
    baseURL: config.baseUrl,
    apiKey: config.apiKey,
  });

  return {
    provider,
    visionModel: provider.chatModel(config.visionModel),
    chatModel: provider.chatModel(config.chatModel),
    embeddingModel: config.embeddingModel
      ? provider.embeddingModel(config.embeddingModel)
      : null,
  };
}

/**
 * 从模型输出中提取并容错修复 JSON（markdown 代码块裁剪 -> jsonrepair 容错修复 -> Zod 强校验）
 */
export function parseStructuredJson<T>(
  rawText: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
):
  | { ok: true; data: T; repaired: boolean }
  | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: '模型返回为空' };
  }

  // 1. 尝试抽取 ```json ... ``` 或最外层 JSON 片段
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstObj = candidate.indexOf('{');
  const firstArr = candidate.indexOf('[');
  const startIdx =
    firstObj === -1
      ? firstArr
      : firstArr === -1
      ? firstObj
      : Math.min(firstObj, firstArr);

  if (startIdx > 0) {
    candidate = candidate.slice(startIdx);
  }

  let parsedObj: unknown;
  let repaired = false;

  try {
    parsedObj = JSON.parse(candidate);
  } catch {
    try {
      const fixed = jsonrepair(candidate);
      parsedObj = JSON.parse(fixed);
      repaired = true;
    } catch (err) {
      return {
        ok: false,
        error: `JSON 容错修复失败: ${err instanceof Error ? err.message : '未知错误'}`,
      };
    }
  }

  const validated = schema.safeParse(parsedObj);
  if (!validated.success) {
    const firstIssue = validated.error.issues[0];
    return {
      ok: false,
      error: `Zod 结构校验失败 (${firstIssue?.path.join('.') || 'root'}): ${firstIssue?.message || '字段不合规'}`,
    };
  }

  return { ok: true, data: validated.data, repaired };
}

export async function testAiProviderConnectivity(
  byok?: Partial<ByokConfig> | null
): Promise<{
  ok: boolean;
  source: ResolvedAiConfig['source'];
  chatModel: string;
  visionModel: string;
  latencyMs: number;
  replyPreview?: string;
  error?: string;
}> {
  const config = resolveAiConfig(byok);
  const started = Date.now();
  if (!config.configured) {
    return {
      ok: false,
      source: 'none',
      chatModel: config.chatModel,
      visionModel: config.visionModel,
      latencyMs: 0,
      error: '尚未配置有效的 OpenAI 兼容接口地址或 API Key',
    };
  }

  try {
    const { chatModel } = createAiProviderFromConfig(config);
    const { text } = await generateText({
      model: chatModel,
      prompt: '请仅回复 OK',
      maxOutputTokens: 16,
      abortSignal: AbortSignal.timeout(10000),
    });

    return {
      ok: true,
      source: config.source,
      chatModel: config.chatModel,
      visionModel: config.visionModel,
      latencyMs: Date.now() - started,
      replyPreview: text.trim().slice(0, 40) || 'OK',
    };
  } catch (err) {
    return {
      ok: false,
      source: config.source,
      chatModel: config.chatModel,
      visionModel: config.visionModel,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : '连通性测试失败',
    };
  }
}
