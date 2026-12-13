'use client';

import React, { useEffect } from 'react';
import { ArrowUpRight, BookOpenCheck, X } from 'lucide-react';
import type { ParsedIngredient, RagReference } from '@/types/medilens';
import { cn, getRiskMeta } from '@/lib/utils';

interface IngredientWallProps {
  ingredients: ParsedIngredient[];
  selectedCitation: RagReference | null;
  onSelectCitation: (ref: RagReference | null) => void;
}

export function IngredientWall({
  ingredients,
  selectedCitation,
  onSelectCitation,
}: IngredientWallProps) {
  useEffect(() => {
    if (!selectedCitation) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSelectCitation(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedCitation, onSelectCitation]);

  if (ingredients.length === 0) return null;

  return (
    <>
      <section className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] flex flex-wrap items-baseline justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-serif text-[17px] font-bold text-[var(--ink-primary)]">
              配料与成分核验矩阵
            </h3>
            <p className="text-[12px] text-[var(--ink-secondary)] mt-0.5">
              点击带有标准编号的条目即可查阅原始国标或药典条款摘录
            </p>
          </div>
          <div className="flex items-center gap-4 text-[12px] text-[var(--ink-secondary)] shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-1 bg-risk-danger" aria-hidden="true" />
              高危
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-1 bg-risk-caution" aria-hidden="true" />
              留意
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-1 bg-risk-safe" aria-hidden="true" />
              常规
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 bg-[var(--border-hairline)] gap-px">
          {ingredients.map((item, idx) => {
            const meta = getRiskMeta(item.riskLevel);
            const hasRef = Boolean(item.ragRef);
            const barClass =
              item.riskLevel === 'FATAL' || item.riskLevel === 'HIGH'
                ? 'border-l-[3px] border-l-risk-danger'
                : item.riskLevel === 'CAUTION'
                ? 'border-l-[3px] border-l-risk-caution'
                : 'border-l-[3px] border-l-risk-safe';

            const inner = (
              <>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[14px] font-bold text-[var(--ink-primary)] break-words leading-[1.35]">
                    {item.name}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.ragRef?.newStandard2024 && (
                      <span className="rounded-[2px] bg-risk-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                        新国标
                      </span>
                    )}
                    <span
                      className={cn(
                        'rounded-[2px] px-1.5 py-0.5 text-[11px] font-semibold border',
                        meta.colorBg,
                        meta.colorBorder,
                        meta.colorText
                      )}
                    >
                      {meta.shortLabel}
                    </span>
                  </div>
                </div>

                <p className="text-[13px] text-[var(--ink-secondary)] leading-[1.55] prose-pretty">
                  {item.shortReason}
                </p>

                {item.ragRef && (
                  <div className="pt-1 flex items-center justify-between gap-2 text-[12px] text-emeraldLab-700">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] truncate">
                      <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.ragRef.code}</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium shrink-0">
                      <span>查阅原文</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0" />
                    </span>
                  </div>
                )}
              </>
            );

            if (hasRef && item.ragRef) {
              const ref = item.ragRef;
              return (
                <button
                  key={`${item.name}-${idx}`}
                  type="button"
                  onClick={() => onSelectCitation(ref)}
                  className={cn(
                    'w-full text-left bg-[var(--bg-surface)] hover:bg-[var(--bg-canvas)] p-4 flex flex-col justify-between gap-2.5 min-w-0 transition-colors duration-150',
                    barClass
                  )}
                >
                  {inner}
                </button>
              );
            }

            return (
              <div
                key={`${item.name}-${idx}`}
                className={cn(
                  'bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-2.5 min-w-0',
                  barClass
                )}
              >
                {inner}
              </div>
            );
          })}

          {ingredients.length % 2 === 1 && (
            <div className="hidden sm:flex flex-col justify-between bg-[var(--bg-canvas)]/70 p-4 text-[12px] text-[var(--ink-secondary)]">
              <span className="font-mono text-[11px] tabular-num text-emeraldLab-700 font-semibold">
                核验清点完毕
              </span>
              <p className="leading-[1.6]">
                共{' '}
                <strong className="font-mono tabular-num text-[var(--ink-primary)]">
                  {ingredients.length}
                </strong>{' '}
                项配料与成分已逐条对照现行国标及公开药品说明书。
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 标准依据弹窗 */}
      {selectedCitation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="citation-dialog-title"
          onClick={() => onSelectCitation(null)}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-[#0B1210]/60 backdrop-blur-[2px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="overlay-scroll w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-specimen"
          >
            <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[var(--border-hairline)]">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#0B1210] px-2.5 py-1 font-mono text-[12px] font-medium text-emeraldLab-500">
                    <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>{selectedCitation.code}</span>
                  </span>
                  {selectedCitation.newStandard2024 && (
                    <span className="rounded-[3px] bg-risk-danger px-2 py-1 text-[11px] font-bold text-white">
                      2025 实施新国标
                    </span>
                  )}
                </div>
                <h4
                  id="citation-dialog-title"
                  className="font-serif text-[18px] font-bold text-[var(--ink-primary)] leading-[1.35]"
                >
                  {selectedCitation.title}
                </h4>
              </div>

              <button
                type="button"
                aria-label="关闭标准说明"
                onClick={() => onSelectCitation(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] shrink-0 transition-colors duration-150"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="border-l-2 border-emeraldLab-600 bg-[var(--bg-canvas)] pl-4 pr-4 py-3.5 text-[14px] leading-[1.65] text-[var(--ink-primary)] prose-pretty">
                {selectedCitation.excerpt}
              </div>

              <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--ink-secondary)]">
                <span>参考标准条款摘录，供日常消费与用药核验参考</span>
                <button
                  type="button"
                  onClick={() => onSelectCitation(null)}
                  className="shrink-0 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
