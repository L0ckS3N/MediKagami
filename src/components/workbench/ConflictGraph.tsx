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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400 border border-rose-400/40">
            <AlertOctagon className="h-4 w-4" />
          </span>
          <div>
            <h4 className="text-sm sm:text-base font-bold text-white">
              高危冲突警戒连线图（共命中 {conflicts.length} 组）
            </h4>
            <p className="text-[11px] text-white/55">
              由 MCP 确定性引擎自动碰撞生成，硬性覆盖宽松生成结果
            </p>
          </div>
        </div>
        <span className="font-mono text-[10px] uppercase rounded-full bg-rose-600 px-2.5 py-1 font-bold">
          COLLISION ALERT
        </span>
      </div>

      <div className="space-y-4">
        {conflicts.map((conflict) => (
          <div
            key={conflict.id}
            className="rounded-2xl bg-white/[0.04] border border-rose-500/35 p-4 space-y-3.5"
          >
            {/* 节点-脉冲连线-节点 SVG 舞台 */}
            <div className="grid grid-cols-1 sm:grid-cols-11 items-center gap-2">
              <div className="sm:col-span-4 rounded-xl bg-rose-500/15 border border-rose-400/40 px-3.5 py-2.5 text-xs font-semibold text-rose-100 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                <span className="truncate">{conflict.sourceNode}</span>
              </div>

              <div className="sm:col-span-3 flex flex-col items-center justify-center py-1">
                <span className="font-mono text-[10px] text-amber-300 text-center px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 mb-1">
                  {conflict.sharedOrTriggerIngredient}
                </span>
                <svg viewBox="0 0 140 16" className="w-full h-4" aria-hidden="true">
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

              <div className="sm:col-span-4 rounded-xl bg-white/10 border border-white/20 px-3.5 py-2.5 text-xs font-semibold text-white flex items-center gap-2">
                <Pill className="h-4 w-4 text-amber-300 shrink-0" />
                <span className="truncate">{conflict.targetNode}</span>
              </div>
            </div>

            <div>
              <p className="text-sm font-bold text-rose-200">{conflict.headline}</p>
              <p className="mt-1 text-xs leading-relaxed text-white/75">
                {conflict.mechanism}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <span className="text-xs text-emerald-300 font-medium">
                处置建议：{conflict.actionAdvice}
              </span>
              <button
                type="button"
                onClick={() => onSelectCitation(conflict.ragRef)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] text-amber-300 hover:bg-white/20 transition-colors"
              >
                <BookOpenCheck className="h-3.5 w-3.5" />
                <span>[{conflict.ragRef.code}] 核对原文</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
