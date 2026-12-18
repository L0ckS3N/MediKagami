'use client';

import React, { useState } from 'react';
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
    <section className="dark-surface rounded-[4px] bg-[#0B1210] text-[#F6F5F0] border border-[rgba(246,245,240,0.16)] overflow-hidden">
      <div aria-hidden="true" className="h-[2px] w-full bg-prism-bar-dark" />
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="focus-ring-inset w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-[#101C18] transition-colors duration-150"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[3px] bg-[#101C18] text-emeraldLab-500 border border-emeraldLab-500/35">
            <Cpu className={cn('h-4 w-4', isRunning && 'animate-spin')} strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="text-[13px] font-semibold text-[#F6F5F0]">
                {isRunning
                  ? 'Agent 正在自主调度 MCP 与混合 RAG…'
                  : `Agent 与 MCP 确定性执行链路（共 ${steps.length} 步）`}
              </span>
              <span className="font-mono text-[11px] tabular-num text-emeraldLab-500">
                {totalMs} ms
              </span>
            </div>
            <p className="text-[12px] text-[rgba(246,245,240,0.72)] truncate mt-0.5">
              {steps[steps.length - 1]?.summary || '准备就绪'}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 text-[12px] text-[rgba(246,245,240,0.78)] shrink-0">
          <span>{expanded ? '收起链路' : '展开核验'}</span>
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-[rgba(246,245,240,0.14)] divide-y divide-[rgba(246,245,240,0.1)]">
          {steps.map((step, idx) => {
            const payloadOpen = openPayloadId === step.id;
            return (
              <div key={step.id} className="px-5 py-3.5 bg-[#0B1210]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {step.status === 'intercepted' ? (
                      <ShieldAlert className="h-4 w-4 text-[#FDA29B] shrink-0 mt-0.5" />
                    ) : step.status === 'flagged' ? (
                      <AlertTriangle className="h-4 w-4 text-[#FCD34D] shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emeraldLab-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        <span className="font-mono text-[11px] tabular-num text-[rgba(246,245,240,0.55)]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="text-[13px] font-semibold text-[#F6F5F0]">
                          {step.title}
                        </span>
                        <span className="font-mono text-[11px] tabular-num text-emeraldLab-500">
                          {step.durationMs} ms
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] text-[rgba(246,245,240,0.78)] leading-[1.55]">
                        {step.summary}
                      </p>
                    </div>
                  </div>

                  {step.payloadPreview && (
                    <button
                      type="button"
                      aria-expanded={payloadOpen}
                      onClick={() =>
                        setOpenPayloadId(payloadOpen ? null : step.id)
                      }
                      className="shrink-0 inline-flex items-center gap-1 rounded-[3px] border border-[rgba(246,245,240,0.2)] bg-[#101C18] px-2.5 py-1 font-mono text-[11px] text-emeraldLab-500 hover:border-emeraldLab-500 transition-colors duration-150"
                    >
                      <Code2 className="h-3 w-3" />
                      <span>{payloadOpen ? '隐藏载荷' : 'JSON-RPC'}</span>
                    </button>
                  )}
                </div>

                {payloadOpen && step.payloadPreview && (
                  <pre className="mt-3 overflow-x-auto rounded-[3px] bg-black/60 p-3 font-mono text-[11px] leading-[1.55] text-emeraldLab-100 border border-[rgba(246,245,240,0.12)]">
                    {JSON.stringify(step.payloadPreview, null, 2)}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
