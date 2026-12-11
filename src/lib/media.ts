/**
 * 静态公开展示图地址解析器（腾讯云 EdgeOne Makers 优先 + 本地 /samples 兜底）
 * 仅用于服务端公开展示样本图，用户实拍照片永不上传至云端对象存储。
 */
export function resolveShowcaseAssetUrl(filename: string): {
  primaryUrl: string | null;
  fallbackUrl: string;
  hostingLabel: string;
} {
  const edgeOneBase = (process.env.NEXT_PUBLIC_EDGEONE_ASSET_BASE || '').replace(/\/$/, '');
  const fallbackUrl = `/samples/${filename}`;

  if (edgeOneBase) {
    return {
      primaryUrl: `${edgeOneBase}/${filename}`,
      fallbackUrl,
      hostingLabel: 'EdgeOne Makers 边缘节点',
    };
  }

  return {
    primaryUrl: null,
    fallbackUrl,
    hostingLabel: 'EdgeOne Makers 就绪 / 矢量标本卡',
  };
}
