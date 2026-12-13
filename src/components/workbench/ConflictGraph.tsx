'use client';

import React from 'react';
import { BookOpenCheck } from 'lucide-react';
import type { ConflictLink, RagReference } from '@/types/medilens';

interface ConflictGraphProps {
  conflicts: ConflictLink[];
  onSelectCitation: (ref: RagReference) => void;
}

export function ConflictGraph({
  conflicts,
  onSelectCitation,
}: ConflictGraphProps) {
  if (conflicts.length === 0) return null;

  return (
    <section className="dark-surface rounded-[4px] bg-[#0B1210] text-[#F6F5F0] border border-[#D92D20]/70 overflow-hidden">
      <div className="h-[3px] w-full bg-[#D92D20]" />

      {/* 顶部标题行 */}
      <div className="px-5 sm:px-6 py-4 border-b border-[rgba(246,245,240,0.14)] flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h3 className="font-serif text-[17px] font-bold text-[#F6F5F0]">
            高危冲突药理图谱
          </h3>
          <span className="font-mono text-[12px] tabular-num text-[#FDA29B]">
            共 {conflicts.length} 项配伍禁忌
          </span>
        </div>
        <span className="text-[12px] text-[rgba(246,245,240,0.75)]">
          检测到明确食药或复方重叠禁忌，请勿同用
        </span>
      </div>

      {/* 逐项响应式三节点正交图谱（完整展示全部药名，零截断、零手机端横向溢出） */}
      <div className="divide-y divide-[rgba(246,245,240,0.14)]">
        {conflicts.map((conflict) => (
          <div key={conflict.id} className="p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_28px_minmax(0,1fr)_28px_minmax(0,1fr)] items-stretch gap-2 sm:gap-0">
              {/* 节点 1：当前检品成分 */}
              <div className="rounded-[4px] bg-[#101C18] border border-[rgba(246,245,240,0.24)] border-l-[3px] border-l-[#D92D20] px-3.5 py-3 flex flex-col justify-center min-w-0">
                <span className="text-[11px] text-[rgba(246,245,240,0.68)]">
                  当前检品成分
                </span>
                <span className="mt-1 text-[13px] font-semibold text-[#F6F5F0] leading-[1.4] break-words">
                  {conflict.sourceNode}
                </span>
              </div>

              {/* 正交箭头 1（桌面横连 / 移动竖连） */}
              <div
                aria-hidden="true"
                className="flex items-center justify-center py-0.5 sm:py-0"
              >
                <svg
                  viewBox="0 0 28 16"
                  className="hidden sm:block w-7 h-4 shrink-0"
                >
                  <line x1="0" y1="8" x2="21" y2="8" stroke="#D92D20" strokeWidth="1.6" />
                  <path d="M 19 4 L 27 8 L 19 12 z" fill="#D92D20" />
                </svg>
                <svg
                  viewBox="0 0 16 20"
                  className="sm:hidden w-4 h-5 shrink-0"
                >
                  <line x1="8" y1="0" x2="8" y2="14" stroke="#D92D20" strokeWidth="1.6" />
                  <path d="M 4 12 L 8 19 L 12 12 z" fill="#D92D20" />
                </svg>
              </div>

              {/* 节点 2：核心触发冲突介质 */}
              <div className="rounded-[4px] bg-[#1F0D0F] border border-[#D92D20] px-3.5 py-3 flex flex-col justify-center text-left sm:text-center min-w-0">
                <span className="text-[11px] font-semibold text-[#FCD34D]">
                  触发冲突介质
                </span>
                <span className="mt-1 text-[13px] font-bold text-[#FEECEB] leading-[1.4] break-words">
                  {conflict.sharedOrTriggerIngredient}
                </span>
              </div>

              {/* 正交箭头 2 */}
              <div
                aria-hidden="true"
                className="flex items-center justify-center py-0.5 sm:py-0"
              >
                <svg
                  viewBox="0 0 28 16"
                  className="hidden sm:block w-7 h-4 shrink-0"
                >
                  <line x1="0" y1="8" x2="21" y2="8" stroke="#D92D20" strokeWidth="1.6" />
                  <path d="M 19 4 L 27 8 L 19 12 z" fill="#D92D20" />
                </svg>
                <svg
                  viewBox="0 0 16 20"
                  className="sm:hidden w-4 h-5 shrink-0"
                >
                  <line x1="8" y1="0" x2="8" y2="14" stroke="#D92D20" strokeWidth="1.6" />
                  <path d="M 4 12 L 8 19 L 12 12 z" fill="#D92D20" />
                </svg>
              </div>

              {/* 节点 3：关联在服 / 冲突对象 */}
              <div className="rounded-[4px] bg-[#101C18] border border-[rgba(246,245,240,0.24)] border-l-[3px] border-l-[#C27803] px-3.5 py-3 flex flex-col justify-center min-w-0">
                <span className="text-[11px] text-[rgba(246,245,240,0.68)]">
                  关联在服 / 冲突对象
                </span>
                <span className="mt-1 text-[13px] font-semibold text-[#F6F5F0] leading-[1.4] break-words">
                  {conflict.targetNode}
                </span>
              </div>
            </div>

            {/* 机制与实操截断建议 */}
            <div className="space-y-1.5">
              <p className="text-[15px] font-bold text-[#FEECEB]">
                {conflict.headline}
              </p>
              <p className="text-[13px] leading-[1.6] text-[rgba(246,245,240,0.82)] prose-pretty">
                {conflict.mechanism}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[rgba(246,245,240,0.12)]">
              <span className="text-[13px] text-emeraldLab-500 font-medium leading-[1.5]">
                处置建议：{conflict.actionAdvice}
              </span>
              <button
                type="button"
                onClick={() => onSelectCitation(conflict.ragRef)}
                className="shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-[4px] border border-[rgba(246,245,240,0.25)] bg-[#101C18] text-[12px] font-medium text-[#FEF6E4] hover:border-emeraldLab-500 transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <BookOpenCheck className="h-3.5 w-3.5 text-emeraldLab-500 shrink-0" />
                <span>查阅依据（{conflict.ragRef.code}）</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
