'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  ShieldAlert,
} from 'lucide-react';
import type { McpTraceStep } from '@/types/medilens';
import { cn } from '@/lib/utils';

interface AgentTraceCardProps {
  steps: McpTraceStep[];
  isRunning?: boolean;
}

export function AgentTraceCard({ steps, isRunning = false }: AgentTraceCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [openPayloadId, setOpenPayloadId] = useState<string | null>(null);

  const totalMs = steps.reduce((acc, s) => acc + s.durationMs, 0);

  return (
    <div className="rounded-[22px] bg-[#0F1815] text-white border border-white/10 overflow-hidden shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 text-left hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
            <Cpu className={cn('h-4 w-4', isRunning && 'animate-spin')} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-semibold text-white">
                {isRunning
                  ? 'Agent 正在自主规划并调度 MCP / RAG…'
                  : `Agent & MCP 确定性执行链（共 ${steps.length} 步）`}
              </span>
              <span className="font-mono text-[10px] rounded-md bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 border border-emerald-400/25">
                {totalMs}ms
              </span>
            </div>
            <p className="text-[11px] text-white/55 truncate mt-0.5">
              {steps[steps.length - 1]?.summary || '准备就绪'}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-white/65 shrink-0">
          <span>{expanded ? '收起链路' : '展开核验'}</span>
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-white/10 space-y-2.5">
          {steps.map((step, idx) => {
            const payloadOpen = openPayloadId === step.id;
            return (
              <motion.div
                key={step.id}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.04 }}
                className="rounded-xl bg-white/[0.04] border border-white/10 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {step.status === 'intercepted' ? (
                      <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    ) : step.status === 'flagged' ? (
                      <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-white">
                          {step.title}
                        </span>
                        <span className="font-mono text-[10px] text-white/45">
                          {step.durationMs}ms
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-white/70 leading-relaxed">
                        {step.summary}
                      </p>
                    </div>
                  </div>

                  {step.payloadPreview && (
                    <button
                      type="button"
                      onClick={() =>
                        setOpenPayloadId(payloadOpen ? null : step.id)
                      }
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 font-mono text-[10px] text-emerald-300 hover:bg-white/15"
                    >
                      <Code2 className="h-3 w-3" />
                      {payloadOpen ? '隐藏 JSON' : 'JSON-RPC'}
                    </button>
                  )}
                </div>

                {payloadOpen && step.payloadPreview && (
                  <pre className="mt-2.5 overflow-x-auto rounded-lg bg-black/50 p-2.5 font-mono text-[10px] text-emerald-200/90 border border-white/10">
                    {JSON.stringify(step.payloadPreview, null, 2)}
                  </pre>
                )}
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
