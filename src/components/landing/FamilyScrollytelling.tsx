'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Pill,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface FamilyScenario {
  id: string;
  sampleId: string;
  profileEmoji: string;
  profileName: string;
  profileMeta: string;
  itemName: string;
  verdictBadge: string;
  verdictTone: 'caution' | 'danger';
  headline: string;
  narrative: string;
  metrics: Array<{ label: string; value: string; percent: number; hot?: boolean }>;
  highlightedTags: Array<{ label: string; tone: 'neutral' | 'warn' | 'danger' }>;
  foodDrugLink?: { left: string; bridge: string; right: string };
}

const SCENARIOS: FamilyScenario[] = [
  {
    id: 'self',
    sampleId: 'sample-grapefruit-soda',
    profileEmoji: '🏃',
    profileName: '控糖减脂的我（22岁）',
    profileMeta: '无在服药 · 每日控糖红线 25g',
    itemName: '鲜榨红西柚气泡饮 (480mL)',
    verdictBadge: '建议减量 · 糖分偏高',
    verdictTone: 'caution',
    headline: '对年轻人，这瓶西柚气泡饮主要是糖分超标',
    narrative:
      '识别出配料中的果葡糖浆与甜味剂，一瓶游离糖含量达 39.2g，已达到每日控糖建议上限的 157%。无药物冲突，建议少喝或选择无糖气泡水。',
    metrics: [
      { label: '游离糖占比', value: '39.2g / 25g', percent: 100, hot: true },
      { label: '钠含量占比', value: '96mg / 2000mg', percent: 8 },
    ],
    highlightedTags: [
      { label: '碳酸水', tone: 'neutral' },
      { label: '果葡糖浆（高糖）', tone: 'warn' },
      { label: '西柚浓缩汁', tone: 'neutral' },
      { label: '乙酰磺胺酸钾', tone: 'warn' },
    ],
  },
  {
    id: 'grandpa',
    sampleId: 'sample-grapefruit-soda',
    profileEmoji: '👴',
    profileName: '慢病爷爷（68岁）',
    profileMeta: '高血压 + 糖尿病 · 在服氨氯地平等 3 种药',
    itemName: '同一瓶 · 鲜榨红西柚气泡饮 (480mL)',
    verdictBadge: '严禁饮用 · 食药冲突',
    verdictTone: 'danger',
    headline: '切换为慢病爷爷，同一瓶饮料立刻亮起红灯',
    narrative:
      '系统自动关联爷爷常备药箱中的降压药「氨氯地平」：西柚中的呋喃香豆素会抑制药物正常代谢，导致降压药浓度异常升高，极易引发突发低血压，必须严格避开。',
    metrics: [
      { label: '游离糖占比', value: '39.2g / 12g (327%)', percent: 100, hot: true },
      { label: '在服药冲突', value: '西柚 × 氨氯地平', percent: 100, hot: true },
    ],
    highlightedTags: [
      { label: '西柚浓缩汁 ✕ 氨氯地平', tone: 'danger' },
      { label: '果葡糖浆（严重超标）', tone: 'danger' },
      { label: '苯甲酸钠', tone: 'warn' },
    ],
    foodDrugLink: {
      left: '西柚浓缩汁',
      bridge: '阻碍药物代谢',
      right: '在服·氨氯地平',
    },
  },
  {
    id: 'baby',
    sampleId: 'sample-yolk-pie',
    profileEmoji: '👶',
    profileName: '花生过敏宝宝（5岁）',
    profileMeta: '花生强致敏原 · 儿童饮食限制',
    itemName: '法式夹心蛋黄派（旧标）',
    verdictBadge: '禁止食用 · 过敏 + 新国标禁用',
    verdictTone: 'danger',
    headline: '面向过敏宝宝，同步拦截过敏原与禁添防腐剂',
    narrative:
      '面对小朋友常吃的夹心蛋黄派，同时发现两项关键风险：配料中含新国标（GB 2760-2024）已禁止在糕点中使用的脱氢乙酸钠，且产线存在花生蛋白致敏风险。',
    metrics: [
      { label: '过敏原检查', value: '含花生蛋白（高危）', percent: 100, hot: true },
      { label: '新国标限制', value: '脱氢乙酸钠（禁用）', percent: 100, hot: true },
    ],
    highlightedTags: [
      { label: '脱氢乙酸钠 · 新国标禁用', tone: 'danger' },
      { label: '花生蛋白 · 致命过敏', tone: 'danger' },
      { label: '食用酒精', tone: 'danger' },
      { label: '柠檬黄', tone: 'warn' },
    ],
  },
];

export function FamilyScrollytelling() {
  const [activeIndex, setActiveIndex] = useState(1);
  const current = SCENARIOS[activeIndex];
  const isDanger = current.verdictTone === 'danger';

  return (
    <section
      id="scenarios"
      className="relative py-16 sm:py-24 bg-ivory border-y border-black/[0.07]"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-10">
        {/* 标题区 */}
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold tracking-wider text-emeraldLab-700">
            多成员健康视角
          </p>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#0F1916] leading-tight">
            同一份食品，换一位家人，
            <br className="hidden sm:inline" />
            安全结论截然不同。
          </h2>
          <p className="text-sm sm:text-base text-[#4D5D57] leading-relaxed">
            选择不同家庭成员，直观查看各自需要重点关注的营养红线、过敏原与在服药物冲突。
          </p>
        </div>

        {/* 响应式双栏交互展示 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* 左侧：成员切换列表 */}
          <div className="lg:col-span-5 space-y-3 min-w-0">
            {SCENARIOS.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={cn(
                    'w-full text-left rounded-2xl p-4 sm:p-5 border transition-all',
                    selected
                      ? 'bg-[#0F1916] text-white border-[#0F1916] shadow-specimen'
                      : 'bg-alabaster/80 text-[#0F1916] border-black/[0.08] hover:bg-white hover:border-black/20'
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl border',
                        selected
                          ? 'bg-white/10 border-white/15'
                          : 'bg-white border-black/[0.08]'
                      )}
                    >
                      {item.profileEmoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-sm sm:text-base">
                          {item.profileName}
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-0.5 text-[11px] font-medium shrink-0',
                            item.verdictTone === 'danger'
                              ? selected
                                ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                              : selected
                              ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          )}
                        >
                          {item.verdictTone === 'danger' ? '高危禁止' : '注意适量'}
                        </span>
                      </div>
                      <p
                        className={cn(
                          'mt-1 text-xs leading-relaxed',
                          selected ? 'text-white/70' : 'text-[#5B6B65]'
                        )}
                      >
                        {item.profileMeta}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 右侧：实时结果预览卡 */}
          <div className="lg:col-span-7 min-w-0">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className={cn(
                  'rounded-[28px] p-5 sm:p-7 border transition-colors shadow-specimen space-y-5',
                  isDanger
                    ? 'bg-gradient-to-br from-[#FFF6F5] via-white to-[#FEECEB]/70 border-rose-200'
                    : 'bg-gradient-to-br from-[#FFFBF2] via-white to-[#FEF6E4]/70 border-amber-200'
                )}
              >
                {/* 头部 */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-[#5B6B65]">{current.itemName}</p>
                    <h3 className="mt-1 text-lg sm:text-2xl font-bold text-[#0F1916] leading-snug">
                      {current.headline}
                    </h3>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold',
                      isDanger
                        ? 'bg-[#D92D20] text-white'
                        : 'bg-[#FEF6E4] text-[#9A5B00] border border-[#FDE1A8]'
                    )}
                  >
                    {isDanger ? (
                      <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {current.verdictBadge}
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-[#3B4A45]">
                  {current.narrative}
                </p>

                {/* 配料亮点 */}
                <div className="flex flex-wrap gap-2">
                  {current.highlightedTags.map((tag) => (
                    <span
                      key={tag.label}
                      className={cn(
                        'rounded-lg px-2.5 py-1 text-xs font-medium border',
                        tag.tone === 'danger'
                          ? 'bg-[#FEECEB] border-[#FECDCA] text-[#B42318]'
                          : tag.tone === 'warn'
                          ? 'bg-[#FEF6E4] border-[#FDE1A8] text-[#9A5B00]'
                          : 'bg-white border-black/10 text-[#465650]'
                      )}
                    >
                      {tag.label}
                    </span>
                  ))}
                </div>

                {/* 食药冲突桥接 */}
                {current.foodDrugLink && (
                  <div className="rounded-2xl bg-[#161E1B] text-white p-4 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-rose-300">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>检测到食品与在服药物存在冲突</span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <span className="rounded-xl bg-rose-500/20 border border-rose-400/40 px-3 py-2 text-rose-100 font-medium text-center">
                        {current.foodDrugLink.left}
                      </span>
                      <span className="text-center text-[11px] text-amber-300 font-medium">
                        {current.foodDrugLink.bridge}
                      </span>
                      <span className="rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-white font-medium inline-flex items-center justify-center gap-1.5">
                        <Pill className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                        {current.foodDrugLink.right}
                      </span>
                    </div>
                  </div>
                )}

                {/* 指标条 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {current.metrics.map((m) => (
                    <div
                      key={m.label}
                      className="rounded-2xl bg-white/90 border border-black/[0.07] p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#52625C]">{m.label}</span>
                        <span
                          className={cn(
                            'font-semibold',
                            m.hot ? 'text-[#C8231B]' : 'text-emeraldLab-700'
                          )}
                        >
                          {m.value}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-black/[0.07] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(100, m.percent)}%` }}
                          transition={{ duration: 0.45, ease: 'easeOut' }}
                          className={cn(
                            'h-full rounded-full',
                            m.hot
                              ? 'bg-gradient-to-r from-amber-500 to-[#D92D20]'
                              : 'bg-emeraldLab-500'
                          )}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* 跳转工作台 */}
                <div className="pt-2 flex justify-end">
                  <Link
                    href={`/workbench?sample=${current.sampleId}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-emeraldLab-700 hover:text-emeraldLab-900 transition-colors"
                  >
                    <span>在工作台亲自切换体验</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
