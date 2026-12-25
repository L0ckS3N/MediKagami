import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { KagamiSeal } from '@/components/brand/MediKagamiMark';

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="min-h-screen bg-[var(--bg-canvas)] bg-prism-ambient-hero flex items-center justify-center p-6"
    >
      <div className="max-w-md w-full rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden shadow-specimen">
        <div className="h-[3px] w-full bg-prism-bar" />
        <div className="p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5">
              <KagamiSeal className="h-6 w-6" />
              <span className="font-serif text-[14px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
                食药明鉴
              </span>
            </div>
            <span className="font-mono text-[12px] font-semibold tabular-num px-2 py-0.5 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-emeraldLab-700">
              404
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="font-serif text-[24px] font-bold text-[var(--ink-primary)] leading-[1.3] tracking-[-0.02em]">
              页面未找到
            </h1>
            <p className="text-[13.5px] text-[var(--ink-secondary)] leading-[1.65] prose-pretty">
              您访问的页面不存在或地址已变更，请返回首页继续浏览，或直接进入工作台开始食药安全核验。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[var(--border-hairline)]">
            <Link
              href="/workbench"
              className="relative overflow-hidden inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-[#101C18] transition-[background-color,transform] duration-150 active:scale-[0.96]"
            >
              <span>进入检测工作台</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#FB923C]" strokeWidth={1.75} />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
              />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition-colors duration-150"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>返回首页</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
