'use client';

import React from 'react';
import Link from 'next/link';
import { ScanSearch, ShieldCheck } from 'lucide-react';
import { MediKagamiMark } from '@/components/brand/MediKagamiMark';

export function FooterSection() {
  return (
    <footer className="border-t border-black/10 bg-ivory py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0F1916] text-emerald-400">
              <ScanSearch className="h-4 w-4" />
            </div>
            <span className="font-semibold text-[#0F1916] inline-flex items-center gap-1.5">
              <span>食药明鉴 ·</span>
              <MediKagamiMark size="md" />
            </span>
          </div>
          <p className="mt-2 text-xs text-[#5B6B65] max-w-md leading-relaxed">
            全国高校 AI Web 开发挑战赛（国赛 · C 组）参赛作品。本应用基于国家食品安全标准（GB 2760-2024 / GB 28050）与常见 OTC 说明书提供辅助核验，不构成执业医师医疗诊断或处方建议。
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2 text-xs text-[#5B6B65]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emeraldLab-50 px-3 py-1 text-emeraldLab-700 border border-emeraldLab-500/20 font-medium">
            <ShieldCheck className="h-3.5 w-3.5" />
            本地 IndexedDB 隐私保护 · EdgeOne Makers 静态加速
          </span>
          <div className="flex items-center gap-4 pt-1">
            <Link href="/" className="hover:text-[#0F1916] transition-colors">
              叙事首页
            </Link>
            <Link href="/workbench" className="hover:text-[#0F1916] transition-colors">
              全屏工作台
            </Link>
            <Link href="/#scrollytelling" className="hover:text-[#0F1916] transition-colors">
              回到顶部叙事
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
