'use client';

import React from 'react';
import type { PresetSample } from '@/types/medilens';

interface SampleArtworkProps {
  sample: PresetSample;
  compact?: boolean;
}

/**
 * 极简排印档案兜底卡（仅当样本静物照片未加载时呈现，零卡通插画）
 */
export function SampleArtwork({ sample, compact = true }: SampleArtworkProps) {
  return (
    <div
      className="flex flex-col justify-between border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[var(--ink-primary)]"
      style={{ height: compact ? 52 : 64 }}
    >
      <span className="font-mono text-[9px] tabular-num text-[var(--ink-secondary)] truncate">
        {sample.packagingMeta.barcode}
      </span>
      <span className="font-mono text-[10px] font-semibold tabular-num text-emeraldLab-700 truncate">
        {sample.packagingMeta.netWeight}
      </span>
    </div>
  );
}
