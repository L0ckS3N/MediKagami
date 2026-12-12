'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpenCheck,
  Eye,
  Lock,
  Sparkles,
} from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: BookOpenCheck,
    title: '权威标准可追溯',
    description:
      '对照《GB 2760-2024》食品添加剂新国标与常见药品说明书，点击任一风险提示即可查看原始条款依据。',
    accent: 'bg-emeraldLab-50 text-emeraldLab-700 border-emeraldLab-500/20',
  },
  {
    icon: Lock,
    title: '端云分层，原图不出端',
    description:
      '登录后家庭档案与常备药箱自动跨端同步；您上传的实拍包装与药盒原图仅在浏览器压缩涂抹，绝不落盘云端服务器。',
    accent: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    icon: Eye,
    title: '长辈友好，易于分享',
    description:
      '一键开启高对比大字模式，检测报告可生成清晰长图发给家人，也能直接导出手机服药提醒日历。',
    accent: 'bg-sky-50 text-sky-800 border-sky-200',
  },
];

export function ArchitectureBento() {
  return (
    <section
      id="trust"
      className="relative py-16 sm:py-24 bg-alabaster overflow-x-clip"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-12">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold tracking-wider text-emeraldLab-700">
            安全保障
          </p>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#0F1916] leading-tight">
            贴近日常家庭习惯，每一步都清晰放心
          </h2>
        </div>

        {/* 3 核心保障卡片 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {HIGHLIGHTS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.title}
                initial={{ opacity: 0.85, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                transition={{ duration: 0.28, delay: idx * 0.05 }}
                className="rounded-[24px] bg-ivory border border-black/[0.08] p-6 shadow-sm flex flex-col gap-4"
              >
                <div
                  className={`h-11 w-11 rounded-2xl border flex items-center justify-center ${item.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-lg font-bold text-[#0F1916]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#4D5D57] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* 底部工作台入口引导 */}
        <div className="rounded-[28px] bg-[#0F1916] text-white p-6 sm:p-10 border border-white/10 shadow-specimen-dark flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight">
              准备好为家人把关每一份食药了吗？
            </h3>
            <p className="text-sm text-white/70 leading-relaxed">
              无需注册登录，立即进入检测工作台查看常见示例，或拍照上传家里的食品配料表与常备药盒。
            </p>
          </div>

          <Link
            href="/workbench"
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-2xl bg-emeraldLab-500 px-6 py-3.5 text-sm font-semibold text-[#06241B] hover:bg-emerald-400 transition-colors"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>立即进入工作台</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>
        </div>
      </div>
    </section>
  );
}
