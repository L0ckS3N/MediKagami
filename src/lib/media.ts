/**
 * 静态公开展示图地址解析器（对象存储 / CDN 优先 + 本地 /samples 兜底）
 * 仅用于服务端公开展示样本图，用户实拍照片永不上传至云端对象存储。
 */

const HAS_CONTROL_OR_SPACE = /[\s\u0000-\u001f\u007f]/;

function hasTraversalSegment(pathPart: string): boolean {
  const segments = pathPart.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..') return true;
    try {
      const decoded = decodeURIComponent(seg);
      if (
        decoded === '.' ||
        decoded === '..' ||
        decoded.includes('/') ||
        decoded.includes('\\')
      ) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

export function normalizeAssetBaseUrl(raw?: string | null): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  // 禁止反斜杠（阻止 /\evil.com 被浏览器归一化为协议相对 //evil.com）、空白符、控制字符与 query/hash
  if (
    trimmed.includes('\\') ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    HAS_CONTROL_OR_SPACE.test(trimmed)
  ) {
    return '';
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return '';
      }
      if (parsed.username || parsed.password || parsed.search || parsed.hash) {
        return '';
      }
      const rawAfterScheme = trimmed.replace(/^https?:\/\//i, '');
      const firstSlash = rawAfterScheme.indexOf('/');
      const rawPath = firstSlash === -1 ? '' : rawAfterScheme.slice(firstSlash);
      if (hasTraversalSegment(rawPath)) {
        return '';
      }
      const cleanPath = parsed.pathname.replace(/\/+$/, '');
      return `${parsed.origin}${cleanPath}`;
    } catch {
      return '';
    }
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (hasTraversalSegment(trimmed)) {
      return '';
    }
    try {
      const parsed = new URL(trimmed, 'https://medikagami.invalid');
      if (
        parsed.origin !== 'https://medikagami.invalid' ||
        parsed.search ||
        parsed.hash
      ) {
        return '';
      }
      return parsed.pathname.replace(/\/+$/, '');
    } catch {
      return '';
    }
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

/**
 * 编码相对资源路径并严格拦截 `.`、`..`、反斜杠与控制字符路径穿越
 */
export function encodeAssetPath(filename: string): string {
  if (
    !filename ||
    filename.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(filename)
  ) {
    return '';
  }

  const rawSegments = filename
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean);

  if (rawSegments.length === 0) return '';

  const encodedSegments: string[] = [];
  for (const segment of rawSegments) {
    if (segment === '.' || segment === '..') {
      return '';
    }
    try {
      const decoded = decodeURIComponent(segment);
      if (
        decoded === '.' ||
        decoded === '..' ||
        decoded.includes('/') ||
        decoded.includes('\\')
      ) {
        return '';
      }
    } catch {
      // 允许未转义百分号等普通字符直接交由 encodeURIComponent 编码
    }
    encodedSegments.push(encodeURIComponent(segment));
  }

  return encodedSegments.join('/');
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
  if (!encodedFile) {
    return {
      primaryUrl: null,
      fallbackUrl: '',
      candidateUrls: [],
      hostingLabel: '本地静态样本库',
    };
  }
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
  const encodedPath = encodeAssetPath(relativePath);
  if (!encodedPath) return [];
  const normalizedRel = `/${encodedPath}`;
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
