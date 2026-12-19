'use client';

import React from 'react';
import type { PresetSample } from '@/types/medilens';
import { useShowcaseAssetFallback } from '@/lib/use-showcase-asset';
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
  const { imgRef, activeSrc, imgLoaded, handleLoad, handleError } =
    useShowcaseAssetFallback({
      filename: sample.assetFile,
      hasLocalFile,
    });

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-[3px] bg-[var(--bg-canvas)] select-none',
        compact ? 'aspect-[4/3]' : 'h-24 sm:h-28'
      )}
    >
      {activeSrc && (
        <img
          key={activeSrc}
          ref={imgRef}
          src={activeSrc}
          alt={sample.title}
          onLoad={handleLoad}
          onError={handleError}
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
