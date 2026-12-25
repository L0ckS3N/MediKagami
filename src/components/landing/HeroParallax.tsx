'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, MoveHorizontal } from 'lucide-react';
import { ScrollDepthSection } from '@/components/landing/ScrollDepthSection';
import { ShowcaseImage } from '@/components/ui/ShowcaseImage';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import { runDeterministicAnalysis } from '@/lib/deterministic-engine';
import { cn, getRiskMeta } from '@/lib/utils';
import type { RiskLevel } from '@/types/medilens';

type HeroTone = 'danger' | 'caution' | 'safe';

interface HeroLensProfile {
  id: 'grandpa' | 'self' | 'baby';
  profileId: string;
  code: string;
  label: string;
  ageTag: string;
  context: string;
  defaultSplit: number;
  overallRisk: RiskLevel;
  verdict: string;
  tone: HeroTone;
  score: number;
  sugarReading: string;
  sugarPercent: string;
  primaryFinding: string;
  mechanism: string;
  standardRef: string;
}

const HERO_SAMPLE =
  PRESET_SAMPLES.find((s) => s.id === 'sample-grapefruit-soda') ??
  PRESET_SAMPLES[0];

const HERO_LENS_CONFIGS: Array<{
  id: HeroLensProfile['id'];
  profileId: string;
  code: string;
  context: string;
  defaultSplit: number;
}> = [
  {
    id: 'grandpa',
    profileId: 'profile-grandpa',
    code: '01',
    context: '高血压 · 在服降压药氨氯地平',
    defaultSplit: 36,
  },
  {
    id: 'self',
    profileId: 'profile-self',
    code: '02',
    context: '控糖减脂 · 无在服药',
    defaultSplit: 44,
  },
  {
    id: 'baby',
    profileId: 'profile-baby',
    code: '03',
    context: '儿童限糖 · 防腐剂与甜味剂敏感',
    defaultSplit: 40,
  },
];

function mapRiskToTone(level: RiskLevel): HeroTone {
  if (level === 'FATAL' || level === 'HIGH') return 'danger';
  if (level === 'CAUTION') return 'caution';
  return 'safe';
}

const HERO_LENSES: HeroLensProfile[] = HERO_LENS_CONFIGS.map((cfg) => {
  const profile =
    DEFAULT_FAMILY_PROFILES.find((p) => p.id === cfg.profileId) ??
    DEFAULT_FAMILY_PROFILES[0];
  const analysis = runDeterministicAnalysis({
    mode: HERO_SAMPLE.mode,
    itemTitle: HERO_SAMPLE.title,
    itemSubtitle: HERO_SAMPLE.subtitle,
    extractedItems: HERO_SAMPLE.extractedItems,
    drugItems: HERO_SAMPLE.drugItems,
    nutrition: HERO_SAMPLE.nutrition,
    mealAnalysis: HERO_SAMPLE.mealAnalysis,
    profile,
  });

  const sugarMetric = analysis.nrvMetrics?.find((m) => m.label === '游离糖');
  const riskMeta = getRiskMeta(analysis.overallRisk);
  const highAdditives = analysis.ingredients
    .filter((i) => i.riskLevel === 'HIGH' && i.category === 'additive')
    .map((i) => i.normalizedName);

  const primaryFinding =
    analysis.conflicts.length > 0
      ? analysis.conflicts[0].headline.replace(/^【[^】]+】/, '')
      : analysis.verdictTitle;

  const mechanism =
    analysis.conflicts.length > 0
      ? analysis.conflicts[0].mechanism
      : highAdditives.length > 0 && profile.id === 'profile-baby'
      ? `${analysis.verdictSummary}同时检出儿童高敏配料：${highAdditives.join('、')}。`
      : analysis.verdictSummary;

  const standardRef = analysis.deterministicOverrideApplied
    ? '食药交互硬锁'
    : profile.id === 'profile-baby'
    ? '儿童膳食规范'
    : '膳食控糖红线';

  return {
    id: cfg.id,
    profileId: profile.id,
    code: cfg.code,
    label: profile.name,
    ageTag: `${profile.age} 岁`,
    context: cfg.context,
    defaultSplit: cfg.defaultSplit,
    overallRisk: analysis.overallRisk,
    verdict: riskMeta.label,
    tone: mapRiskToTone(analysis.overallRisk),
    score: analysis.riskScore,
    sugarReading: sugarMetric
      ? `${sugarMetric.value}${sugarMetric.unit} / ${sugarMetric.limit}${sugarMetric.unit}`
      : '—',
    sugarPercent: sugarMetric ? `${sugarMetric.percent}%` : '—',
    primaryFinding,
    mechanism,
    standardRef,
  };
});

export function HeroParallax() {
  const prefersReducedMotion = useReducedMotion();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lensTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeLensIdx, setActiveLensIdx] = useState(0);
  const [splitPct, setSplitPct] = useState(HERO_LENSES[0].defaultSplit);
  const [dragging, setDragging] = useState(false);
  const [stageWidth, setStageWidth] = useState(640);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateWidth = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) setStageWidth(width);
    };

    updateWidth();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth, { passive: true });
      return () => window.removeEventListener('resize', updateWidth);
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.width > 0) {
        setStageWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const lens = HERO_LENSES[activeLensIdx];
  const isDanger = lens.tone === 'danger';
  const isCaution = lens.tone === 'caution';
  const fullCardRequiredWidth = stageWidth < 600 ? 316 : 352;
  const fullCardSafeMaxPct = Math.max(
    36,
    Math.min(54, 100 - (fullCardRequiredWidth / Math.max(360, stageWidth)) * 100)
  );
  const showFullDesktopCard = splitPct <= fullCardSafeMaxPct;
  const hideDesktopReadout = splitPct > 72;
  const hideMobileBadge = splitPct > 64;

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const raw = ((clientX - rect.left) / rect.width) * 100;
    const clamped = Math.max(16, Math.min(82, raw));
    setSplitPct(clamped);
  }, []);

  const handleSelectLens = (idx: number) => {
    setActiveLensIdx(idx);
    setSplitPct(HERO_LENSES[idx].defaultSplit);
  };

  const handleLensTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % HERO_LENSES.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + HERO_LENSES.length) % HERO_LENSES.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = HERO_LENSES.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      handleSelectLens(nextIdx);
      lensTabRefs.current[nextIdx]?.focus();
    }
  };

  const handleHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    setDragging(true);
    updateSplitFromClientX(e.clientX);
  };

  const handleHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateSplitFromClientX(e.clientX);
  };

  const handleHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // pointercancel 时浏览器已自动释放 pointer capture，防止 NotFoundError 卡住拖动状态
    }
  };

  const handleSliderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSplitPct((v) => Math.max(16, v - 8));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSplitPct((v) => Math.min(82, v + 8));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSplitPct(16);
    } else if (e.key === 'End') {
      e.preventDefault();
      setSplitPct(82);
    }
  };

  const clinicalReadoutInner = (
    <>
      <div
        className={cn(
          'h-[3px] w-full',
          isDanger ? 'bg-[#D92D20]' : isCaution ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
        )}
      />
      <div className="p-3.5 xl:p-4 space-y-2.5 xl:space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[12px] text-[#F6F5F0]/80">
              {lens.label}（{lens.ageTag}）
            </p>
            <p className="mt-0.5 text-[12px] text-emeraldLab-500">
              {lens.context}
            </p>
          </div>
          <span
            className={cn(
              'shrink-0 px-2 py-0.5 rounded-[3px] border text-[12px] font-bold',
              isDanger
                ? 'border-[#D92D20] bg-[#D92D20]/20 text-[#FEECEB]'
                : isCaution
                ? 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FEF6E4]'
                : 'border-[#10B981] bg-[#10B981]/20 text-[#ECFDF5]'
            )}
          >
            {lens.verdict}
          </span>
        </div>

        <div className="border-t border-[#F6F5F0]/14 pt-2.5 space-y-1.5">
          <p className="font-serif text-[15px] font-bold text-[#F6F5F0] leading-[1.35]">
            {lens.primaryFinding}
          </p>
          <p className="text-[12.5px] leading-[1.55] text-[#F6F5F0]/82 prose-pretty">
            {lens.mechanism}
          </p>
        </div>

        <div className="grid grid-cols-2 border-t border-[#F6F5F0]/14 pt-2.5 gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-[#F6F5F0]/68">游离糖占日限</p>
            <p
              className={cn(
                'mt-0.5 font-mono text-[16px] font-semibold tabular-num',
                isDanger
                  ? 'text-[#FDA29B]'
                  : isCaution
                  ? 'text-[#FCD34D]'
                  : 'text-[#34D399]'
              )}
            >
              {lens.sugarPercent}
            </p>
            <p className="font-mono text-[11px] tabular-num text-[#F6F5F0]/68">
              {lens.sugarReading}
            </p>
          </div>

          <div className="border-l border-[#F6F5F0]/14 pl-3 min-w-0">
            <p className="text-[11px] text-[#F6F5F0]/68">综合安全指数</p>
            <p className="mt-0.5 font-mono text-[16px] font-semibold tabular-num text-[#F6F5F0]">
              {lens.score}
              <span className="text-[11px] text-[#F6F5F0]/70 ml-0.5">/100</span>
            </p>
            <p className="text-[11px] text-emeraldLab-500">
              {lens.standardRef}
            </p>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <ScrollDepthSection
      disableBottomExit
      sectionClassName="bg-[var(--bg-canvas)] bg-prism-ambient-hero border-b border-[var(--border-hairline)] pt-14"
      innerClassName="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 lg:min-h-[min(calc(100svh-56px),760px)] flex items-center"
    >
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* 左侧：本草图鉴排印主叙事（5 cols） */}
          <div className="lg:col-span-5 min-w-0 flex flex-col justify-between space-y-6">
            <motion.div
              initial={prefersReducedMotion ? false : { y: 8 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.24, ease: 'easeOut' }}
              className="space-y-4"
            >
              <h1 className="display-head font-serif font-bold text-[30px] sm:text-[38px] lg:text-[38px] xl:text-[45px] leading-[1.15] tracking-[-0.02em] text-[var(--ink-primary)]">
                每一口食物与药片，
                <br />
                照见不同人群的
                <span className="relative inline-block">
                  <span className="text-prism-gradient">安全线</span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 right-0 -bottom-1 h-[2.5px] rounded-full bg-prism-bar opacity-90"
                  />
                </span>
                。
              </h1>

              <p className="prose-pretty text-[15px] sm:text-[16px] leading-[1.6] text-[var(--ink-secondary)] max-w-[40ch]">
                拍下配料表、餐盘或药盒，按青年、儿童与老人等人群健康档案与常备药箱即时核验，把隐蔽添加剂与食药冲突还原为可查证的清晰结论。
              </p>
            </motion.div>

            {/* 单一主按钮 + 纯文本直达样本链接 */}
            <motion.div
              initial={prefersReducedMotion ? false : { y: 8 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.24, delay: 0.06, ease: 'easeOut' }}
              className="flex flex-wrap items-center gap-5"
            >
              <Link
                href="/workbench"
                className="relative overflow-hidden inline-flex items-center gap-2 h-11 px-6 rounded-[4px] bg-[#0B1210] text-[#F6F5F0] text-[15px] font-medium hover:bg-[#101C18] transition-[background-color,transform] duration-150 active:scale-[0.96]"
              >
                <span>进入检测工作台</span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-[#FB923C]" strokeWidth={1.75} />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-prism-bar-dark"
                />
              </Link>

              <Link
                href={`/workbench?sample=${HERO_SAMPLE.id}&profile=${lens.profileId}`}
                className="text-[14px] font-medium text-[var(--ink-primary)] underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-emeraldLab-600 hover:text-emeraldLab-700 transition-colors duration-150"
              >
                打开本例完整报告
              </Link>
            </motion.div>

            {/* 家庭分镜切换器：实时驱动光学明镜透视层 */}
            <motion.div
              initial={prefersReducedMotion ? false : { y: 8 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.24, delay: 0.12, ease: 'easeOut' }}
              className="pt-5 border-t border-[var(--border-hairline)] space-y-2.5"
            >
              <div className="flex items-center justify-between text-[13px] text-[var(--ink-secondary)]">
                <span>切换光学透视人群视角</span>
                <span className="font-mono text-[12px] tabular-num text-emeraldLab-700">
                  切面 {Math.round(splitPct)}%
                </span>
              </div>

              <div
                role="tablist"
                aria-label="首屏人群透视视角"
                className="grid grid-cols-3 border border-[var(--border-hairline)] bg-[var(--bg-surface)] rounded-[4px] divide-x divide-[var(--border-hairline)]"
              >
                {HERO_LENSES.map((item, idx) => {
                  const active = idx === activeLensIdx;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        lensTabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      tabIndex={active ? 0 : -1}
                      onKeyDown={(e) => handleLensTabKeyDown(e, idx)}
                      onClick={() => handleSelectLens(idx)}
                      className={cn(
                        'focus-ring-inset focus-visible:z-10 relative px-2.5 sm:px-3 py-2.5 text-left transition-[background-color,color] duration-150 min-w-0',
                        active
                          ? 'bg-[#0B1210] text-[#F6F5F0] focus-ring-on-dark'
                          : 'bg-transparent text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]'
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="text-[12.5px] sm:text-[13px] font-medium truncate">
                          {item.label}
                        </span>
                        <span
                          className={cn(
                            'font-mono text-[10px] sm:text-[11px] tabular-num shrink-0',
                            active
                              ? 'text-[#FBBF24]'
                              : 'text-[var(--ink-secondary)]'
                          )}
                        >
                          {item.ageTag}
                        </span>
                      </div>
                      <p
                        className={cn(
                          'mt-0.5 text-[11px] sm:text-[12px] truncate',
                          active
                            ? 'text-[#F6F5F0]/75'
                            : 'text-[var(--ink-secondary)]'
                        )}
                      >
                        {item.verdict}
                      </p>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-prism-bar-dark"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>

          {/* 右侧：Kagami 实时光学分镜透视台（7 cols） */}
          <motion.div
            initial={prefersReducedMotion ? false : { y: 8 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.24, delay: 0.05, ease: 'easeOut' }}
            className="lg:col-span-7 min-w-0"
          >
            <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] overflow-hidden shadow-specimen">
              {/* 顶部精密游标标尺栏 */}
              <div className="flex items-center justify-between gap-3 px-4 h-9 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px]">
                <span className="font-medium text-[var(--ink-primary)] truncate">
                  {HERO_SAMPLE.title}
                </span>
                <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                  <span>{HERO_SAMPLE.packagingMeta.netWeight}</span>
                  <span aria-hidden="true" className="h-3 w-px bg-[var(--border-hairline)]" />
                  <span>拖动明镜切面</span>
                </div>
              </div>

              {/* 互动分镜主视口 */}
              <div
                ref={stageRef}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('button,a')) return;
                  updateSplitFromClientX(e.clientX);
                }}
                className="relative aspect-[16/10] sm:aspect-[16/10.5] lg:min-h-[388px] w-full bg-[#F6F5F0] overflow-hidden cursor-ew-resize select-none"
              >
                {/* 底层 A：日光实景摄影 */}
                <ShowcaseImage
                  filename="hero-kagami-specimen.webp"
                  alt="杯中鲜榨红西柚气泡饮与新鲜红西柚切块实拍图"
                  className="absolute inset-0 h-full w-full object-cover outline outline-1 -outline-offset-1 outline-black/10"
                />

                {/* 左侧日光标签（左上避让底部游标轨） */}
                <div className="pointer-events-none absolute left-3 top-3 rounded-[3px] bg-ivory/92 backdrop-blur-sm border border-[var(--border-strong)] px-2.5 py-1 text-[11px] text-[var(--ink-primary)]">
                  <span className="font-medium">表象包装</span>
                  <span className="hidden sm:inline ml-1.5 text-[var(--ink-secondary)]">
                    清爽西柚果味
                  </span>
                </div>

                {/* 上层 B：Obsidian 暗房透视背景层（随滑块自由扫过全图） */}
                <div
                  className="dark-surface absolute inset-0 bg-[#0B1210] text-[#F6F5F0]"
                  style={{
                    clipPath: `inset(0 0 0 ${splitPct}%)`,
                    transition: dragging
                      ? 'none'
                      : 'clip-path 320ms cubic-bezier(0.2, 0, 0, 1)',
                  }}
                >
                  <ShowcaseImage
                    filename="hero-kagami-specimen.webp"
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover bg-transparent opacity-[0.16] grayscale contrast-125"
                  />

                  {/* 顶部暗房游标刻度轨 */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-3.5 border-b border-[#F6F5F0]/12 flex justify-between px-3 opacity-55"
                  >
                    {Array.from({ length: 16 }).map((_, i) => (
                      <span
                        key={i}
                        className={cn(
                          'w-px bg-[#F6F5F0]/50 self-end',
                          i % 4 === 0 ? 'h-2.5' : 'h-1.5'
                        )}
                      />
                    ))}
                  </div>

                  {/* 移动端 (<sm)：暗房半幅仅显示清爽右对齐核心标牌，切面 >64% 时平滑隐藏避免字符裁剪 */}
                  <div
                    aria-hidden={hideMobileBadge}
                    className={cn(
                      'sm:hidden relative h-full w-full flex flex-col items-end justify-start p-3 pt-5 text-right transition-opacity duration-150',
                      hideMobileBadge ? 'opacity-0' : 'opacity-100'
                    )}
                  >
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-[3px] border text-[11px] font-bold',
                        isDanger
                          ? 'border-[#D92D20] bg-[#D92D20]/25 text-[#FEECEB]'
                          : isCaution
                          ? 'border-[#F59E0B] bg-[#F59E0B]/25 text-[#FEF6E4]'
                          : 'border-[#10B981] bg-[#10B981]/25 text-[#ECFDF5]'
                      )}
                    >
                      {lens.verdict}
                    </span>
                    <span className="mt-2 font-mono text-[22px] font-semibold tabular-num leading-none text-[#F6F5F0]">
                      {lens.score}
                      <span className="text-[11px] text-[#F6F5F0]/70">/100</span>
                    </span>
                    <span
                      className={cn(
                        'mt-1 font-mono text-[11px] tabular-num',
                        isDanger
                          ? 'text-[#FDA29B]'
                          : isCaution
                          ? 'text-[#FCD34D]'
                          : 'text-[#34D399]'
                      )}
                    >
                      糖 {lens.sugarPercent}
                    </span>
                  </div>
                </div>

                {/* 桌面端 (sm+) 透视临床读数层：置于 clipPath 之外并按右暗区实测宽度自适应切换完整卡 / 紧凑标牌 / 隐藏，彻底消除半字裁剪 */}
                <div
                  aria-hidden={hideDesktopReadout}
                  className={cn(
                    'hidden sm:flex dark-surface pointer-events-none absolute inset-0 z-10 items-start justify-end pt-4 xl:pt-6 pr-4 xl:pr-5 pb-11 transition-opacity duration-150',
                    hideDesktopReadout ? 'opacity-0' : 'opacity-100'
                  )}
                >
                  {showFullDesktopCard ? (
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={lens.id}
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="w-[300px] max-w-[300px] xl:w-[328px] xl:max-w-[328px] bg-[#0B1210]/92 border border-[#F6F5F0]/20 rounded-[4px] overflow-hidden"
                      >
                        {clinicalReadoutInner}
                      </motion.div>
                    </AnimatePresence>
                  ) : (
                    <div className="w-auto bg-[#0B1210]/94 border border-[#F6F5F0]/22 rounded-[4px] px-3 py-2.5 text-right">
                      <div className="flex flex-col items-end">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-[3px] border text-[11px] font-bold whitespace-nowrap',
                            isDanger
                              ? 'border-[#D92D20] bg-[#D92D20]/25 text-[#FEECEB]'
                              : isCaution
                              ? 'border-[#F59E0B] bg-[#F59E0B]/25 text-[#FEF6E4]'
                              : 'border-[#10B981] bg-[#10B981]/25 text-[#ECFDF5]'
                          )}
                        >
                          {lens.verdict}
                        </span>
                        <span className="mt-2 font-mono text-[20px] font-semibold tabular-num leading-none text-[#F6F5F0] whitespace-nowrap">
                          {lens.score}
                          <span className="text-[11px] text-[#F6F5F0]/70 ml-0.5">/100</span>
                        </span>
                        <span
                          className={cn(
                            'mt-1 font-mono text-[11px] tabular-num whitespace-nowrap',
                            isDanger
                              ? 'text-[#FDA29B]'
                              : isCaution
                              ? 'text-[#FCD34D]'
                              : 'text-[#34D399]'
                          )}
                        >
                          糖 {lens.sugarPercent}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 可拖动 + 键盘可达的光学分镜光栅（游标手柄定位于底轨，绝不遮挡文字） */}
                <div
                  className="pointer-events-none absolute inset-0 z-20"
                  style={{
                    transform: `translate3d(${splitPct}%, 0, 0)`,
                    transition: dragging
                      ? 'none'
                      : 'transform 320ms cubic-bezier(0.2, 0, 0, 1)',
                  }}
                >
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="左右拖动或使用方向键调节食药明镜透视切面"
                    aria-valuemin={16}
                    aria-valuemax={82}
                    aria-valuenow={Math.round(splitPct)}
                    onPointerDown={handleHandlePointerDown}
                    onPointerMove={handleHandlePointerMove}
                    onPointerUp={handleHandlePointerUp}
                    onPointerCancel={handleHandlePointerUp}
                    onKeyDown={handleSliderKeyDown}
                    style={{ touchAction: 'none' }}
                    className="focus-ring-inset focus-ring-on-dark pointer-events-auto absolute inset-y-0 left-0 -translate-x-1/2 w-10 flex items-end justify-center pb-3 cursor-ew-resize group"
                  >
                    {/* 2px 绿→琥珀→橙精密光学折射光栅 */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 w-[6px] -translate-x-0 opacity-35 blur-[3px] bg-prism-beam-dark"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 w-[2px] bg-prism-beam-dark"
                    />
                    {/* 底轨游标抓握手柄 */}
                    <span
                      aria-hidden="true"
                      className="relative overflow-hidden flex h-8 w-8 items-center justify-center rounded-[4px] bg-[#0B1210] border border-[#FBBF24]/70 text-[#F6F5F0] shadow-specimen transition-transform duration-150 group-hover:scale-105 group-active:scale-[0.96]"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-prism-bar-dark"
                      />
                      <MoveHorizontal className="h-3.5 w-3.5 text-[#FBBF24]" strokeWidth={1.75} />
                    </span>
                  </div>
                </div>
              </div>

              {/* 移动端 (<sm) 独立全宽暗房临床读数面板，100% 无裁剪完整可读 */}
              <div className="sm:hidden dark-surface bg-[#0B1210] text-[#F6F5F0] border-t border-[rgba(246,245,240,0.16)]">
                {clinicalReadoutInner}
              </div>

              {/* 底部极简数据核验条（375px 零截断） */}
              <div className="grid grid-cols-3 divide-x divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] sm:text-[12px]">
                <div className="px-2.5 sm:px-3.5 py-2.5 min-w-0">
                  <span className="text-[var(--ink-secondary)]">对照标准</span>
                  <p className="mt-0.5 font-mono text-[11px] sm:text-[12px] font-medium text-[var(--ink-primary)] whitespace-nowrap">
                    GB 2760-2024
                  </p>
                </div>
                <div className="px-2.5 sm:px-3.5 py-2.5 min-w-0">
                  <span className="text-[var(--ink-secondary)]">人群重算</span>
                  <p className="mt-0.5 font-mono text-[11px] sm:text-[12px] font-medium tabular-num text-emeraldLab-700 whitespace-nowrap">
                    &lt; 50 ms
                  </p>
                </div>
                <div className="px-2.5 sm:px-3.5 py-2.5 min-w-0">
                  <span className="text-[var(--ink-secondary)]">原图策略</span>
                  <p className="mt-0.5 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                    仅留本机端侧
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
    </ScrollDepthSection>
  );
}
