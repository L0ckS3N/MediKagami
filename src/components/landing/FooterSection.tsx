'use client';

import React from 'react';
import Link from 'next/link';
import { KagamiSeal, MediKagamiMark } from '@/components/brand/MediKagamiMark';

export function FooterSection() {
  return (
    <footer className="relative border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <div aria-hidden="true" className="h-[2px] w-full bg-prism-bar opacity-80" />
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Colophon Brand */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <KagamiSeal className="h-6 w-6" />
            <span className="font-serif font-bold text-[15px] text-[var(--ink-primary)]">
              食药明鉴
            </span>
            <span
              aria-hidden="true"
              className="h-3.5 w-px bg-[var(--border-strong)]"
            />
            <MediKagamiMark size="sm" />
          </div>
          <p className="text-[13px] text-[var(--ink-secondary)] leading-[1.6]">
            实拍原图仅留本机浏览器，结构化档案与药箱端云分层同步。
          </p>
        </div>

        {/* Clinical Disclaimer */}
        <div className="lg:col-span-5 text-[13px] text-[var(--ink-secondary)] leading-[1.6] prose-pretty">
          本应用基于《GB 2760-2024 食品添加剂使用标准》《GB 28050》及公开 OTC 药品说明书提供日常辅助信息核验，不构成执业医师医疗诊断或处方建议。如遇急性中毒或危重症状，请立即拨打 120 急救电话。
        </div>

        {/* Navigation Links */}
        <div className="lg:col-span-3 flex flex-wrap lg:justify-end gap-x-6 gap-y-2 text-[14px] text-[var(--ink-primary)]">
          <Link
            href="/"
            className="underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-emeraldLab-600 transition-colors duration-150"
          >
            首页叙事
          </Link>
          <Link
            href="/workbench"
            className="underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-emeraldLab-600 transition-colors duration-150"
          >
            检测工作台
          </Link>
        </div>
      </div>
    </footer>
  );
}
