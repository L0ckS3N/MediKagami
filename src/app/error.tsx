'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-alabaster flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-[28px] bg-ivory border border-black/10 p-7 shadow-xl text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold text-[#0F1916]">页面遇到了一点小问题</h2>
        <p className="text-xs text-[#5B6B65] leading-relaxed">
          {error.message || '系统已自动拦截异常，您的本地家庭档案与记录均安全无损。'}
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1916] px-4 py-2.5 text-xs font-semibold text-white hover:bg-emeraldLab-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重新加载
          </button>
          <Link
            href="/"
            className="rounded-xl border border-black/15 bg-white px-4 py-2.5 text-xs font-semibold text-[#0F1916] hover:bg-alabaster"
          >
            返回首页
          </Link>
        </div>
      </div>
    </div>
  );
}
