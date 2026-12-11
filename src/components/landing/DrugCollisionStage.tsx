'use client';

import React, { useRef, useState } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';
import {
  AlertOctagon,
  ArrowDownRight,
  FlaskConical,
  Pill,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const COLLISION_SCENES = {
  acetaminophen: {
    id: 'acetaminophen',
    tabLabel: '999感冒灵 × 泰诺（成分叠加）',
    leftTitle: '999 感冒灵颗粒',
    leftCode: '国药准字 Z44021940 · OTC',
    leftIngredients: [
      { name: '对乙酰氨基酚 200mg/袋', danger: true },
      { name: '马来酸氯苯那敏 4mg', danger: true },
      { name: '咖啡因 · 三叉苦 · 野菊花', danger: false },
    ],
    rightTitle: '泰诺 · 酚麻美敏片',
    rightCode: '国药准字 H19990007 · OTC',
    rightIngredients: [
      { name: '对乙酰氨基酚 325mg/片', danger: true },
      { name: '马来酸氯苯那敏 2mg', danger: true },
      { name: '氢溴酸右美沙芬 · 伪麻黄碱', danger: false },
    ],
    sharedTarget: '对乙酰氨基酚（扑热息痛）',
    dangerMetric: '单日叠加 > 2000mg · 急性肝坏死红线',
    mcpOutput: 'FATAL · 严禁同时服用，仅保留单一退热感冒药',
    ragCode: '中国药典 · OTC-001',
  },
  disulfiram: {
    id: 'disulfiram',
    tabLabel: '头孢克肟 × 藿香正气水（双硫仑）',
    leftTitle: '头孢克肟分散片',
    leftCode: '国药准字 H20051289 · Rx',
    leftIngredients: [
      { name: '头孢菌素类活性母核', danger: true },
      { name: '抑制乙醛脱氢酶活性', danger: true },
      { name: '停药 7 日内维持代谢影响', danger: false },
    ],
    rightTitle: '传统藿香正气水',
    rightCode: '国药准字 Z11020373 · OTC',
    rightIngredients: [
      { name: '含乙醇（酒精）40% ~ 50%', danger: true },
      { name: '广藿香油 · 紫苏叶油', danger: false },
      { name: '陈皮 · 厚朴 · 白芷提取物', danger: false },
    ],
    sharedTarget: '头孢菌素 × 乙醇（乙醛蓄积中毒）',
    dangerMetric: '15~30 分钟内突发 · 血压骤降 / 休克风险',
    mcpOutput: 'FATAL · 绝对禁服！请改用“无醇版藿香正气软胶囊”',
    ragCode: '中国药典 · 临床警示-008',
  },
} as const;

export function DrugCollisionStage() {
  const stageRef = useRef<HTMLElement | null>(null);
  const [sceneKey, setSceneKey] = useState<keyof typeof COLLISION_SCENES>('acetaminophen');
  const scene = COLLISION_SCENES[sceneKey];

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start end', 'end start'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 22,
  });

  // 左右药盒随滚动向中央碰撞区汇聚！
  const leftX = useTransform(smoothProgress, [0.1, 0.48], [-90, 0]);
  const leftRotate = useTransform(smoothProgress, [0.1, 0.48], [-5, 0]);
  const rightX = useTransform(smoothProgress, [0.1, 0.48], [90, 0]);
  const rightRotate = useTransform(smoothProgress, [0.1, 0.48], [5, 0]);
  const coreScale = useTransform(smoothProgress, [0.22, 0.5], [0.88, 1.03]);
  const coreOpacity = useTransform(smoothProgress, [0.18, 0.45], [0.4, 1]);

  return (
    <section
      id="collision"
      ref={stageRef}
      className="relative overflow-hidden bg-obsidian text-white py-24 sm:py-32 border-b border-white/10"
    >
      <div className="pointer-events-none absolute inset-0 bg-lab-grid-dark opacity-75" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[520px] w-[520px] rounded-full bg-rose-600/15 blur-[140px]" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        {/* Header + Scene Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
          <div className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-rose-400 font-semibold">
              CHAPTER 02 · MOLECULAR COLLISION THEATRE
            </p>
            <h2 className="mt-3 text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-tight">
              两盒常见居家药，
              <span className="text-rose-400">隐藏成分一旦相遇</span>
              就是致命盲区。
            </h2>
            <p className="mt-3 text-sm sm:text-base text-white/65 leading-relaxed">
              滚动页面让两盒药进入扫雷碰撞区：确定性 MCP 引擎自动拆解中西复方有效成分，
              并将“新买药品”与本地 IndexedDB「家庭小药箱」存量药品实时交叉碰撞。
            </p>
          </div>

          <div className="inline-flex flex-wrap gap-2 rounded-2xl bg-white/[0.05] p-1.5 border border-white/10 self-start">
            {(Object.keys(COLLISION_SCENES) as Array<keyof typeof COLLISION_SCENES>).map(
              (key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSceneKey(key)}
                  className={cn(
                    'rounded-xl px-3.5 py-2 text-xs font-medium transition-all',
                    sceneKey === key
                      ? 'bg-rose-600 text-white shadow-lg shadow-rose-900/40'
                      : 'text-white/65 hover:text-white hover:bg-white/[0.06]'
                  )}
                >
                  {COLLISION_SCENES[key].tabLabel}
                </button>
              )
            )}
          </div>
        </div>

        {/* Horizontal Parallax Convergence Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left Medicine Specimen */}
          <motion.div
            style={{ x: leftX, rotate: leftRotate }}
            className="lg:col-span-4 rounded-[26px] bg-white/[0.05] border border-white/15 p-6 backdrop-blur-md shadow-specimen-dark"
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-emerald-300/80 mb-3">
              <span className="inline-flex items-center gap-1.5">
                <Pill className="h-3.5 w-3.5" />
                BOX A · SPECIMEN
              </span>
              <span className="text-white/45">已拆解</span>
            </div>
            <h3 className="text-xl font-bold text-white">{scene.leftTitle}</h3>
            <p className="mt-1 font-mono text-[11px] text-white/45">{scene.leftCode}</p>

            <div className="mt-5 space-y-2.5">
              {scene.leftIngredients.map((item) => (
                <div
                  key={item.name}
                  className={cn(
                    'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs border',
                    item.danger
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-100 font-semibold'
                      : 'bg-white/[0.04] border-white/10 text-white/70'
                  )}
                >
                  <span>{item.name}</span>
                  {item.danger && (
                    <span className="font-mono text-[10px] uppercase text-rose-300">
                      MATCH
                    </span>
                  )}
                </div>
              ))}
            </div>
          </motion.div>

          {/* Center Collision Core */}
          <motion.div
            style={{ scale: coreScale, opacity: coreOpacity }}
            className="lg:col-span-4 relative"
          >
            <div className="relative rounded-[28px] bg-gradient-to-b from-[#2A1014] via-[#1C0B0E] to-[#13090B] border-2 border-rose-500/60 p-6 text-center shadow-[0_0_60px_rgba(217,45,32,0.28)]">
              {/* Pulsing Beacon */}
              <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-600/25 border border-rose-400/60 text-rose-300">
                <span className="absolute inset-0 rounded-2xl border border-rose-400 animate-pulseRing" />
                <AlertOctagon className="h-8 w-8 text-rose-400" />
              </div>

              <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 font-mono text-[11px] font-bold tracking-wider text-white">
                <Zap className="h-3.5 w-3.5" />
                MCP DETERMINISTIC INTERCEPT
              </div>

              <h4 className="mt-3 text-lg font-bold text-white">
                {scene.sharedTarget}
              </h4>

              <p className="mt-2 font-mono text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
                {scene.dangerMetric}
              </p>

              {/* Animated SVG Energy Arc */}
              <svg
                viewBox="0 0 260 36"
                className="w-full h-9 my-3 overflow-visible"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="collisionArc" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#F97066" />
                    <stop offset="50%" stopColor="#FBBF24" />
                    <stop offset="100%" stopColor="#F97066" />
                  </linearGradient>
                </defs>
                <motion.path
                  d="M 10 18 Q 130 -6 250 18"
                  fill="none"
                  stroke="url(#collisionArc)"
                  strokeWidth="2.5"
                  strokeDasharray="6 6"
                  initial={{ strokeDashoffset: 48 }}
                  animate={{ strokeDashoffset: 0 }}
                  transition={{ repeat: Infinity, duration: 1.4, ease: 'linear' }}
                />
                <circle cx="10" cy="18" r="4.5" fill="#F97066" />
                <circle cx="130" cy="6" r="5" fill="#FBBF24" />
                <circle cx="250" cy="18" r="4.5" fill="#F97066" />
              </svg>

              <p className="text-xs leading-relaxed text-rose-100/90">
                {scene.mcpOutput}
              </p>

              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-white/55">
                <span className="inline-flex items-center gap-1">
                  <FlaskConical className="h-3.5 w-3.5 text-emerald-400" />
                  check_drug_interaction
                </span>
                <span className="text-amber-300">{scene.ragCode}</span>
              </div>
            </div>
          </motion.div>

          {/* Right Medicine Specimen */}
          <motion.div
            style={{ x: rightX, rotate: rightRotate }}
            className="lg:col-span-4 rounded-[26px] bg-white/[0.05] border border-white/15 p-6 backdrop-blur-md shadow-specimen-dark"
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-amber-300/80 mb-3">
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5" />
                BOX B / 小药箱存量药
              </span>
              <span className="text-white/45">交叉比对</span>
            </div>
            <h3 className="text-xl font-bold text-white">{scene.rightTitle}</h3>
            <p className="mt-1 font-mono text-[11px] text-white/45">{scene.rightCode}</p>

            <div className="mt-5 space-y-2.5">
              {scene.rightIngredients.map((item) => (
                <div
                  key={item.name}
                  className={cn(
                    'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs border',
                    item.danger
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-100 font-semibold'
                      : 'bg-white/[0.04] border-white/10 text-white/70'
                  )}
                >
                  <span>{item.name}</span>
                  {item.danger && (
                    <span className="font-mono text-[10px] uppercase text-rose-300">
                      MATCH
                    </span>
                  )}
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* Bottom CTA */}
        <div className="mt-12 flex justify-center">
          <a
            href="#workbench"
            className="inline-flex items-center gap-2 rounded-2xl bg-white/10 border border-white/15 px-5 py-3 text-sm font-medium text-white hover:bg-white/15 transition-all"
          >
            <span>在交互工作台亲自测试「999 感冒灵 + 泰诺」或输入任意药名</span>
            <ArrowDownRight className="h-4 w-4 text-emerald-400" />
          </a>
        </div>
      </div>
    </section>
  );
}
