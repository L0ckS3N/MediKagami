'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PresetSample } from '@/types/medilens';
import { resolveShowcaseAssetUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import { SampleArtwork } from './SampleArtwork';

export function SamplePackagingVisual({
  sample,
  hasLocalFile,
  compact = true,
}: {
  sample: PresetSample;
  hasLocalFile: boolean;
  compact?: boolean;
}) {
  const { primaryUrl, fallbackUrl } = resolveShowcaseAssetUrl(sample.edgeOneFile);
  const candidateUrls = useMemo(() => {
    const list: string[] = [];
    if (primaryUrl) list.push(primaryUrl);
    if (hasLocalFile) list.push(fallbackUrl);
    return list;
  }, [primaryUrl, fallbackUrl, hasLocalFile]);

  const [attemptIdx, setAttemptIdx] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const activeSrc = candidateUrls[attemptIdx] ?? null;

  useEffect(() => {
    setAttemptIdx(0);
    setImgLoaded(false);
  }, [sample.id]);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [activeSrc]);

  const handleImgError = () => {
    setImgLoaded(false);
    setAttemptIdx((prev) => prev + 1);
  };

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-[3px] bg-[var(--bg-canvas)] select-none',
        compact ? 'aspect-[4/3]' : 'h-24 sm:h-28'
      )}
    >
      {activeSrc && (
        <img
          ref={imgRef}
          src={activeSrc}
          alt={sample.title}
          onLoad={() => setImgLoaded(true)}
          onError={handleImgError}
          className={cn(
            'absolute inset-0 h-full w-full object-cover outline outline-1 -outline-offset-1 outline-black/10 transition-[opacity,transform] duration-300 group-hover:scale-[1.03]',
            imgLoaded ? 'opacity-100' : 'opacity-0'
          )}
        />
      )}

      {!imgLoaded && (
        <div className="h-full w-full flex flex-col justify-between p-2.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-num text-[var(--ink-secondary)]">
            <span className="font-semibold text-[var(--ink-primary)] truncate">
              {sample.packagingMeta.brandMark}
            </span>
            <span className="shrink-0">{sample.packagingMeta.netWeight}</span>
          </div>
          <SampleArtwork sample={sample} compact={compact} />
        </div>
      )}
    </div>
  );
}
