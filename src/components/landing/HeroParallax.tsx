'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUpRight,
  CheckCircle2,
  Pill,
  Sparkles,
} from 'lucide-react';

export function HeroParallax() {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 8, ry: px * 10 });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  return (
    <section className="relative overflow-x-clip pt-28 pb-16 sm:pt-32 sm:pb-20 lg:pt-36 lg:pb-24">
      {/* 柔和背景纹理与光晕 */}
      <div className="pointer-events-none absolute inset-0 bg-lab-grid opacity-75" />
      <div className="pointer-events-none absolute -top-24 right-[-10%] h-[460px] w-[460px] rounded-full bg-emeraldLab-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-0 left-[-8%] h-[380px] w-[380px] rounded-full bg-amber-400/10 blur-[120px]" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* 左侧主文案 */}
          <div className="lg:col-span-6 space-y-6 min-w-0">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="inline-flex items-center gap-2 rounded-full border border-emeraldLab-600/20 bg-ivory/90 px-3.5 py-1.5 text-xs font-medium text-emeraldLab-900 shadow-sm"
            >
              <span className="h-2 w-2 rounded-full bg-emeraldLab-500 shrink-0" />
              <span>家庭食品配料与用药安全助手</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.06 }}
              className="text-3xl sm:text-5xl xl:text-[56px] font-bold tracking-tight text-[#0F1916] leading-[1.15]"
            >
              每一口食物与药片，
              <br />
              都值得被
              <span className="relative inline-block px-1.5 text-emeraldLab-700">
                精准看清
                <span className="absolute left-0 right-0 bottom-1 -z-10 h-3 rounded-sm bg-emeraldLab-500/20" />
              </span>
              。
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.12 }}
              className="max-w-xl text-base sm:text-[17px] leading-relaxed text-[#465650]"
            >
              为家里的每一位成员建立专属健康档案与常备药箱。拍下配料表或药盒，快速识别隐蔽添加剂、过敏原与食药冲突，把晦涩说明转化为清晰的红绿灯建议。
            </motion.p>

            {/* 操作入口 */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.18 }}
              className="flex flex-wrap items-center gap-3 pt-1"
            >
              <Link
                href="/workbench"
                className="group inline-flex items-center gap-2 rounded-2xl bg-[#0F1916] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-black/15 hover:bg-emeraldLab-700 transition-all hover:-translate-y-0.5"
              >
                <Sparkles className="h-4 w-4 text-emerald-300 shrink-0" />
                <span>进入检测工作台</span>
                <ArrowUpRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>

              <a
                href="#scenarios"
                className="inline-flex items-center gap-2 rounded-2xl border border-black/15 bg-ivory/90 px-5 py-3.5 text-sm font-semibold text-[#0F1916] hover:bg-white transition-colors"
              >
                <span>了解核心功能</span>
                <ArrowDown className="h-4 w-4 shrink-0" />
              </a>
            </motion.div>

            {/* 简洁要点 */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.24 }}
              className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 border-t border-black/[0.08] text-xs sm:text-sm text-[#4D5D57]"
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emeraldLab-600 shrink-0" />
                对照 GB 2760-2024 新国标
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emeraldLab-600 shrink-0" />
                常备药箱联动预警
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emeraldLab-600 shrink-0" />
                档案仅存本机
              </span>
            </motion.div>
          </div>

          {/* 右侧精选示例视觉卡 */}
          <div
            className="lg:col-span-6 flex items-center justify-center min-w-0"
            onMouseMove={handleMouseMove}
            onMouseLeave={resetTilt}
          >
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{
                opacity: 1,
                y: 0,
                rotateX: tilt.rx,
                rotateY: tilt.ry,
              }}
              transition={{ type: 'spring', stiffness: 170, damping: 22 }}
              style={{ transformPerspective: 1100 }}
              className="relative w-full max-w-[520px] overflow-hidden rounded-[28px] bg-[#0F1815] text-white p-5 sm:p-7 shadow-specimen-dark border border-white/10"
            >
              <div className="pointer-events-none absolute inset-0 bg-lab-grid-dark opacity-65" />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-emerald-400/20 via-emerald-400/5 to-transparent animate-scanBeam border-t border-emerald-400/60" />

              {/* 顶部视角行 */}
              <div className="relative flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300/90">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  食药冲突预警示例
                </span>
                <span className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-white/85">
                  当前成员：慢病爷爷（68岁）
                </span>
              </div>

              {/* 检品信息 */}
              <div className="relative mt-5 rounded-2xl bg-white/[0.05] border border-white/10 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] text-white/55">待检饮品</p>
                    <h3 className="mt-0.5 text-base sm:text-lg font-semibold text-white">
                      鲜榨红西柚气泡饮 (480mL)
                    </h3>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#D92D20]/25 border border-[#F97066]/45 px-2.5 py-1 text-xs font-semibold text-[#FDA29B]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    严禁同服
                  </span>
                </div>

                {/* 配料标签 */}
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-lg bg-white/10 px-2.5 py-1 text-white/75">
                    碳酸水
                  </span>
                  <span className="rounded-lg bg-amber-500/20 border border-amber-400/35 px-2.5 py-1 text-amber-200 font-medium">
                    果葡糖浆 · 含糖 39.2g
                  </span>
                  <span className="rounded-lg bg-[#D92D20]/30 border border-[#F97066]/70 px-2.5 py-1 text-[#FECACA] font-semibold">
                    西柚浓缩汁 ✕ 氨氯地平
                  </span>
                </div>

                {/* 冲突关系 */}
                <div className="rounded-xl bg-black/35 border border-[#F97066]/30 p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span className="rounded-lg bg-[#D92D20]/20 px-2.5 py-1.5 font-medium text-rose-200 text-center sm:text-left">
                      西柚呋喃香豆素
                    </span>
                    <div className="flex items-center justify-center sm:flex-1 px-1">
                      <span className="rounded-md bg-[#D92D20] px-2 py-0.5 text-[10px] font-medium text-white whitespace-nowrap">
                        阻碍药物代谢
                      </span>
                    </div>
                    <span className="rounded-lg bg-white/10 px-2.5 py-1.5 font-medium text-white inline-flex items-center justify-center sm:justify-start gap-1">
                      <Pill className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                      在服·氨氯地平
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-white/75">
                    西柚成分会抑制肠道代谢酶，导致降压药血药浓度异常升高，极易引起突发低血压与头晕跌倒。
                  </p>
                </div>
              </div>

              {/* 底部简洁提示 */}
              <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/55">
                <span>参考依据：临床食药交互警示</span>
                <Link
                  href="/workbench?sample=sample-grapefruit-soda"
                  className="text-emerald-300 hover:text-emerald-200 font-medium inline-flex items-center gap-1 transition-colors"
                >
                  <span>在工作台查看完整报告</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
