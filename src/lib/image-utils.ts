export interface CompressedImageResult {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

const DEFAULT_MAX_WIDTH = 1024;
const DEFAULT_MAX_HEIGHT = 1440;
const DEFAULT_INITIAL_QUALITY = 0.8;
// 预留安全余量，确保稳定低于 /api/analyze 的 1,600,000 字符 Zod 限制
const MAX_SAFE_DATA_URL_LENGTH = 1_350_000;
const QUALITY_FALLBACK_STEPS = [0.68, 0.55] as const;
const DOWNSCALE_FACTOR = 0.75;

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const payload = commaIdx === -1 ? dataUrl : dataUrl.slice(commaIdx + 1);
  return Math.round((payload.length * 3) / 4);
}

function drawAndEncodeJpeg(
  img: HTMLImageElement,
  width: number,
  height: number,
  quality: number
): { canvas: HTMLCanvasElement; dataUrl: string } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 上下文初始化失败，当前浏览器不支持图片压缩');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    throw new Error('图片压缩编码失败，请更换 JPG/PNG/WebP 图片后重试');
  }
  return { canvas, dataUrl };
}

/**
 * 浏览器端 Canvas 自动压缩（同时限制宽高并按 /api/analyze 体积上限自适应降质/缩放），
 * 确保竖版长图低延迟直连且原图仅留存本地 IndexedDB
 */
export async function compressImageFile(
  file: File,
  maxWidth = DEFAULT_MAX_WIDTH,
  quality = DEFAULT_INITIAL_QUALITY,
  maxHeight = DEFAULT_MAX_HEIGHT
): Promise<CompressedImageResult> {
  const originalBytes = file.size;

  const dataUrlRaw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || reader.result.length === 0) {
        reject(new Error('图片读取结果为空，请重新选择有效图片文件'));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () =>
      reject(new Error('图片读取失败，请确认文件未损坏且具有读取权限'));
    reader.onabort = () => reject(new Error('图片读取已中止，请重新上传'));
    reader.readAsDataURL(file);
  });

  return compressDataUrl(dataUrlRaw, originalBytes, maxWidth, quality, maxHeight);
}

export async function compressDataUrl(
  sourceDataUrl: string,
  originalBytesEstimate?: number,
  maxWidth = DEFAULT_MAX_WIDTH,
  quality = DEFAULT_INITIAL_QUALITY,
  maxHeight = DEFAULT_MAX_HEIGHT
): Promise<CompressedImageResult> {
  if (!sourceDataUrl || !sourceDataUrl.trim()) {
    throw new Error('图片数据为空，无法进行压缩处理');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error('图片解码失败，请上传清晰的 JPG、PNG 或 WebP 格式图片'));
    el.src = sourceDataUrl;
  });

  if (img.width <= 0 || img.height <= 0) {
    throw new Error('图片尺寸无效，无法完成压缩处理');
  }

  const safeMaxW = Math.max(1, maxWidth);
  const safeMaxH = Math.max(1, maxHeight);
  const initialQuality = Math.min(0.95, Math.max(0.3, quality));

  const scale = Math.min(1, safeMaxW / img.width, safeMaxH / img.height);
  let targetW = Math.max(1, Math.round(img.width * scale));
  let targetH = Math.max(1, Math.round(img.height * scale));

  let { canvas, dataUrl: compressedUrl } = drawAndEncodeJpeg(
    img,
    targetW,
    targetH,
    initialQuality
  );

  // 第 1 阶段兜底：若编码体积超过安全阈值，逐步下调 JPEG 质量（0.68 -> 0.55）
  if (compressedUrl.length > MAX_SAFE_DATA_URL_LENGTH) {
    for (const stepQuality of QUALITY_FALLBACK_STEPS) {
      if (stepQuality >= initialQuality) continue;
      const nextUrl = canvas.toDataURL('image/jpeg', stepQuality);
      if (nextUrl && nextUrl.startsWith('data:image/')) {
        compressedUrl = nextUrl;
      }
      if (compressedUrl.length <= MAX_SAFE_DATA_URL_LENGTH) {
        break;
      }
    }
  }

  // 第 2 阶段兜底：若长图/高纹理图仍超限，等比缩放尺寸至 0.75 倍并重新编码
  if (compressedUrl.length > MAX_SAFE_DATA_URL_LENGTH) {
    targetW = Math.max(1, Math.round(targetW * DOWNSCALE_FACTOR));
    targetH = Math.max(1, Math.round(targetH * DOWNSCALE_FACTOR));
    const downscaledQuality = Math.min(initialQuality, QUALITY_FALLBACK_STEPS[0]);
    const resized = drawAndEncodeJpeg(img, targetW, targetH, downscaledQuality);
    canvas = resized.canvas;
    compressedUrl = resized.dataUrl;

    if (compressedUrl.length > MAX_SAFE_DATA_URL_LENGTH) {
      const lowestUrl = canvas.toDataURL('image/jpeg', QUALITY_FALLBACK_STEPS[1]);
      if (lowestUrl && lowestUrl.startsWith('data:image/')) {
        compressedUrl = lowestUrl;
      }
    }
  }

  const approxCompressedBytes = estimateBase64Bytes(compressedUrl);
  const originalBytes =
    originalBytesEstimate ?? estimateBase64Bytes(sourceDataUrl);

  return {
    dataUrl: compressedUrl,
    originalBytes,
    compressedBytes: approxCompressedBytes,
    width: targetW,
    height: targetH,
  };
}
