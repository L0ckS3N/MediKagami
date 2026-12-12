import { generateText } from 'ai';
import { z } from 'zod';
import type { NutritionFacts, QualityRejection, ScanMode } from '@/types/medilens';
import {
  createAiProviderFromConfig,
  parseStructuredJson,
  type ResolvedAiConfig,
} from './ai-provider';

export const VisionExtractionSchema = z.object({
  isFoodOrDrug: z.boolean(),
  imageQuality: z.enum(['clear', 'blurry', 'glare', 'irrelevant', 'unreadable']),
  confidence: z.number().min(0).max(1).default(0.8),
  rejectionReason: z.string().optional(),
  retakeTips: z.array(z.string()).optional(),
  detectedMode: z.enum(['food', 'drug']).default('food'),
  itemTitle: z.string().default('未命名检测样本'),
  itemSubtitle: z.string().optional(),
  extractedItems: z.array(z.string()).default([]),
  drugItems: z
    .array(
      z.object({
        brandName: z.string(),
        activeIngredients: z.array(z.string()).default([]),
        singleDoseMg: z.number().optional(),
        dailyFreq: z.number().optional(),
      })
    )
    .optional(),
  nutrition: z
    .object({
      servingLabel: z.string().default('每 100g/100mL'),
      energyKj: z.number().nonnegative().default(0),
      proteinG: z.number().nonnegative().default(0),
      fatG: z.number().nonnegative().default(0),
      carbG: z.number().nonnegative().default(0),
      sugarG: z.number().nonnegative().default(0),
      sodiumMg: z.number().nonnegative().default(0),
    })
    .nullable()
    .optional(),
});

export type VisionExtractionData = z.infer<typeof VisionExtractionSchema>;

export type VisionExtractionOutcome =
  | {
      status: 'ok';
      data: VisionExtractionData;
      repairedJson: boolean;
      retried: boolean;
      durationMs: number;
    }
  | {
      status: 'rejected';
      rejection: QualityRejection;
      durationMs: number;
    }
  | {
      status: 'error';
      error: string;
      durationMs: number;
    };

function buildVisionPrompt(preferredMode: ScanMode, userHint?: string): string {
  return [
    '你是「食药明鉴 · MediKagami」的精密视觉结构化提取引擎。',
    '请仔细审视图片，首先执行【图像清晰度与领域相关性质量门控】，然后严格仅输出一个 JSON 对象（不要输出解释性文字）。',
    '',
    '【质量门控判定标准】',
    '1. 若图片不是食品包装/配料表/营养成分表，也不是药品盒/说明书/药板，设置 isFoodOrDrug=false, imageQuality="irrelevant"。',
    '2. 若图片严重模糊、对焦不清、强反光遮挡文字，导致无法可靠辨认配料或药名，设置 imageQuality="blurry" 或 "glare" 或 "unreadable"，绝不要编造配料或药名！',
    '3. 若图片清晰可辨认，设置 isFoodOrDrug=true, imageQuality="clear"，并准确提取全部配料/活性成分及营养成分表。',
    '',
    `用户当前偏好模式参考：${preferredMode === 'drug' ? '药品/多药检测' : '食品配料检测'}${userHint ? `；补充文字：${userHint}` : ''}。`,
    '',
    '严格返回以下 JSON 结构：',
    '{',
    '  "isFoodOrDrug": true,',
    '  "imageQuality": "clear",',
    '  "confidence": 0.92,',
    '  "rejectionReason": "",',
    '  "retakeTips": ["如拒答，给出 2~3 条拍摄改进建议"],',
    '  "detectedMode": "food" 或 "drug",',
    '  "itemTitle": "商品或药品名称",',
    '  "itemSubtitle": "简短特征描述",',
    '  "extractedItems": ["配料1", "添加剂2", "活性成分3"],',
    '  "drugItems": [{"brandName": "药品名", "activeIngredients": ["有效成分1"]}],',
    '  "nutrition": {"servingLabel": "每100g", "energyKj": 0, "proteinG": 0, "fatG": 0, "carbG": 0, "sugarG": 0, "sodiumMg": 0}',
    '}',
  ].join('\n');
}

function buildDefaultRetakeTips(quality: QualityRejection['imageQuality']): string[] {
  if (quality === 'irrelevant') {
    return [
      '请对准食品包装背面的“配料表 / 营养成分表”或药品盒“成分 / 通用名”区域拍摄',
      '支持一次拍下 2~4 盒在服药品盒进行多药冲突检测',
    ];
  }
  if (quality === 'glare') {
    return [
      '请稍微倾斜包装袋 15°~30° 避开灯光直射反光',
      '尽量在自然柔和光线下关闭闪光灯重拍',
    ];
  }
  return [
    '请保持手机距离包装 15~25cm，轻点屏幕对焦文字后再拍摄',
    '确保配料表或药盒“成分”字样完整落在画面中央',
  ];
}

export function evaluateVisionQualityGate(
  data: VisionExtractionData
): QualityRejection | null {
  const hasAnyItem =
    data.extractedItems.length > 0 || (data.drugItems?.length ?? 0) > 0;

  if (!data.isFoodOrDrug || data.imageQuality === 'irrelevant') {
    return {
      rejected: true,
      imageQuality: 'irrelevant',
      reason:
        data.rejectionReason?.trim() ||
        '未在图片中识别到食品配料表、营养成分表或药品包装信息。',
      retakeTips:
        data.retakeTips && data.retakeTips.length > 0
          ? data.retakeTips
          : buildDefaultRetakeTips('irrelevant'),
    };
  }

  if (data.imageQuality !== 'clear' || !hasAnyItem || data.confidence < 0.35) {
    const quality =
      data.imageQuality === 'clear' ? 'unreadable' : data.imageQuality;
    return {
      rejected: true,
      imageQuality: quality,
      reason:
        data.rejectionReason?.trim() ||
        '图片文字过于模糊或存在反光遮挡，为避免健康误判，已主动拦截并请您重新拍摄。',
      retakeTips:
        data.retakeTips && data.retakeTips.length > 0
          ? data.retakeTips
          : buildDefaultRetakeTips(quality),
    };
  }

  return null;
}

export function normalizeExtractedNutrition(
  nutrition?: VisionExtractionData['nutrition']
): NutritionFacts | undefined {
  if (!nutrition) return undefined;
  const hasValues =
    nutrition.energyKj > 0 ||
    nutrition.sugarG > 0 ||
    nutrition.sodiumMg > 0 ||
    nutrition.fatG > 0 ||
    nutrition.carbG > 0;
  if (!hasValues) return undefined;
  return {
    servingLabel: nutrition.servingLabel || '每份',
    energyKj: nutrition.energyKj,
    proteinG: nutrition.proteinG,
    fatG: nutrition.fatG,
    carbG: nutrition.carbG,
    sugarG: nutrition.sugarG,
    sodiumMg: nutrition.sodiumMg,
  };
}

export async function extractPackagingFromImage(params: {
  imageDataUrl: string;
  preferredMode: ScanMode;
  userHint?: string;
  aiConfig: ResolvedAiConfig;
}): Promise<VisionExtractionOutcome> {
  const t0 = Date.now();
  const { visionModel } = createAiProviderFromConfig(params.aiConfig);
  const prompt = buildVisionPrompt(params.preferredMode, params.userHint);

  let lastError = '视觉提取失败';
  let retried = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) retried = true;
    try {
      const { text } = await generateText({
        model: visionModel,
        maxOutputTokens: 1200,
        abortSignal: AbortSignal.timeout(25000),
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text:
                  attempt === 0
                    ? prompt
                    : `${prompt}\n\n上次输出未通过 JSON 校验（${lastError}），请严格仅返回合法 JSON 对象。`,
              },
              {
                type: 'image',
                image: params.imageDataUrl,
              },
            ],
          },
        ],
      });

      const parsed = parseStructuredJson(text, VisionExtractionSchema);
      if (!parsed.ok) {
        lastError = parsed.error;
        continue;
      }

      const rejection = evaluateVisionQualityGate(parsed.data);
      if (rejection) {
        return {
          status: 'rejected',
          rejection,
          durationMs: Date.now() - t0,
        };
      }

      return {
        status: 'ok',
        data: parsed.data,
        repairedJson: parsed.repaired,
        retried,
        durationMs: Date.now() - t0,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : '视觉模型调用异常';
    }
  }

  return {
    status: 'error',
    error: lastError,
    durationMs: Date.now() - t0,
  };
}
