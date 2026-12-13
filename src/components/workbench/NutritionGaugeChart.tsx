'use client';

import React from 'react';
import type { AnalysisResult } from '@/types/medilens';
import { kjToKcal } from '@/lib/meal-engine';
import { cn, getRiskMeta } from '@/lib/utils';

interface NutritionGaugeChartProps {
  result: AnalysisResult;
}

const SCALE_MAX = 180;
const LIMIT_LINE_PCT = (100 / SCALE_MAX) * 100; // 55.56%

export function NutritionGaugeChart({ result }: NutritionGaugeChartProps) {
  if (!result.nrvMetrics || !result.nutrition) return null;

  return (
    <section className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-[17px] font-bold text-[var(--ink-primary)]">
            营养摄入占比标尺
          </h3>
          <p className="text-[12px] text-[var(--ink-secondary)] mt-0.5">
            对照「{result.profileSnapshotName}」每日建议上限（{result.nutrition.servingLabel}）
          </p>
        </div>
        <span className="font-mono text-[11px] tabular-num text-risk-danger shrink-0">
          红线 = 100% 每日上限
        </span>
      </div>

      {/* 0ms 瞬时渲染的精密标尺柱图（原生响应减少动态偏好） */}
      <div className="px-5 sm:px-6 py-5 space-y-4">
        <div className="relative space-y-3.5">
          {/* 100% 每日上限垂直标尺线（位于右侧轨道区域） */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-6 left-[72px] right-[52px]"
          >
            <div
              className="absolute inset-y-0 border-l-[1.5px] border-dashed border-risk-danger/85 z-10"
              style={{ left: `${LIMIT_LINE_PCT}%` }}
            />
            <div
              className="absolute inset-y-0 border-l border-[var(--border-hairline)]"
              style={{ left: '25%' }}
            />
            <div
              className="absolute inset-y-0 border-l border-[var(--border-hairline)]"
              style={{ left: '83.33%' }}
            />
          </div>

          {result.nrvMetrics.map((m) => {
            const meta = getRiskMeta(m.status);
            const ratio = Math.min(1, Math.max(0.015, m.percent / SCALE_MAX));
            const barColor =
              m.status === 'HIGH' || m.status === 'FATAL'
                ? 'bg-risk-danger'
                : m.status === 'CAUTION'
                ? 'bg-risk-caution'
                : 'bg-risk-safe';

            return (
              <div
                key={m.label}
                className="grid grid-cols-[64px_minmax(0,1fr)_44px] items-center gap-2"
              >
                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                  {m.label}
                </span>

                <div className="relative h-5 w-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-[2px] overflow-hidden">
                  <div
                    className={cn(
                      'h-full w-full origin-left transition-transform duration-300 ease-out',
                      barColor
                    )}
                    style={{ transform: `scaleX(${m.percent === 0 ? 0 : ratio})` }}
                  />
                </div>

                <span
                  className={cn(
                    'text-right font-mono text-[12px] font-semibold tabular-num',
                    meta.colorText
                  )}
                >
                  {m.percent}%
                </span>
              </div>
            );
          })}

          {/* 底部游标刻度轴（首列占位保留在网格流中，确保刻度精确对齐轨道） */}
          <div className="grid grid-cols-[64px_minmax(0,1fr)_44px] items-center gap-2 pt-1">
            <span aria-hidden="true" className="block" />
            <div className="relative h-4 font-mono text-[10px] tabular-num text-[var(--ink-secondary)]">
              <span className="absolute left-0">0%</span>
              <span className="absolute left-[25%] -translate-x-1/2">45%</span>
              <span
                className="absolute -translate-x-1/2 font-semibold text-risk-danger"
                style={{ left: `${LIMIT_LINE_PCT}%` }}
              >
                100%
              </span>
              <span className="absolute right-0">180%+</span>
            </div>
            <span aria-hidden="true" className="block" />
          </div>
        </div>
      </div>

      {/* 单层平铺精确数字带 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 divide-x divide-y sm:divide-y-0 divide-[var(--border-hairline)]">
        {result.nrvMetrics.map((m) => {
          const meta = getRiskMeta(m.status);
          return (
            <div key={m.label} className="px-4 py-3.5 min-w-0">
              <p className="text-[12px] text-[var(--ink-secondary)]">{m.label}</p>
              <p
                className={cn(
                  'mt-1 font-mono text-[22px] font-semibold tabular-num leading-none',
                  meta.colorText
                )}
              >
                {m.percent}%
              </p>
              <p className="mt-1.5 font-mono text-[11px] tabular-num text-[var(--ink-secondary)] truncate">
                {m.value}
                {m.unit} / {m.limit}
                {m.unit}
              </p>
              {m.label === '能量' && (
                <p className="mt-0.5 font-mono text-[11px] tabular-num text-emeraldLab-700 truncate">
                  ≈ {kjToKcal(m.value)} / {kjToKcal(m.limit)} kcal
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
