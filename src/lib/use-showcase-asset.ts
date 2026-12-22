'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAssetBaseUrl } from '@/components/providers/AssetConfigProvider';
import { resolveShowcaseAssetUrl } from '@/lib/media';

interface UseShowcaseAssetOptions {
  filename: string;
  hasLocalFile?: boolean;
  /** 远端地址在存在本地兜底时的最大等待时长（ms），超时自动切换本地副本 */
  fallbackTimeoutMs?: number;
}

export function useShowcaseAssetFallback({
  filename,
  hasLocalFile = true,
  fallbackTimeoutMs = 2500,
}: UseShowcaseAssetOptions) {
  const assetBaseUrl = useAssetBaseUrl();
  const { primaryUrl, fallbackUrl } = useMemo(
    () => resolveShowcaseAssetUrl(filename, assetBaseUrl),
    [filename, assetBaseUrl]
  );

  const candidateUrls = useMemo(() => {
    const list: string[] = [];
    if (primaryUrl) list.push(primaryUrl);
    if (hasLocalFile && fallbackUrl !== primaryUrl) list.push(fallbackUrl);
    return list;
  }, [primaryUrl, fallbackUrl, hasLocalFile]);

  const [attemptIdx, setAttemptIdx] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const activeSrc = candidateUrls[attemptIdx] ?? null;
  const candidateKey = candidateUrls.join('|');

  useEffect(() => {
    setAttemptIdx(0);
    setImgLoaded(false);
  }, [filename, candidateKey]);

  const advanceFallback = useCallback(() => {
    setImgLoaded(false);
    setAttemptIdx((prev) => (prev === attemptIdx ? prev + 1 : prev));
  }, [attemptIdx]);

  const handleLoad = useCallback(() => {
    setImgLoaded(true);
  }, []);

  // 检测 SSR 水合前已完成加载或已失败的图片，防止漏接 onLoad / onError
  useEffect(() => {
    const el = imgRef.current;
    if (!el || !activeSrc) return;
    if (el.loading === 'lazy') return;

    if (el.complete) {
      if (el.naturalWidth > 0) {
        setImgLoaded(true);
      } else {
        advanceFallback();
      }
    }
  }, [activeSrc, advanceFallback]);

  // 当远端节点无响应或丢包挂起，且存在本地兜底图时，超时自动切换至本地副本
  useEffect(() => {
    if (
      imgLoaded ||
      !activeSrc ||
      attemptIdx !== 0 ||
      candidateUrls.length <= 1 ||
      fallbackTimeoutMs <= 0
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (el && el.complete && el.naturalWidth > 0) {
        setImgLoaded(true);
        return;
      }
      advanceFallback();
    }, fallbackTimeoutMs);

    return () => window.clearTimeout(timer);
  }, [
    imgLoaded,
    activeSrc,
    attemptIdx,
    candidateUrls.length,
    fallbackTimeoutMs,
    advanceFallback,
  ]);

  return {
    imgRef,
    activeSrc,
    imgLoaded,
    exhausted: activeSrc === null,
    handleLoad,
    handleError: advanceFallback,
  };
}
