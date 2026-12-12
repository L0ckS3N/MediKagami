'use client';

import React from 'react';
import Link from 'next/link';
import { ScanSearch, ShieldCheck } from 'lucide-react';
import { MediKagamiMark } from '@/components/brand/MediKagamiMark';

export function FooterSection() {
  return (
    <footer className="border-t border-black/[0.08] bg-ivory py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-2 max-w-md">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0F1916] text-emerald-400">
              <ScanSearch className="h-4 w-4" />
            </div>
            <span className="font-semibold text-[#0F1916] inline-flex items-center gap-1.5">
              <span>食药明鉴 ·</span>
              <MediKagamiMark size="md" />
            </span>
          </div>
          <p className="text-xs text-[#5B6B65] leading-relaxed">
            本应用基于国家食品安全标准（GB 2760-2024 / GB 28050）与常见药品说明书提供日常辅助参考，不构成执业医师诊断或处方建议。
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-3 text-xs text-[#5B6B65]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emeraldLab-50 px-3 py-1 text-emeraldLab-700 border border-emeraldLab-500/20 font-medium">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>实拍原图仅留本机 · 端云分层护隐私</span>
          </span>
          <div className="flex items-center gap-5">
            <Link href="/" className="hover:text-[#0F1916] transition-colors">
              首页
            </Link>
            <Link href="/workbench" className="hover:text-[#0F1916] transition-colors">
              检测工作台
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
