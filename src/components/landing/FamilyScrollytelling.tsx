'use client';

import React, { useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
} from 'framer-motion';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  Pill,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface StoryAct {
  id: string;
  indexLabel: string;
  profileEmoji: string;
  profileName: string;
  profileMeta: string;
  itemName: string;
  verdictBadge: string;
  verdictTone: 'caution' | 'fatal-dark' | 'fatal-light';
  headline: string;
  narrative: string;
  keyFinding: string;
  ragCitation: string;
  mcpCall: string;
  metrics: Array<{ label: string; value: string; percent: number; hot?: boolean }>;
  highlightedTags: Array<{ label: string; tone: 'neutral' | 'warn' | 'danger' }>;
  foodDrugLink?: { left: string; bridge: string; right: string };
}

const STORY_ACTS: StoryAct[] = [
  {
    id: 'act-self',
    indexLabel: 'ACT 01 / 03',
    profileEmoji: '🏃',
    profileName: '控糖减脂的我（22岁）',
    profileMeta: '无在服药 · 每日游离糖红线 25g',
    itemName: '鲜榨红西柚气泡饮 (480mL)',
    verdictBadge: '谨慎适量 · 控糖警报',
    verdictTone: 'caution',
    headline: '同一瓶网红西柚气泡饮，对年轻人只是“糖分偏高”',
    narrative:
      '系统自动识别配料表中的「果葡糖浆」与「乙酰磺胺酸钾」，结合你的减脂目标调用 calc_nutrition_nrv 精确核算：一瓶游离糖达 39.2g（占全天红线 157%），系统给出温和的黄灯提醒与减半饮用建议。',
    keyFinding: '未发现药物禁忌，核心风险来自液态果葡糖浆导致的热量与升糖负担。',
    ragCitation: 'WS/T 578 · 膳食指南 (RRF 0.94)',
    mcpCall: 'calc_nutrition_nrv → 11ms',
    metrics: [
      { label: '游离糖占比', value: '39.2g / 25g', percent: 100, hot: true },
      { label: '钠含量占比', value: '96mg / 2000mg', percent: 8 },
      { label: '食药冲突风险', value: '无在服药', percent: 0 },
    ],
    highlightedTags: [
      { label: '碳酸水', tone: 'neutral' },
      { label: '果葡糖浆 (高糖)', tone: 'warn' },
      { label: '西柚浓缩汁 (安全)', tone: 'neutral' },
      { label: '乙酰磺胺酸钾', tone: 'warn' },
    ],
  },
  {
    id: 'act-grandpa',
    indexLabel: 'ACT 02 / 03',
    profileEmoji: '👴',
    profileName: '慢病爷爷（68岁 · 在服氨氯地平）',
    profileMeta: '高血压 + 2型糖尿病 · 小药箱 3 种在服药',
    itemName: '同一瓶 · 鲜榨红西柚气泡饮 (480mL)',
    verdictBadge: '极危禁服 · 食药跨界红灯',
    verdictTone: 'fatal-dark',
    headline: '一键切换「慢病爷爷」视角：同一瓶饮料瞬间拉响致命红灯！',
    narrative:
      '无需重新拍照！Agent 敏锐发现爷爷本地 IndexedDB 小药箱中正在服用「氨氯地平降压药」，自主追加调用 check_food_drug_interaction —— 西柚中的呋喃香豆素会阻断 CYP3A4 代谢酶，导致降压药血药浓度暴增数倍，随时诱发低血压休克！',
    keyFinding: '确定性规则层硬性锁定红灯警告，直接覆盖模型文本，彻底杜绝医疗安全幻觉。',
    ragCitation: '临床食药交互 · FDI-001 (RRF 0.99)',
    mcpCall: 'check_food_drug_interaction → 19ms',
    metrics: [
      { label: '游离糖红线', value: '39.2g / 12g (327%)', percent: 100, hot: true },
      { label: 'CYP3A4 冲突等级', value: 'FATAL 极危', percent: 100, hot: true },
      { label: '小药箱联动核验', value: '3 种在服药已扫雷', percent: 100 },
    ],
    highlightedTags: [
      { label: '西柚浓缩汁 ✕ 氨氯地平', tone: 'danger' },
      { label: '果葡糖浆 (327% 超标)', tone: 'danger' },
      { label: '苯甲酸钠', tone: 'warn' },
    ],
    foodDrugLink: {
      left: '西柚浓缩汁 (呋喃香豆素)',
      bridge: '抑制 CYP3A4 酶',
      right: '在服·氨氯地平降压药',
    },
  },
  {
    id: 'act-baby',
    indexLabel: 'ACT 03 / 03',
    profileEmoji: '👶',
    profileName: '花生过敏宝宝（5岁）',
    profileMeta: '花生强致敏原 · 严查 GB 2760-2024 新国标',
    itemName: '法式夹心蛋黄派（旧标烘焙）',
    verdictBadge: '致命过敏 + 新国标禁用',
    verdictTone: 'fatal-light',
    headline: '切换「过敏宝宝」：同时拦截隐形花生痕量与 2025 新国标禁添物',
    narrative:
      '面对小朋友最爱的夹心蛋黄派，混合 RAG 引擎精准命中两大红线：① 2025 年 2 月实施的《GB 2760-2024》已全面禁止在面包糕点中使用「脱氢乙酸钠」；② 标签角落的“产线含花生痕量”触发致命过敏原硬拦截！',
    keyFinding: '点击配料墙任意角标即可弹窗核对 GB 2760-2024 国标原文与 RRF 命中分值。',
    ragCitation: 'GB 2760-2024 · A.1 + GB 7718 (RRF 0.99)',
    mcpCall: 'query_gb2760_additive → 24ms',
    metrics: [
      { label: '过敏原命中', value: '花生蛋白 (致命)', percent: 100, hot: true },
      { label: '新国标禁添项', value: '脱氢乙酸钠 (禁用)', percent: 100, hot: true },
      { label: '儿童糖分占比', value: '28.5g / 15g (190%)', percent: 100, hot: true },
    ],
    highlightedTags: [
      { label: '脱氢乙酸钠 · 2024新标禁用', tone: 'danger' },
      { label: '花生蛋白痕量 · 致命过敏', tone: 'danger' },
      { label: '食用酒精', tone: 'danger' },
      { label: '柠檬黄', tone: 'warn' },
    ],
  },
];

export function FamilyScrollytelling() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end end'],
  });

  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    if (latest < 0.34) {
      if (activeIndex !== 0) setActiveIndex(0);
    } else if (latest < 0.68) {
      if (activeIndex !== 1) setActiveIndex(1);
    } else {
      if (activeIndex !== 2) setActiveIndex(2);
    }
  });

  const currentAct = STORY_ACTS[activeIndex];
  const isDarkStage = currentAct.verdictTone === 'fatal-dark';

  return (
    <section
      id="scrollytelling"
      ref={containerRef}
      className={cn(
        'relative transition-colors duration-700 ease-out border-y',
        isDarkStage
          ? 'bg-obsidian text-white border-white/10'
          : currentAct.verdictTone === 'fatal-light'
          ? 'bg-[#FBF6F4] text-[#0F1916] border-rose-200/70'
          : 'bg-alabaster text-[#0F1916] border-black/[0.06]'
      )}
    >
      {/* 顶部过渡背景纹理 */}
      <div
        className={cn(
          'pointer-events-none absolute inset-0 transition-opacity duration-700',
          isDarkStage ? 'bg-lab-grid-dark opacity-70' : 'bg-paper-grain opacity-60'
        )}
      />

      {/* 桌面端 300vh 固定视口滚动叙事容器 */}
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 py-20 lg:py-0">
        {/* 章节序言 */}
        <div className="lg:pt-24 pb-10 lg:pb-12 max-w-2xl">
          <p
            className={cn(
              'font-mono text-xs uppercase tracking-[0.2em] font-semibold transition-colors duration-500',
              isDarkStage ? 'text-rose-400' : 'text-emeraldLab-700'
            )}
          >
            CHAPTER 01 · SCROLL-DRIVEN DIGITAL TWIN
          </p>
          <h2 className="mt-3 text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-tight">
            同一份食药，切换家庭视角，
            <br />
            看见截然不同的安全世界。
          </h2>
          <p
            className={cn(
              'mt-3 text-sm sm:text-base leading-relaxed transition-colors duration-500',
              isDarkStage ? 'text-white/70' : 'text-[#52625C]'
            )}
          >
            向下缓慢滚动页面，观察光学透镜如何在三位家庭成员之间实时重算风险、触发食药跨界硬拦截。
          </p>
        </div>

        {/* 主体两栏：左 Sticky 光学舞台 + 右 滚动叙事幕 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* LEFT: Sticky Optical Stage */}
          <div className="lg:col-span-6 lg:sticky lg:top-24 lg:pb-24">
            {/* 快捷幕次切换指示条 */}
            <div className="mb-4 flex items-center gap-2">
              {STORY_ACTS.map((act, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={cn(
                      'flex-1 flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs transition-all border',
                      selected
                        ? isDarkStage
                          ? 'bg-rose-500/20 border-rose-400/50 text-white shadow-sm'
                          : 'bg-[#0F1916] border-[#0F1916] text-white shadow-sm'
                        : isDarkStage
                        ? 'bg-white/[0.04] border-white/10 text-white/60 hover:bg-white/[0.08]'
                        : 'bg-white/80 border-black/10 text-[#4A5954] hover:bg-white'
                    )}
                  >
                    <span className="text-base leading-none">{act.profileEmoji}</span>
                    <span className="truncate font-medium">
                      {act.profileName.split('（')[0]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 核心变换监测仪 */}
            <div
              className={cn(
                'relative overflow-hidden rounded-[28px] p-6 sm:p-7 transition-all duration-500 border',
                isDarkStage
                  ? 'bg-[#121D19]/95 border-rose-500/40 shadow-specimen-dark'
                  : currentAct.verdictTone === 'fatal-light'
                  ? 'bg-white border-rose-300 shadow-specimen'
                  : 'bg-ivory border-black/10 shadow-specimen'
              )}
            >
              {/* 动态扫描光带 */}
              <div
                className={cn(
                  'pointer-events-none absolute inset-x-0 top-0 h-16 animate-scanBeam border-t',
                  isDarkStage
                    ? 'from-rose-500/25 via-rose-500/5 to-transparent bg-gradient-to-b border-rose-400/80'
                    : 'from-emeraldLab-500/15 via-emeraldLab-500/5 to-transparent bg-gradient-to-b border-emeraldLab-500/60'
                )}
              />

              <AnimatePresence mode="wait">
                <motion.div
                  key={currentAct.id}
                  initial={{ opacity: 0, y: 16, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -14, scale: 0.985 }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                  className="relative space-y-5"
                >
                  {/* 角色头部 + 裁决勋章 */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          'flex h-12 w-12 items-center justify-center rounded-2xl text-2xl border',
                          isDarkStage
                            ? 'bg-white/10 border-white/15'
                            : 'bg-alabaster border-black/10'
                        )}
                      >
                        {currentAct.profileEmoji}
                      </div>
                      <div>
                        <p className="font-semibold text-base">
                          {currentAct.profileName}
                        </p>
                        <p
                          className={cn(
                            'text-xs',
                            isDarkStage ? 'text-white/60' : 'text-[#5B6B65]'
                          )}
                        >
                          {currentAct.profileMeta}
                        </p>
                      </div>
                    </div>

                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border',
                        currentAct.verdictTone === 'caution'
                          ? 'bg-[#FEF6E4] text-[#9A5B00] border-[#FDE1A8]'
                          : isDarkStage
                          ? 'bg-[#D92D20] text-white border-rose-400 shadow-lg shadow-rose-600/30'
                          : 'bg-[#FEECEB] text-[#B42318] border-[#FECDCA]'
                      )}
                    >
                      {currentAct.verdictTone === 'caution' ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : (
                        <AlertOctagon className="h-3.5 w-3.5" />
                      )}
                      {currentAct.verdictBadge}
                    </span>
                  </div>

                  {/* 样本名 + 配料高亮 */}
                  <div
                    className={cn(
                      'rounded-2xl p-4 border',
                      isDarkStage
                        ? 'bg-black/30 border-white/10'
                        : 'bg-alabaster/80 border-black/[0.06]'
                    )}
                  >
                    <p
                      className={cn(
                        'font-mono text-[11px] uppercase tracking-wider',
                        isDarkStage ? 'text-white/45' : 'text-[#667771]'
                      )}
                    >
                      SCANNED ITEM · {currentAct.indexLabel}
                    </p>
                    <p className="mt-1 font-semibold text-sm sm:text-base">
                      {currentAct.itemName}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {currentAct.highlightedTags.map((tag) => (
                        <span
                          key={tag.label}
                          className={cn(
                            'rounded-lg px-2.5 py-1 text-xs font-medium border',
                            tag.tone === 'danger'
                              ? isDarkStage
                                ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                                : 'bg-[#FEECEB] border-[#FECDCA] text-[#B42318]'
                              : tag.tone === 'warn'
                              ? isDarkStage
                                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                                : 'bg-[#FEF6E4] border-[#FDE1A8] text-[#9A5B00]'
                              : isDarkStage
                              ? 'bg-white/10 border-white/10 text-white/75'
                              : 'bg-white border-black/10 text-[#465650]'
                          )}
                        >
                          {tag.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* 食药跨界专属警戒桥接（Act 2 高光时刻） */}
                  {currentAct.foodDrugLink && (
                    <div className="rounded-2xl bg-gradient-to-r from-rose-950/90 via-[#2B1215] to-rose-950/90 border border-rose-500/50 p-4">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-rose-300 mb-3">
                        <ShieldAlert className="h-3.5 w-3.5 animate-pulse" />
                        <span>FOOD × DRUG INTERACTION DETECTED</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="rounded-xl bg-rose-500/25 border border-rose-400/40 px-2.5 py-2 text-rose-100 font-medium">
                          {currentAct.foodDrugLink.left}
                        </span>
                        <div className="flex-1 flex flex-col items-center">
                          <span className="font-mono text-[10px] text-amber-300 mb-1">
                            {currentAct.foodDrugLink.bridge}
                          </span>
                          <div className="w-full h-[2px] bg-gradient-to-r from-rose-500 via-amber-300 to-rose-500" />
                        </div>
                        <span className="rounded-xl bg-white/10 border border-white/20 px-2.5 py-2 text-white font-medium inline-flex items-center gap-1">
                          <Pill className="h-3.5 w-3.5 text-amber-300" />
                          {currentAct.foodDrugLink.right}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* 量化风险进度条 */}
                  <div className="space-y-2.5">
                    {currentAct.metrics.map((m) => (
                      <div key={m.label}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span
                            className={cn(
                              isDarkStage ? 'text-white/70' : 'text-[#52625C]'
                            )}
                          >
                            {m.label}
                          </span>
                          <span
                            className={cn(
                              'font-mono font-semibold',
                              m.hot
                                ? isDarkStage
                                  ? 'text-rose-300'
                                  : 'text-[#C8231B]'
                                : isDarkStage
                                ? 'text-emerald-300'
                                : 'text-emeraldLab-700'
                            )}
                          >
                            {m.value}
                          </span>
                        </div>
                        <div
                          className={cn(
                            'h-2 w-full rounded-full overflow-hidden',
                            isDarkStage ? 'bg-white/10' : 'bg-black/[0.07]'
                          )}
                        >
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, m.percent)}%` }}
                            transition={{ duration: 0.55, ease: 'easeOut' }}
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

                  {/* 底部 MCP + RAG 溯源徽章 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-current/10 text-[11px] font-mono">
                    <span className="inline-flex items-center gap-1.5 opacity-85">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                      {currentAct.mcpCall}
                    </span>
                    <span className="inline-flex items-center gap-1.5 opacity-85">
                      <BookOpenCheck className="h-3.5 w-3.5 text-amber-500" />
                      {currentAct.ragCitation}
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* RIGHT: 滚动叙事章节卡片（每幕撑开足够滚动呼吸感） */}
          <div className="lg:col-span-6 space-y-12 lg:space-y-0">
            {STORY_ACTS.map((act, idx) => {
              const isActive = idx === activeIndex;
              return (
                <div
                  key={act.id}
                  onClick={() => setActiveIndex(idx)}
                  className={cn(
                    'lg:min-h-[78vh] flex items-center cursor-pointer transition-opacity duration-500',
                    isActive ? 'opacity-100' : 'opacity-45 hover:opacity-75'
                  )}
                >
                  <div
                    className={cn(
                      'w-full rounded-[26px] p-7 sm:p-8 border transition-all duration-500',
                      isDarkStage
                        ? isActive
                          ? 'bg-white/[0.07] border-rose-400/40'
                          : 'bg-white/[0.03] border-white/10'
                        : isActive
                        ? 'bg-white border-black/15 shadow-specimen'
                        : 'bg-white/60 border-black/[0.06]'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <span
                        className={cn(
                          'font-mono text-xs font-semibold tracking-wider',
                          isDarkStage ? 'text-rose-300' : 'text-emeraldLab-700'
                        )}
                      >
                        {act.indexLabel} · {act.profileName}
                      </span>
                      <span className="text-xl">{act.profileEmoji}</span>
                    </div>

                    <h3 className="text-2xl sm:text-[28px] font-bold tracking-tight leading-snug">
                      {act.headline}
                    </h3>

                    <p
                      className={cn(
                        'mt-4 text-sm sm:text-base leading-relaxed',
                        isDarkStage ? 'text-white/75' : 'text-[#495953]'
                      )}
                    >
                      {act.narrative}
                    </p>

                    <div
                      className={cn(
                        'mt-5 rounded-2xl p-4 text-xs sm:text-sm leading-relaxed border',
                        isDarkStage
                          ? 'bg-rose-500/15 border-rose-400/30 text-rose-100'
                          : 'bg-emeraldLab-50/70 border-emeraldLab-500/20 text-emeraldLab-900'
                      )}
                    >
                      <strong className="font-semibold">核心机制：</strong>
                      {act.keyFinding}
                    </div>

                    {idx === STORY_ACTS.length - 1 && (
                      <a
                        href="#workbench"
                        className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-emeraldLab-700 hover:underline"
                      >
                        <span>亲自在下方工作台试切 3 位家人视角</span>
                        <ArrowRight className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
