export interface CompressedImageResult {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

/**
 * 浏览器端 Canvas 自动压缩（如 5MB -> ~180KB），确保脱敏图片低延迟直连且仅留存本地 IndexedDB
 */
export async function compressImageFile(
  file: File,
  maxWidth = 1024,
  quality = 0.82
): Promise<CompressedImageResult> {
  const originalBytes = file.size;

  const dataUrlRaw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });

  return compressDataUrl(dataUrlRaw, originalBytes, maxWidth, quality);
}

export async function compressDataUrl(
  sourceDataUrl: string,
  originalBytesEstimate?: number,
  maxWidth = 1024,
  quality = 0.82
): Promise<CompressedImageResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('图片解码失败'));
    el.src = sourceDataUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 上下文初始化失败');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const approxCompressedBytes = Math.round((compressedUrl.length * 3) / 4);
  const originalBytes =
    originalBytesEstimate ?? Math.round((sourceDataUrl.length * 3) / 4);

  return {
    dataUrl: compressedUrl,
    originalBytes,
    compressedBytes: approxCompressedBytes,
    width: targetW,
    height: targetH,
  };
}
