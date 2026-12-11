'use client';

import React, { useEffect } from 'react';
import { BookOpenCheck, X } from 'lucide-react';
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
      <div className="rounded-[26px] bg-ivory border border-black/10 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-base font-bold text-[#0F1916]">配料与成分明细</h4>
            <p className="text-xs text-[#5B6B65] mt-0.5">
              点击带有标准标签的成分，可查看相关参考依据
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#5B6B65] shrink-0">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D92D20]" /> 高危
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D98200]" /> 留意
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0E8A5F]" /> 常规
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ingredients.map((item, idx) => {
            const meta = getRiskMeta(item.riskLevel);
            const hasRef = Boolean(item.ragRef);
            return (
              <div
                key={`${item.name}-${idx}`}
                onClick={() => item.ragRef && onSelectCitation(item.ragRef)}
                className={cn(
                  'rounded-2xl p-3.5 border transition-all flex flex-col justify-between gap-2 min-w-0',
                  meta.colorBg,
                  meta.colorBorder,
                  hasRef && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-sm'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={cn('h-2.5 w-2.5 rounded-full shrink-0', meta.dot)} />
                    <span className="text-sm font-bold text-[#0F1916] break-words">
                      {item.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.ragRef?.newStandard2024 && (
                      <span className="rounded bg-[#D92D20] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        新国标
                      </span>
                    )}
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[10px] font-semibold bg-white/80',
                        meta.colorText
                      )}
                    >
                      {meta.shortLabel}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#384842] leading-relaxed">
                  {item.shortReason}
                </p>

                {item.ragRef && (
                  <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-emeraldLab-700">
                    <span className="inline-flex items-center gap-1 font-medium truncate">
                      <BookOpenCheck className="h-3 w-3 shrink-0" />
                      <span className="truncate">{item.ragRef.code}</span>
                    </span>
                    <span className="text-[#667771] shrink-0">查看依据 →</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 标准依据弹窗 */}
      {selectedCitation && (
        <div
          onClick={() => onSelectCitation(null)}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-ivory border border-black/15 p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#0F1916] px-2.5 py-1 text-xs font-semibold text-emerald-300">
                    <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                    {selectedCitation.code}
                  </span>
                  {selectedCitation.newStandard2024 && (
                    <span className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white">
                      2025 实施新国标
                    </span>
                  )}
                </div>
                <h4 className="mt-2.5 text-base sm:text-lg font-bold text-[#0F1916]">
                  {selectedCitation.title}
                </h4>
              </div>

              <button
                type="button"
                aria-label="关闭标准说明"
                onClick={() => onSelectCitation(null)}
                className="rounded-xl p-1.5 text-[#52625C] hover:bg-black/5 shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-alabaster border border-black/10 p-4 text-sm leading-relaxed text-[#25342F]">
              {selectedCitation.excerpt}
            </div>

            <div className="flex items-center justify-between gap-3 text-xs text-[#5B6B65]">
              <span>参考标准条款摘录，供日常消费与用药参考</span>
              <button
                type="button"
                onClick={() => onSelectCitation(null)}
                className="shrink-0 rounded-xl bg-[#0F1916] px-4 py-2 text-xs font-semibold text-white hover:bg-emeraldLab-700"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
