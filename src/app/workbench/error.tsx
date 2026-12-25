'use client';

import React from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';

export default function WorkbenchError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      id="main-content"
      className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6"
    >
      <div className="max-w-md w-full rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden">
        <div className="h-[3px] w-full bg-risk-danger" />
        <div className="p-6 sm:p-7 space-y-4">
          <h1 className="font-serif text-[22px] font-bold text-[var(--ink-primary)] leading-[1.3]">
            检测工作台暂时中断
          </h1>
          <p className="text-[13px] text-[var(--ink-secondary)] leading-[1.6] prose-pretty">
            系统已自动拦截临时异常，请点击重试恢复检测工作台，您的健康档案与历史记录不会丢失。
          </p>
          {error.digest && (
            <p className="font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
              参考编号：{error.digest}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>重试工作台</span>
            </button>
            <Link
              href="/"
              className="inline-flex items-center h-9 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition-colors duration-150"
            >
              返回首页
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
