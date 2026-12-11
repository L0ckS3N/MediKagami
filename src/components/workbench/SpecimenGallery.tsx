'use client';

import React, { useState } from 'react';
import { Pill, Sparkles, Utensils } from 'lucide-react';
import type { PresetSample } from '@/types/medilens';
import { resolveShowcaseAssetUrl } from '@/lib/media';
import { cn } from '@/lib/utils';

interface SpecimenGalleryProps {
  samples: PresetSample[];
  activeSampleId: string | null;
  onSelectSample: (sample: PresetSample) => void;
}

function SamplePackagingVisual({ sample }: { sample: PresetSample }) {
  const { primaryUrl } = resolveShowcaseAssetUrl(sample.edgeOneFile);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className="relative h-20 w-full overflow-hidden rounded-xl border border-black/[0.06] flex flex-col justify-between p-2.5 select-none"
      style={{
        background: `linear-gradient(135deg, ${sample.palette.from}, ${sample.palette.to})`,
        color: sample.palette.ink,
      }}
    >
      {primaryUrl && !imgFailed && (
        <img
          src={primaryUrl}
          alt={sample.title}
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={cn(
            'absolute inset-0 h-full w-full object-cover transition-opacity duration-300',
            imgLoaded ? 'opacity-100' : 'opacity-0'
          )}
        />
      )}

      {!imgLoaded && (
        <>
          <div className="flex items-center justify-between gap-1 text-[9px] font-mono uppercase tracking-wider opacity-80">
            <span className="font-bold truncate">{sample.packagingMeta.brandMark}</span>
            <span className="shrink-0">{sample.packagingMeta.netWeight}</span>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-bold leading-tight line-clamp-1">
              {sample.packagingMeta.highlightLine}
            </p>
            <span
              className="block h-1 w-8 rounded-full opacity-55"
              style={{ backgroundColor: sample.palette.accent }}
            />
          </div>
        </>
      )}
    </div>
  );
}

export function SpecimenGallery({
  samples,
  activeSampleId,
  onSelectSample,
}: SpecimenGalleryProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5">
        <Sparkles className="h-4 w-4 text-emeraldLab-600 shrink-0" />
        <h4 className="text-sm font-bold text-[#0F1916]">常见示例</h4>
      </div>

      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
        {samples.map((sample) => {
          const isSelected = sample.id === activeSampleId;
          return (
            <button
              key={sample.id}
              type="button"
              onClick={() => onSelectSample(sample)}
              className={cn(
                'group text-left rounded-2xl p-2.5 border transition-all flex flex-col gap-2 min-w-0',
                isSelected
                  ? 'bg-white border-[#0F1916] ring-2 ring-[#0F1916]/10 shadow-sm'
                  : 'bg-ivory/90 border-black/10 hover:bg-white hover:border-black/25'
              )}
            >
              <SamplePackagingVisual sample={sample} />

              <div className="px-0.5 space-y-1 min-w-0">
                <span
                  className={cn(
                    'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold',
                    sample.badgeColor === 'rose'
                      ? 'bg-rose-50 text-rose-700 border border-rose-200/80'
                      : sample.badgeColor === 'amber'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
                      : 'bg-emeraldLab-50 text-emeraldLab-700 border border-emeraldLab-500/20'
                  )}
                >
                  {sample.mode === 'drug' ? (
                    <Pill className="h-2.5 w-2.5 shrink-0" />
                  ) : (
                    <Utensils className="h-2.5 w-2.5 shrink-0" />
                  )}
                  <span className="truncate">{sample.tag}</span>
                </span>
                <p className="text-xs font-bold text-[#0F1916] leading-snug line-clamp-1 group-hover:text-emeraldLab-700">
                  {sample.title}
                </p>
                <p className="text-[11px] text-[#5B6B65] leading-snug line-clamp-1">
                  {sample.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
