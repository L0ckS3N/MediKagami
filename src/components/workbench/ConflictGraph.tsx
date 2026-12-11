'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { AlertOctagon, BookOpenCheck, Pill, ShieldAlert } from 'lucide-react';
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
    <div className="rounded-[26px] bg-[#0F1815] text-white border border-rose-500/40 p-5 sm:p-6 shadow-specimen-dark space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400 border border-rose-400/40">
          <AlertOctagon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h4 className="text-sm sm:text-base font-bold text-white">
            高危冲突提醒（共 {conflicts.length} 项）
          </h4>
          <p className="text-xs text-white/60">
            检测到以下成分存在明确配伍或饮食禁忌，请避免同用
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {conflicts.map((conflict) => (
          <div
            key={conflict.id}
            className="rounded-2xl bg-white/[0.04] border border-rose-500/35 p-4 space-y-3.5"
          >
            {/* 冲突关联示意图 */}
            <div className="grid grid-cols-1 sm:grid-cols-11 items-center gap-2.5">
              <div className="sm:col-span-4 rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2.5 text-xs font-semibold text-rose-100 flex items-center gap-2 min-w-0">
                <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                <span className="break-words">{conflict.sourceNode}</span>
              </div>

              <div className="sm:col-span-3 flex flex-col items-center justify-center py-0.5">
                <span className="text-[11px] text-amber-300 text-center px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 mb-1 break-words max-w-full">
                  {conflict.sharedOrTriggerIngredient}
                </span>
                <svg
                  viewBox="0 0 140 16"
                  className="hidden sm:block w-full h-4"
                  aria-hidden="true"
                >
                  <motion.line
                    x1="4"
                    y1="8"
                    x2="136"
                    y2="8"
                    stroke="#F97066"
                    strokeWidth="2.5"
                    strokeDasharray="6 5"
                    initial={{ strokeDashoffset: 44 }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
                  />
                  <circle cx="4" cy="8" r="3.5" fill="#F97066" />
                  <circle cx="136" cy="8" r="3.5" fill="#FBBF24" />
                </svg>
              </div>

              <div className="sm:col-span-4 rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 text-xs font-semibold text-white flex items-center gap-2 min-w-0">
                <Pill className="h-4 w-4 text-amber-300 shrink-0" />
                <span className="break-words">{conflict.targetNode}</span>
              </div>
            </div>

            <div>
              <p className="text-sm font-bold text-rose-200">{conflict.headline}</p>
              <p className="mt-1 text-xs leading-relaxed text-white/75">
                {conflict.mechanism}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/10">
              <span className="text-xs text-emerald-300 font-medium leading-relaxed">
                建议：{conflict.actionAdvice}
              </span>
              <button
                type="button"
                onClick={() => onSelectCitation(conflict.ragRef)}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-white/20 transition-colors"
              >
                <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                <span>查看依据（{conflict.ragRef.code}）</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
