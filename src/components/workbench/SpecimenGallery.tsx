'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Flame, Pill, Utensils } from 'lucide-react';
import type { PresetSample, ScanMode } from '@/types/medilens';
import { resolveShowcaseAssetUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import { SampleArtwork } from './SampleArtwork';

interface SpecimenGalleryProps {
  samples: PresetSample[];
  activeSampleId: string | null;
  activeMode?: ScanMode;
  availableLocalSamples?: string[];
  onSelectSample: (sample: PresetSample) => void;
}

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

export function SpecimenGallery({
  samples,
  activeSampleId,
  activeMode,
  availableLocalSamples = [],
  onSelectSample,
}: SpecimenGalleryProps) {
  const localSet = useMemo(
    () => new Set(availableLocalSamples),
    [availableLocalSamples]
  );

  const orderedSamples = useMemo(() => {
    if (!activeMode) return samples;
    return [
      ...samples.filter((s) => s.mode === activeMode),
      ...samples.filter((s) => s.mode !== activeMode),
    ];
  }, [samples, activeMode]);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-[var(--ink-primary)]">
          预置标本索引（{samples.length} 组）
        </h2>
        <span className="text-[11px] text-[var(--ink-secondary)]">
          点击即可零消耗切换检测
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
        {orderedSamples.map((sample, idx) => {
          const isSelected = sample.id === activeSampleId;
          const frameNo = String(idx + 1).padStart(2, '0');
          return (
            <button
              key={sample.id}
              type="button"
              onClick={() => onSelectSample(sample)}
              aria-pressed={isSelected}
              className={cn(
                'group relative text-left rounded-[4px] p-2 border transition-[border-color,background-color,transform] duration-150 flex flex-col gap-2 min-w-0 enabled:active:scale-[0.98]',
                isSelected
                  ? 'bg-[var(--bg-surface)] border-[#0B1210] ring-1 ring-[#0B1210]'
                  : 'bg-[var(--bg-canvas)]/60 border-[var(--border-hairline)] hover:bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
              )}
            >
              {/* 接触印相片帧编号与选中角标 */}
              <div className="flex items-center justify-between gap-1 text-[10px]">
                <span className="font-mono tabular-num text-[var(--ink-secondary)]">
                  {frameNo}
                </span>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 font-medium truncate',
                    sample.badgeColor === 'rose'
                      ? 'text-risk-danger'
                      : sample.badgeColor === 'amber'
                      ? 'text-risk-caution'
                      : 'text-risk-safe'
                  )}
                >
                  {sample.mode === 'drug' ? (
                    <Pill className="h-2.5 w-2.5 shrink-0" />
                  ) : sample.mode === 'meal' ? (
                    <Flame className="h-2.5 w-2.5 shrink-0" />
                  ) : (
                    <Utensils className="h-2.5 w-2.5 shrink-0" />
                  )}
                  <span className="truncate">{sample.tag}</span>
                </span>
              </div>

              <div className="relative">
                <SamplePackagingVisual
                  sample={sample}
                  hasLocalFile={localSet.has(sample.edgeOneFile)}
                />
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 z-10 inline-flex h-5 w-5 items-center justify-center rounded-[3px] bg-[#0B1210] text-emeraldLab-500"
                  >
                    <Check className="h-3 w-3" strokeWidth={2.5} />
                  </span>
                )}
              </div>

              <div className="space-y-0.5 min-w-0">
                <p className="text-[12px] font-semibold text-[var(--ink-primary)] leading-[1.35] truncate group-hover:text-emeraldLab-700 transition-colors duration-150">
                  {sample.title}
                </p>
                <p className="text-[11px] text-[var(--ink-secondary)] leading-[1.35] truncate">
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
