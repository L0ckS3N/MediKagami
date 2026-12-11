'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useScroll, useTransform } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUpRight,
  Cpu,
  Database,
  Pill,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { MediKagamiMark } from '@/components/brand/MediKagamiMark';

export function HeroParallax() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });

  // 多景深视差位移层（背景网格、主文案、光学透镜、前排浮标各不相同！）
  const bgGridY = useTransform(scrollYProgress, [0, 1], [0, 110]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, 75]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.72], [1, 0.12]);
  const lensY = useTransform(scrollYProgress, [0, 1], [0, -70]);
  const lensRotate = useTransform(scrollYProgress, [0, 1], [0, -4]);
  const chipFastY = useTransform(scrollYProgress, [0, 1], [0, -145]);
  const chipSlowY = useTransform(scrollYProgress, [0, 1], [0, -95]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 10, ry: px * 12 });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  return (
    <section
      ref={sectionRef}
      className="relative min-h-[100svh] overflow-hidden pt-28 pb-20 lg:pt-32 lg:pb-24 flex items-center"
    >
      {/* Parallax Layer 0: 实验室精密网格 + 光学柔光 */}
      <motion.div
        style={{ y: bgGridY }}
        className="pointer-events-none absolute inset-0 bg-lab-grid opacity-85"
      />
      <div className="pointer-events-none absolute -top-24 right-[-10%] h-[540px] w-[540px] rounded-full bg-emeraldLab-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-0 left-[-8%] h-[420px] w-[420px] rounded-full bg-amber-400/10 blur-[120px]" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          {/* Left Editorial Typography Column */}
          <motion.div
            style={{ y: copyY, opacity: copyOpacity }}
            className="lg:col-span-6 space-y-7"
          >
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="inline-flex flex-wrap items-center gap-2 rounded-full border border-emeraldLab-600/20 bg-ivory/90 px-3.5 py-1.5 text-xs font-medium text-emeraldLab-900 shadow-sm"
            >
              <span className="inline-flex h-2 w-2 rounded-full bg-emeraldLab-500" />
              <span>全国高校 AI Web 开发挑战赛 · 国赛作品</span>
              <span className="text-black/20">|</span>
              <span className="font-mono text-[11px] text-emeraldLab-700">
                GB 2760-2024 × MCP × RAG
              </span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.08 }}
              className="text-4xl sm:text-5xl xl:text-[58px] font-bold tracking-tight text-[#0F1916] leading-[1.12]"
            >
              每一口食物与药片，
              <br />
              都值得被
              <span className="relative inline-block px-1.5 text-emeraldLab-700">
                精准看清
                <span className="absolute left-0 right-0 bottom-1.5 -z-10 h-3 rounded-sm bg-emeraldLab-500/20" />
              </span>
              。
            </motion.h1>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.12 }}
              className="flex items-baseline gap-3 flex-wrap"
            >
              <MediKagamiMark size="lg" showPrismUnderline />
              <span className="font-mono text-xs text-[#5B6B65] bg-ivory/90 border border-black/[0.08] px-2.5 py-1 rounded-full">
                鏡 Kagami · 暗嵌 AI 光学明镜
              </span>
            </motion.div>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.16 }}
              className="max-w-xl text-base sm:text-[17px] leading-relaxed text-[#465650]"
            >
              <strong className="font-semibold text-[#0F1916]">食药明鉴 · </strong>
              <MediKagamiMark size="md" className="mx-0.5" />{' '}
              是面向中国家庭的 AI Native 食药安全明镜。将
              <span className="text-[#0F1916] font-medium">「家庭数字孪生视角」</span>、
              <span className="text-[#0F1916] font-medium">「在服小药箱食药联动」</span>与
              <span className="text-[#0F1916] font-medium">「确定性 MCP 防幻觉引擎」</span>
              融为一体，把晦涩的配料表与说明书，瞬间转化为可追溯的红绿灯护盾。
            </motion.p>

            {/* CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.24 }}
              className="flex flex-wrap items-center gap-3.5 pt-1"
            >
              <a
                href="#workbench"
                className="group inline-flex items-center gap-2 rounded-2xl bg-[#0F1916] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-black/15 hover:bg-emeraldLab-700 transition-all hover:-translate-y-0.5"
              >
                <Sparkles className="h-4 w-4 text-emerald-300" />
                <span>一键体验 6 组真实案例</span>
                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </a>

              <a
                href="#scrollytelling"
                className="inline-flex items-center gap-2 rounded-2xl border border-black/15 bg-ivory/90 px-5 py-3.5 text-sm font-semibold text-[#0F1916] hover:bg-white transition-all"
              >
                <span>向下滑动 · 滚动叙事</span>
                <ArrowDown className="h-4 w-4 animate-bounce" />
              </a>

              <Link
                href="/workbench"
                className="text-xs font-mono text-[#5B6B65] underline decoration-black/20 underline-offset-4 hover:text-emeraldLab-700"
              >
                全屏工作台 /workbench
              </Link>
            </motion.div>

            {/* Telemetry Key Metrics */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.32 }}
              className="grid grid-cols-3 gap-3 pt-4 border-t border-black/[0.08]"
            >
              <div>
                <p className="font-mono text-xl sm:text-2xl font-bold text-[#0F1916]">
                  &lt;50<span className="text-sm font-medium text-emeraldLab-700">ms</span>
                </p>
                <p className="mt-0.5 text-xs text-[#5B6B65]">家庭角色秒切重算</p>
              </div>
              <div>
                <p className="font-mono text-xl sm:text-2xl font-bold text-[#0F1916]">
                  5<span className="text-sm font-medium text-emeraldLab-700"> Tools</span>
                </p>
                <p className="mt-0.5 text-xs text-[#5B6B65]">标准 MCP 确定性防幻觉</p>
              </div>
              <div>
                <p className="font-mono text-xl sm:text-2xl font-bold text-[#0F1916]">
                  0<span className="text-sm font-medium text-emeraldLab-700"> Cloud</span>
                </p>
                <p className="mt-0.5 text-xs text-[#5B6B65]">个人健康图本地零落盘</p>
              </div>
            </motion.div>
          </motion.div>

          {/* Right Interactive 3D Parallax Optical Lens Stage */}
          <motion.div
            style={{ y: lensY, rotate: lensRotate }}
            className="lg:col-span-6 relative flex items-center justify-center"
            onMouseMove={handleMouseMove}
            onMouseLeave={resetTilt}
          >
            <div className="relative w-full max-w-[540px] py-6">
              {/* 主光学透镜标本卡 */}
              <motion.div
                animate={{
                  rotateX: tilt.rx,
                  rotateY: tilt.ry,
                }}
                transition={{ type: 'spring', stiffness: 180, damping: 20 }}
                style={{ transformPerspective: 1100 }}
                className="relative overflow-hidden rounded-[28px] bg-[#0F1815] text-white p-6 sm:p-7 shadow-specimen-dark border border-white/10"
              >
                {/* 内部光学扫描网格 + 移动光束 */}
                <div className="pointer-events-none absolute inset-0 bg-lab-grid-dark opacity-70" />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-emerald-400/20 via-emerald-400/5 to-transparent animate-scanBeam border-t border-emerald-400/70" />

                {/* 顶部状态行 */}
                <div className="relative flex items-center justify-between text-[11px] font-mono text-emerald-300/90">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                    OPTICAL LENS · LIVE TRACE
                  </span>
                  <span className="rounded-md bg-white/10 px-2 py-0.5 text-white/80">
                    视角：慢病爷爷 (68岁)
                  </span>
                </div>

                {/* 标本核心内容区 */}
                <div className="relative mt-5 rounded-2xl bg-white/[0.05] border border-white/10 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-mono uppercase tracking-wider text-white/50">
                        SPECIMEN #01 · FOOD-DRUG CROSS CHECK
                      </p>
                      <h3 className="mt-1 text-lg font-semibold text-white">
                        鲜榨红西柚气泡饮 (480mL)
                      </h3>
                    </div>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#D92D20]/20 border border-[#F97066]/40 px-2.5 py-1 text-[11px] font-semibold text-[#FDA29B]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      极危禁服
                    </span>
                  </div>

                  {/* 配料高亮解析条 */}
                  <div className="mt-4 flex flex-wrap gap-2 text-xs">
                    <span className="rounded-lg bg-white/10 px-2.5 py-1 text-white/75">
                      碳酸水
                    </span>
                    <span className="rounded-lg bg-amber-500/20 border border-amber-400/35 px-2.5 py-1 text-amber-200 font-medium">
                      果葡糖浆 · 糖 39.2g
                    </span>
                    <span className="relative rounded-lg bg-[#D92D20]/30 border border-[#F97066]/70 px-2.5 py-1 text-[#FECACA] font-semibold">
                      西柚浓缩汁 ✕ 氨氯地平
                    </span>
                    <span className="rounded-lg bg-amber-500/15 border border-amber-400/25 px-2.5 py-1 text-amber-100">
                      安赛蜜
                    </span>
                  </div>

                  {/* 食药跨界碰撞示意图 */}
                  <div className="mt-4 rounded-xl bg-black/35 border border-[#F97066]/30 p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="rounded-lg bg-[#D92D20]/20 px-2.5 py-1.5 font-medium text-rose-200">
                        🧃 西柚呋喃香豆素
                      </div>
                      <div className="flex-1 flex items-center justify-center">
                        <div className="h-[2px] w-full bg-gradient-to-r from-rose-500 via-amber-300 to-rose-500 relative">
                          <span className="absolute left-1/2 -top-2.5 -translate-x-1/2 rounded bg-[#D92D20] px-1.5 py-0.5 font-mono text-[9px] text-white whitespace-nowrap">
                            CYP3A4 阻断
                          </span>
                        </div>
                      </div>
                      <div className="rounded-lg bg-white/10 px-2.5 py-1.5 font-medium text-white inline-flex items-center gap-1">
                        <Pill className="h-3.5 w-3.5 text-amber-300" />
                        在服·氨氯地平
                      </div>
                    </div>
                    <p className="mt-3 text-[12px] leading-relaxed text-white/75">
                      抑制肠道代谢酶使降压药血药浓度飙升数倍，极易引发突发低血压与跌倒。确定性 MCP 引擎已强锁定红灯！
                    </p>
                  </div>
                </div>

                {/* 底部三栏状态指示 */}
                <div className="relative mt-4 grid grid-cols-3 gap-2 text-[11px] font-mono">
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                    <span className="text-white/45 block">MCP TOOL</span>
                    <span className="text-emerald-300">19ms HIT</span>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                    <span className="text-white/45 block">RAG CITATION</span>
                    <span className="text-amber-300">FDI-001 · 0.99</span>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                    <span className="text-white/45 block">GUARDRAIL</span>
                    <span className="text-rose-300">LOCKED RED</span>
                  </div>
                </div>
              </motion.div>

              {/* Floating Parallax Telemetry Chip 1 (Fast Layer) */}
              <motion.div
                style={{ y: chipFastY }}
                className="hidden sm:flex absolute -top-2 -right-5 items-center gap-2.5 rounded-2xl bg-ivory px-3.5 py-2.5 shadow-specimen border border-black/10"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emeraldLab-50 text-emeraldLab-700">
                  <Cpu className="h-4 w-4" />
                </div>
                <div className="leading-tight">
                  <p className="font-mono text-[11px] font-semibold text-[#0F1916]">
                    /api/mcp · JSON-RPC 2.0
                  </p>
                  <p className="text-[11px] text-[#5B6B65]">确定性碰撞 · 零幻觉</p>
                </div>
              </motion.div>

              {/* Floating Parallax Telemetry Chip 2 (Mid Layer) */}
              <motion.div
                style={{ y: chipSlowY }}
                className="hidden sm:flex absolute -bottom-2 -left-6 items-center gap-2.5 rounded-2xl bg-ivory px-3.5 py-2.5 shadow-specimen border border-black/10"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <Database className="h-4 w-4" />
                </div>
                <div className="leading-tight">
                  <p className="font-mono text-[11px] font-semibold text-[#0F1916]">
                    GB 2760-2024 新国标
                  </p>
                  <p className="text-[11px] text-[#5B6B65]">脱氢乙酸钠禁用精准溯源</p>
                </div>
              </motion.div>

              {/* Floating Parallax Badge 3 */}
              <motion.div
                style={{ y: chipSlowY }}
                className="hidden md:flex absolute -bottom-3 right-6 items-center gap-1.5 rounded-full bg-[#0F1916] px-3.5 py-1.5 text-[11px] font-medium text-emerald-300 shadow-lg border border-emerald-400/25"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>隐私图仅存本地 · 零云端留存</span>
              </motion.div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
