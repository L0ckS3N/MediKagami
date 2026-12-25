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

  const candidateKey = candidateUrls.join('|');
  // 将尝试索引与加载状态绑定到 candidateKey，切图时同步归零，彻底消除旧 attemptIdx 滞留导致的闪烁与二次请求
  const [loadState, setLoadState] = useState<{
    key: string;
    attemptIdx: number;
    imgLoaded: boolean;
  }>({
    key: candidateKey,
    attemptIdx: 0,
    imgLoaded: false,
  });
  const imgRef = useRef<HTMLImageElement | null>(null);

  const attemptIdx = loadState.key === candidateKey ? loadState.attemptIdx : 0;
  const imgLoaded = loadState.key === candidateKey ? loadState.imgLoaded : false;
  const activeSrc = candidateUrls[attemptIdx] ?? null;

  const advanceFallback = useCallback(() => {
    setLoadState((prev) => {
      const baseIdx = prev.key === candidateKey ? prev.attemptIdx : 0;
      const nextIdx = baseIdx === attemptIdx ? baseIdx + 1 : baseIdx;
      return {
        key: candidateKey,
        attemptIdx: nextIdx,
        imgLoaded: false,
      };
    });
  }, [candidateKey, attemptIdx]);

  const handleLoad = useCallback(() => {
    setLoadState((prev) => ({
      key: candidateKey,
      attemptIdx: prev.key === candidateKey ? prev.attemptIdx : 0,
      imgLoaded: true,
    }));
  }, [candidateKey]);

  // 检测 SSR 水合前已完成加载或已失败的图片，防止漏接 onLoad / onError
  useEffect(() => {
    const el = imgRef.current;
    if (!el || !activeSrc) return;
    if (el.loading === 'lazy') return;

    if (el.complete) {
      if (el.naturalWidth > 0) {
        handleLoad();
      } else {
        advanceFallback();
      }
    }
  }, [activeSrc, advanceFallback, handleLoad]);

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
        handleLoad();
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
    handleLoad,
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
