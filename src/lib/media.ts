/**
 * 静态公开展示图地址解析器（对象存储 / CDN 优先 + 本地 /samples 兜底）
 * 仅用于服务端公开展示样本图，用户实拍照片永不上传至云端对象存储。
 */

const VALID_REMOTE_PREFIX = /^https?:\/\/[^/\s]+/i;

export function normalizeAssetBaseUrl(raw?: string | null): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (VALID_REMOTE_PREFIX.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '';
}

/**
 * 服务端运行时读取静态资源对象存储 / CDN 域名。
 * 主环境变量为平台无关的 ASSET_BASE_URL，同时向后兼容旧变量名。
 */
export function resolveServerAssetBaseUrl(): string {
  return normalizeAssetBaseUrl(
    process.env.ASSET_BASE_URL ||
      process.env.NEXT_PUBLIC_ASSET_BASE_URL ||
      process.env.NEXT_PUBLIC_EDGEONE_ASSET_BASE ||
      ''
  );
}

export function encodeAssetPath(filename: string): string {
  return filename
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function resolveShowcaseAssetUrl(
  filename: string,
  assetBaseUrl?: string | null
): {
  primaryUrl: string | null;
  fallbackUrl: string;
  candidateUrls: string[];
  hostingLabel: string;
} {
  const encodedFile = encodeAssetPath(filename);
  const fallbackUrl = `/samples/${encodedFile}`;

  const rawBase =
    assetBaseUrl !== undefined
      ? assetBaseUrl
      : process.env.NEXT_PUBLIC_ASSET_BASE_URL ||
        process.env.NEXT_PUBLIC_EDGEONE_ASSET_BASE ||
        '';
  const normalizedBase = normalizeAssetBaseUrl(rawBase);

  if (normalizedBase) {
    const primaryUrl = `${normalizedBase}/${encodedFile}`;
    const candidateUrls =
      primaryUrl === fallbackUrl ? [fallbackUrl] : [primaryUrl, fallbackUrl];

    return {
      primaryUrl: primaryUrl === fallbackUrl ? null : primaryUrl,
      fallbackUrl,
      candidateUrls,
      hostingLabel: '远端对象存储 / CDN（本地自动兜底）',
    };
  }

  return {
    primaryUrl: null,
    fallbackUrl,
    candidateUrls: [fallbackUrl],
    hostingLabel: '本地静态样本库',
  };
}

/**
 * 静态模型权重与预生成向量文件地址解析器（ASSET_BASE_URL 远端 CDN 优先 + 本地 /models、/rag 自动兜底）
 */
export function resolveStaticAssetCandidates(
  relativePath: string,
  assetBaseUrl?: string | null
): string[] {
  const normalizedRel = `/${relativePath.replace(/^\/+/, '')}`;
  const rawBase =
    assetBaseUrl !== undefined
      ? assetBaseUrl
      : process.env.NEXT_PUBLIC_ASSET_BASE_URL ||
        process.env.NEXT_PUBLIC_EDGEONE_ASSET_BASE ||
        '';
  const normalizedBase = normalizeAssetBaseUrl(rawBase);

  if (normalizedBase) {
    const remote = `${normalizedBase}${normalizedRel}`;
    return remote === normalizedRel ? [normalizedRel] : [remote, normalizedRel];
  }
  return [normalizedRel];
}
