'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertOctagon,
  ArrowRight,
  Pill,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const COLLISION_SCENES = {
  acetaminophen: {
    id: 'acetaminophen',
    sampleId: 'sample-cold-meds',
    tabLabel: '999感冒灵 × 泰诺',
    leftTitle: '999 感冒灵颗粒',
    leftCode: '复方感冒药 · OTC',
    leftIngredients: [
      { name: '对乙酰氨基酚 200mg/袋', danger: true },
      { name: '马来酸氯苯那敏 4mg', danger: true },
      { name: '咖啡因 · 三叉苦 · 野菊花', danger: false },
    ],
    rightTitle: '泰诺 · 酚麻美敏片',
    rightCode: '复方感冒药 · OTC',
    rightIngredients: [
      { name: '对乙酰氨基酚 325mg/片', danger: true },
      { name: '马来酸氯苯那敏 2mg', danger: true },
      { name: '右美沙芬 · 伪麻黄碱', danger: false },
    ],
    sharedTarget: '对乙酰氨基酚重复叠加',
    dangerMetric: '单日过量易引发急性肝损伤',
    advice: '严禁同时服用两种含相同退热成分的复方感冒药，请仅保留其一。',
    refLabel: '参考依据：中国药典',
  },
  disulfiram: {
    id: 'disulfiram',
    sampleId: 'sample-cefixime-huoxiang',
    tabLabel: '头孢克肟 × 藿香正气水',
    leftTitle: '头孢克肟分散片',
    leftCode: '头孢类抗生素 · 处方药',
    leftIngredients: [
      { name: '头孢菌素类活性成分', danger: true },
      { name: '抑制体内乙醛代谢酶', danger: true },
      { name: '停药 7 日内仍需注意', danger: false },
    ],
    rightTitle: '传统藿香正气水',
    rightCode: '含醇中成药 · OTC',
    rightIngredients: [
      { name: '含乙醇（酒精）40% ~ 50%', danger: true },
      { name: '广藿香油 · 紫苏叶油', danger: false },
      { name: '陈皮 · 厚朴 · 白芷提取物', danger: false },
    ],
    sharedTarget: '头孢菌素 × 酒精（双硫仑反应）',
    dangerMetric: '短时间内可能引发血压骤降或休克',
    advice: '绝对禁服！服药期间如需解暑，请改用不含酒精的藿香正气软胶囊。',
    refLabel: '参考依据：临床用药警示',
  },
} as const;

export function DrugCollisionStage() {
  const [sceneKey, setSceneKey] =
    useState<keyof typeof COLLISION_SCENES>('acetaminophen');
  const scene = COLLISION_SCENES[sceneKey];

  return (
    <section
      id="collision"
      className="relative overflow-x-clip bg-obsidian text-white py-16 sm:py-24 border-b border-white/10"
    >
      <div className="pointer-events-none absolute inset-0 bg-lab-grid-dark opacity-70" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[440px] w-[440px] rounded-full bg-rose-600/15 blur-[130px]" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 space-y-10">
        {/* 标题与切换 */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-xl space-y-3">
            <p className="text-xs font-semibold tracking-wider text-rose-400">
              多药同服检测
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
              两盒常见居家药，
              <span className="text-rose-400">隐藏成分叠加</span>
              可能带来严重风险。
            </h2>
            <p className="text-sm sm:text-base text-white/65 leading-relaxed">
              自动拆解中西复方药品的有效成分，并与家庭常备药箱中的在服药品交叉比对，提前发现重复用药与禁忌搭配。
            </p>
          </div>

          <div className="inline-flex flex-wrap sm:flex-nowrap shrink-0 gap-1.5 rounded-2xl bg-white/[0.06] p-1.5 border border-white/10 self-start">
            {(Object.keys(COLLISION_SCENES) as Array<keyof typeof COLLISION_SCENES>).map(
              (key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSceneKey(key)}
                  className={cn(
                    'rounded-xl px-3.5 py-2 text-xs font-medium transition-all whitespace-nowrap',
                    sceneKey === key
                      ? 'bg-rose-600 text-white shadow-lg shadow-rose-900/40'
                      : 'text-white/70 hover:text-white hover:bg-white/[0.06]'
                  )}
                >
                  {COLLISION_SCENES[key].tabLabel}
                </button>
              )
            )}
          </div>
        </div>

        {/* 三栏碰撞对照舞台 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* 药品一 */}
          <motion.div
            key={`${scene.id}-left`}
            initial={{ opacity: 0.85, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 'some' }}
            transition={{ duration: 0.25 }}
            className="lg:col-span-4 min-w-0 rounded-[24px] bg-white/[0.05] border border-white/15 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-emerald-300/90 mb-3">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Pill className="h-3.5 w-3.5 shrink-0" />
                  药品一
                </span>
                <span className="text-white/50">{scene.leftCode}</span>
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-white break-words">
                {scene.leftTitle}
              </h3>

              <div className="mt-4 space-y-2">
                {scene.leftIngredients.map((item) => (
                  <div
                    key={item.name}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs border',
                      item.danger
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-100 font-semibold'
                        : 'bg-white/[0.04] border-white/10 text-white/70'
                    )}
                  >
                    <span className="break-words">{item.name}</span>
                    {item.danger && (
                      <span className="shrink-0 text-[10px] text-rose-300 font-medium">
                        冲突项
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>

          {/* 中央冲突核心 */}
          <motion.div
            key={`${scene.id}-center`}
            initial={{ opacity: 0.85, scale: 0.98 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: 'some' }}
            transition={{ duration: 0.25 }}
            className="lg:col-span-4 min-w-0 rounded-[26px] bg-gradient-to-b from-[#2A1014] via-[#1C0B0E] to-[#13090B] border-2 border-rose-500/60 p-5 sm:p-6 text-center shadow-[0_0_50px_rgba(217,45,32,0.22)] flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-600/25 border border-rose-400/60 text-rose-300">
                <span className="absolute inset-0 rounded-2xl border border-rose-400 animate-pulseRing" />
                <AlertOctagon className="h-7 w-7 text-rose-400" />
              </div>

              <div className="inline-flex items-center rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white">
                高危用药冲突
              </div>

              <h4 className="text-base sm:text-lg font-bold text-white break-words">
                {scene.sharedTarget}
              </h4>

              <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
                {scene.dangerMetric}
              </p>

              <p className="text-xs leading-relaxed text-rose-100/90 pt-1">
                {scene.advice}
              </p>
            </div>

            <div className="mt-5 pt-3 border-t border-white/10 text-[11px] text-white/55">
              {scene.refLabel}
            </div>
          </motion.div>

          {/* 药品二 */}
          <motion.div
            key={`${scene.id}-right`}
            initial={{ opacity: 0.85, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 'some' }}
            transition={{ duration: 0.25 }}
            className="lg:col-span-4 min-w-0 rounded-[24px] bg-white/[0.05] border border-white/15 p-5 sm:p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-amber-300/90 mb-3">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  药品二 / 药箱在服
                </span>
                <span className="text-white/50">{scene.rightCode}</span>
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-white break-words">
                {scene.rightTitle}
              </h3>

              <div className="mt-4 space-y-2">
                {scene.rightIngredients.map((item) => (
                  <div
                    key={item.name}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs border',
                      item.danger
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-100 font-semibold'
                        : 'bg-white/[0.04] border-white/10 text-white/70'
                    )}
                  >
                    <span className="break-words">{item.name}</span>
                    {item.danger && (
                      <span className="shrink-0 text-[10px] text-rose-300 font-medium">
                        冲突项
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>

        {/* 底部跳转 */}
        <div className="flex justify-center pt-2">
          <Link
            href={`/workbench?sample=${scene.sampleId}`}
            className="inline-flex items-center gap-2 rounded-2xl bg-white/10 border border-white/15 px-5 py-3 text-sm font-medium text-white hover:bg-white/15 transition-colors"
          >
            <span>去工作台检测家中常用药</span>
            <ArrowRight className="h-4 w-4 text-emerald-400 shrink-0" />
          </Link>
        </div>
      </div>
    </section>
  );
}
