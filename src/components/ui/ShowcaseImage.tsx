'use client';

import React from 'react';
import { useShowcaseAssetFallback } from '@/lib/use-showcase-asset';
import { cn } from '@/lib/utils';

interface ShowcaseImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  filename: string;
  hasLocalFile?: boolean;
  fallbackTimeoutMs?: number;
}

/**
 * 公开展示图组件：优先从 ASSET_BASE_URL 对象存储/CDN 加载，
 * 失败或挂起超时时自动无感回退至本地 /samples/<filename>。
 */
export function ShowcaseImage({
  filename,
  alt = '',
  hasLocalFile = true,
  fallbackTimeoutMs = 2500,
  className,
  decoding = 'async',
  onLoad,
  onError,
  ...rest
}: ShowcaseImageProps) {
  const { imgRef, activeSrc, handleLoad, handleError } =
    useShowcaseAssetFallback({
      filename,
      hasLocalFile,
      fallbackTimeoutMs,
    });

  if (!activeSrc) {
    return (
      <div
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={!alt || undefined}
        className={cn('bg-[#EAE6DC]', className)}
      />
    );
  }

  return (
    <img
      key={activeSrc}
      ref={imgRef}
      src={activeSrc}
      alt={alt}
      decoding={decoding}
      className={cn('bg-[#EAE6DC]', className)}
      onLoad={(e) => {
        handleLoad();
        onLoad?.(e);
      }}
      onError={(e) => {
        handleError();
        onError?.(e);
      }}
      {...rest}
    />
  );
}
