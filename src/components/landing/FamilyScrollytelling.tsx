'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { ScrollDepthSection } from '@/components/landing/ScrollDepthSection';
import { ShowcaseImage } from '@/components/ui/ShowcaseImage';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import { runDeterministicAnalysis } from '@/lib/deterministic-engine';
import { getProfileDailyCalorieLimit } from '@/lib/meal-engine';
import { cn, getRiskMeta } from '@/lib/utils';
import type { FamilyProfile, PresetSample, RiskLevel } from '@/types/medilens';

type RiskTone = 'danger' | 'caution' | 'safe';

interface SpecimenIngredient {
  id: string;
  label: string;
}

interface GenerationAssessment {
  id: 'self' | 'grandpa' | 'baby';
  profileId: string;
  folio: string;
  memberName: string;
  age: string;
  profileSummary: string;
  overallRisk: RiskLevel;
  riskScore: number;
  verdictLabel: string;
  tone: RiskTone;
  headline: string;
  explanation: string;
  rulerLabel: string;
  rulerReading: string;
  rulerPercent: number;
  rulerTone: RiskTone;
  flaggedIngredientIds: Record<string, RiskTone>;
}

interface BroadsheetSpecimen {
  id: string;
  sampleId: string;
  title: string;
  category: string;
  barcode: string;
  netWeight: string;
  imageFile: string;
  imageAlt: string;
  ingredients: SpecimenIngredient[];
  generations: GenerationAssessment[];
}

function riskLevelToTone(level: RiskLevel): RiskTone {
  if (level === 'FATAL' || level === 'HIGH') return 'danger';
  if (level === 'CAUTION') return 'caution';
  return 'safe';
}

function requireSample(id: string): PresetSample {
  return PRESET_SAMPLES.find((s) => s.id === id) ?? PRESET_SAMPLES[0];
}

function requireProfile(id: string): FamilyProfile {
  return (
    DEFAULT_FAMILY_PROFILES.find((p) => p.id === id) ??
    DEFAULT_FAMILY_PROFILES[0]
  );
}

function shortMemberKey(profileId: string): GenerationAssessment['id'] {
  if (profileId === 'profile-grandpa') return 'grandpa';
  if (profileId === 'profile-baby') return 'baby';
  return 'self';
}

function buildYolkPieSpecimen(): BroadsheetSpecimen {
  const sample = requireSample('sample-yolk-pie');
  const orderedProfileIds = ['profile-baby', 'profile-grandpa', 'profile-self'];

  const ingredients: SpecimenIngredient[] = sample.extractedItems.map(
    (item) => ({
      id: item,
      label: item,
    })
  );

  const generations: GenerationAssessment[] = orderedProfileIds.map(
    (profileId, idx) => {
      const profile = requireProfile(profileId);
      const analysis = runDeterministicAnalysis({
        mode: sample.mode,
        itemTitle: sample.title,
        itemSubtitle: sample.subtitle,
        extractedItems: sample.extractedItems,
        drugItems: sample.drugItems,
        nutrition: sample.nutrition,
        mealAnalysis: sample.mealAnalysis,
        profile,
      });

      const sugarMetric = analysis.nrvMetrics?.find(
        (m) => m.label === '游离糖'
      );
      const riskMeta = getRiskMeta(analysis.overallRisk);

      const flaggedIngredientIds: Record<string, RiskTone> = {};
      for (const ing of analysis.ingredients) {
        const conflictHit = analysis.conflicts.find(
          (c) =>
            c.sharedOrTriggerIngredient.includes(ing.normalizedName) ||
            c.sharedOrTriggerIngredient.includes(ing.name)
        );
        if (conflictHit) {
          flaggedIngredientIds[ing.name] = riskLevelToTone(
            conflictHit.severity
          );
        } else if (ing.riskLevel !== 'SAFE') {
          flaggedIngredientIds[ing.name] = riskLevelToTone(ing.riskLevel);
        }
      }

      const servingLabel = sample.nutrition?.servingLabel ?? '每份';
      let profileSummary = '';
      let headline = analysis.verdictTitle.replace(/^【[^】]+】/, '');
      let explanation = analysis.verdictSummary;

      if (profile.id === 'profile-baby') {
        const allergenNames = analysis.conflicts
          .filter((c) => c.type === 'allergen-profile')
          .map((c) => c.sharedOrTriggerIngredient);
        profileSummary = `${profile.conditions.join(' / ')} · 过敏原：${profile.allergens.join('、')}`;
        headline =
          allergenNames.length > 0
            ? `命中 ${allergenNames.join('、')} 致敏红线 + 新国标禁添防腐剂`
            : headline;
        explanation = `触发 ${analysis.conflicts.length} 项致命过敏原硬锁（${allergenNames.join('、')}），同时检出 GB 2760-2024 糕点禁用的脱氢乙酸钠；${servingLabel}含糖 ${sugarMetric?.value ?? 0}g，达儿童日限（${sugarMetric?.limit ?? 15}g）的 ${sugarMetric?.percent ?? 0}%。`;
      } else if (profile.id === 'profile-grandpa') {
        profileSummary = `${profile.conditions.join(' / ')} · 在服 ${profile.medications.length} 药`;
        explanation = `触发 ${analysis.conflicts.length} 项食药跨界冲突（含头孢类双硫仑致命红线），叠加脱氢乙酸钠与高糖负荷（${servingLabel}含糖 ${sugarMetric?.value ?? 0}g / ${sugarMetric?.limit ?? 12}g，占控糖日限 ${sugarMetric?.percent ?? 0}%）。`;
      } else {
        profileSummary = `${profile.conditions.join(' / ')} · 日糖上限 ${profile.dailyLimits.sugarGrams}g`;
        explanation = `${analysis.verdictSummary}${servingLabel}含糖 ${sugarMetric?.value ?? 0}g，已达每日 ${sugarMetric?.limit ?? 25}g 控糖上限的 ${sugarMetric?.percent ?? 0}%。`;
      }

      return {
        id: shortMemberKey(profile.id),
        profileId: profile.id,
        folio: String(idx + 1).padStart(2, '0'),
        memberName: profile.name,
        age: `${profile.age} 岁`,
        profileSummary,
        overallRisk: analysis.overallRisk,
        riskScore: analysis.riskScore,
        verdictLabel: riskMeta.label,
        tone: riskLevelToTone(analysis.overallRisk),
        headline,
        explanation,
        rulerLabel: '游离糖占日限',
        rulerReading: sugarMetric
          ? `${sugarMetric.value}${sugarMetric.unit} / ${sugarMetric.limit}${sugarMetric.unit} (${sugarMetric.percent}%)`
          : '—',
        rulerPercent: sugarMetric?.percent ?? 0,
        rulerTone: sugarMetric
          ? riskLevelToTone(sugarMetric.status)
          : riskLevelToTone(analysis.overallRisk),
        flaggedIngredientIds,
      };
    }
  );

  return {
    id: 'yolk-pie',
    sampleId: sample.id,
    title: sample.title,
    category: '烘焙糕点样本',
    barcode: sample.packagingMeta.barcode,
    netWeight: sample.nutrition?.servingLabel ?? sample.packagingMeta.netWeight,
    imageFile: sample.assetFile,
    imageAlt: '切开的法式夹心蛋黄派实拍图',
    ingredients,
    generations,
  };
}

function buildBraisedPorkSpecimen(): BroadsheetSpecimen {
  const sample = requireSample('sample-meal-braised-pork');
  const meal = sample.mealAnalysis;
  const orderedProfileIds = ['profile-grandpa', 'profile-self', 'profile-baby'];

  const ingredients: SpecimenIngredient[] = meal
    ? [
        ...meal.items.map((item) => ({
          id: item.id,
          label: `${item.name} ${item.estimatedGrams}${item.portionLabel.includes('mL') ? 'mL' : 'g'}`,
        })),
        { id: 'ing-sugar', label: `红烧糖汁 ${meal.totalSugarG}g` },
        { id: 'ing-msg', label: '谷氨酸钠（隐形钠）' },
        { id: 'metric-sodium', label: `估算总钠 ${meal.totalSodiumMg}mg` },
        { id: 'metric-fat', label: `脂肪供能比 ${meal.macroRatios.fatPct}%` },
      ]
    : sample.extractedItems.map((item) => ({ id: item, label: item }));

  const generations: GenerationAssessment[] = orderedProfileIds.map(
    (profileId, idx) => {
      const profile = requireProfile(profileId);
      const analysis = runDeterministicAnalysis({
        mode: sample.mode,
        itemTitle: sample.title,
        itemSubtitle: sample.subtitle,
        extractedItems: sample.extractedItems,
        drugItems: sample.drugItems,
        nutrition: sample.nutrition,
        mealAnalysis: sample.mealAnalysis,
        profile,
      });

      const sodiumMetric = analysis.nrvMetrics?.find(
        (m) => m.label === '钠含量'
      );
      const fatMetric = analysis.nrvMetrics?.find((m) => m.label === '总脂肪');
      const sugarIng = analysis.ingredients.find(
        (i) => i.normalizedName === '白砂糖'
      );
      const msgIng = analysis.ingredients.find(
        (i) => i.normalizedName === '谷氨酸钠'
      );
      const msgConflict = analysis.conflicts.find((c) =>
        c.sharedOrTriggerIngredient.includes('谷氨酸钠')
      );
      const dailyCalLimit = getProfileDailyCalorieLimit(profile);
      const totalKcal = meal?.totalCaloriesKcal ?? 0;
      const mealCalPct = Math.round((totalKcal / dailyCalLimit) * 100);
      const riskMeta = getRiskMeta(analysis.overallRisk);

      const flaggedIngredientIds: Record<string, RiskTone> = {};
      if (sodiumMetric && sodiumMetric.status !== 'SAFE') {
        flaggedIngredientIds['metric-sodium'] = riskLevelToTone(
          sodiumMetric.status
        );
      }
      if (fatMetric && fatMetric.status !== 'SAFE') {
        flaggedIngredientIds['metric-fat'] = riskLevelToTone(fatMetric.status);
      }
      if (sugarIng && sugarIng.riskLevel !== 'SAFE') {
        flaggedIngredientIds['ing-sugar'] = riskLevelToTone(sugarIng.riskLevel);
      }
      if (msgConflict) {
        flaggedIngredientIds['ing-msg'] = riskLevelToTone(msgConflict.severity);
      } else if (msgIng && msgIng.riskLevel !== 'SAFE') {
        flaggedIngredientIds['ing-msg'] = riskLevelToTone(msgIng.riskLevel);
      }
      if (meal) {
        flaggedIngredientIds['dish-pork-1'] =
          sodiumMetric?.status === 'HIGH' ? 'danger' : 'caution';
        flaggedIngredientIds['dish-pork-2'] = 'caution';
        flaggedIngredientIds['dish-pork-3'] = 'safe';
        flaggedIngredientIds['dish-pork-4'] = 'caution';
      }

      let profileSummary = '';
      let headline = analysis.verdictTitle.replace(/^【[^】]+】/, '');
      let explanation = analysis.verdictSummary;

      if (profile.id === 'profile-grandpa') {
        profileSummary = `高血压控钠 ${profile.dailyLimits.sodiumMg}mg / 2型糖尿病`;
        headline = `单餐钠达控压日限 ${sodiumMetric?.percent ?? 0}%，并触发降压药食药冲突`;
        explanation = `估算总钠 ${sodiumMetric?.value ?? 0}mg 超出控压日限（${sodiumMetric?.limit ?? 1500}mg），同时命中「谷氨酸钠 × 氨氯地平」食药跨界警示；单餐 ${totalKcal} kcal（占参考 ${dailyCalLimit} kcal 的 ${mealCalPct}%），建议去汤少汁、减半主食。`;
      } else if (profile.id === 'profile-self') {
        profileSummary = `控糖减脂 · 日参考热量 ${dailyCalLimit} kcal`;
        headline = `红烧糖汁触发控糖高危，钠与脂肪分别占日限 ${sodiumMetric?.percent ?? 0}% / ${fatMetric?.percent ?? 0}%`;
        explanation = `含优质蛋白 ${meal?.totalProteinG ?? 0}g，但红烧糖汁含白砂糖触发控糖高危且脂肪供能比达 ${meal?.macroRatios.fatPct ?? 0}%；单餐 ${totalKcal} kcal 占全日参考 ${mealCalPct}%，建议少淋肉汁并减少 1/3 白米饭。`;
      } else {
        profileSummary = `儿童控钠 ${profile.dailyLimits.sodiumMg}mg · 无花生致敏触发`;
        headline = analysis.verdictTitle;
        explanation = `未检出花生致敏原，但单餐估算钠 ${sodiumMetric?.value ?? 0}mg 达儿童日限（${sodiumMetric?.limit ?? 1200}mg）的 ${sodiumMetric?.percent ?? 0}%，总脂肪占日限 ${fatMetric?.percent ?? 0}%；分食时建议温水涮去表面卤汁并补充时蔬。`;
      }

      return {
        id: shortMemberKey(profile.id),
        profileId: profile.id,
        folio: String(idx + 1).padStart(2, '0'),
        memberName: profile.name,
        age: `${profile.age} 岁`,
        profileSummary,
        overallRisk: analysis.overallRisk,
        riskScore: analysis.riskScore,
        verdictLabel: riskMeta.label,
        tone: riskLevelToTone(analysis.overallRisk),
        headline,
        explanation,
        rulerLabel: '单餐钠占日限',
        rulerReading: sodiumMetric
          ? `${sodiumMetric.value}${sodiumMetric.unit} / ${sodiumMetric.limit}${sodiumMetric.unit} (${sodiumMetric.percent}%)`
          : '—',
        rulerPercent: sodiumMetric?.percent ?? 0,
        rulerTone: sodiumMetric
          ? riskLevelToTone(sodiumMetric.status)
          : riskLevelToTone(analysis.overallRisk),
        flaggedIngredientIds,
      };
    }
  );

  return {
    id: 'braised-pork',
    sampleId: sample.id,
    title: sample.title,
    category: '日常中式餐盘样本',
    barcode: sample.packagingMeta.netWeight,
    netWeight: `约 ${meal?.totalCaloriesKcal ?? 775} kcal`,
    imageFile: sample.assetFile,
    imageAlt: '红烧肉盖饭配青菜、卤蛋与例汤实拍图',
    ingredients,
    generations,
  };
}

const SPECIMENS: BroadsheetSpecimen[] = [
  buildYolkPieSpecimen(),
  buildBraisedPorkSpecimen(),
];

interface GenerationColumnCardProps {
  gen: GenerationAssessment;
  idx: number;
  isSelected: boolean;
  sampleId: string;
  hasSwitchedSpecimen: boolean;
  prefersReducedMotion: boolean;
  onFocusMember: (memberId: string) => void;
}

function GenerationColumnCard({
  gen,
  idx,
  isSelected,
  sampleId,
  hasSwitchedSpecimen,
  prefersReducedMotion,
  onFocusMember,
}: GenerationColumnCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const inView = useInView(cardRef, { once: true, amount: 0.18 });
  const isDanger = gen.tone === 'danger';
  const isCaution = gen.tone === 'caution';
  const targetScale = Math.min(1, gen.rulerPercent / 133);
  const shouldShow = prefersReducedMotion || inView;

  return (
    <motion.div
      ref={cardRef}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={shouldShow ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { duration: 0.32, delay: idx * 0.09, ease: 'easeOut' }
      }
      onMouseEnter={() => onFocusMember(gen.id)}
      className={cn(
        'relative flex flex-col justify-between p-6 sm:p-7 transition-colors duration-150 min-w-0',
        isSelected ? 'bg-alabaster/70' : 'bg-[var(--bg-surface)]'
      )}
    >
      {/* 顶部激活标尺指示线 */}
      <div
        aria-hidden="true"
        className={cn(
          'absolute top-0 inset-x-0 h-[3px] transition-opacity duration-150',
          isSelected ? 'opacity-100' : 'opacity-0',
          isDanger
            ? 'bg-risk-danger'
            : isCaution
            ? 'bg-[#945200]'
            : 'bg-[#0B7A53]'
        )}
      />

      <div className="space-y-5">
        {/* 成员序号、身份与 PMDA 框线裁决印 */}
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onFocusMember(gen.id)}
            onFocus={() => onFocusMember(gen.id)}
            aria-pressed={isSelected}
            className="text-left min-w-0 group"
          >
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-[13px] tabular-num text-emeraldLab-700 font-semibold">
                {gen.folio}
              </span>
              <span className="font-serif text-[20px] font-bold text-[var(--ink-primary)] group-hover:text-emeraldLab-700 transition-colors duration-150">
                {gen.memberName}
              </span>
              <span className="font-mono text-[12px] tabular-num text-[var(--ink-secondary)]">
                {gen.age}
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
              {gen.profileSummary}
            </p>
          </button>

          <div className="shrink-0 flex flex-col items-end gap-1">
            <span
              className={cn(
                'px-2.5 py-1 rounded-[3px] border-[1.5px] text-[12px] font-bold whitespace-nowrap',
                isDanger
                  ? 'border-risk-danger bg-risk-dangerBg text-[#991B1B]'
                  : isCaution
                  ? 'border-[#945200] bg-risk-cautionBg text-[#945200]'
                  : 'border-[#0B7A53] bg-risk-safeBg text-[#0B7A53]'
              )}
            >
              {gen.verdictLabel}
            </span>
            <span className="font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
              指数 {gen.riskScore}/100
            </span>
          </div>
        </div>

        {/* 核心临床结论 */}
        <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
          <h3 className="text-[16px] font-bold text-[var(--ink-primary)] leading-[1.35]">
            {gen.headline}
          </h3>
          <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)] prose-pretty">
            {gen.explanation}
          </p>
        </div>
      </div>

      {/* 底部校准阈值标尺（含 100% 每日上限刻度线） */}
      <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-baseline justify-between gap-2 text-[12px]">
          <span className="text-[var(--ink-secondary)]">{gen.rulerLabel}</span>
          <span
            className={cn(
              'font-mono font-semibold tabular-num',
              gen.rulerTone === 'danger'
                ? 'text-[#B42318]'
                : gen.rulerTone === 'caution'
                ? 'text-[#945200]'
                : 'text-[#0B7A53]'
            )}
          >
            {gen.rulerReading}
          </span>
        </div>

        <div className="relative h-2 w-full bg-ink-primary/10 rounded-[2px]">
          {/* 100% 日限刻度垂直标记（位于 75% 视口宽处，允许展示超标溢出） */}
          <span
            aria-hidden="true"
            className="absolute -top-1 -bottom-1 left-[75%] w-[1.5px] bg-ink-primary/60 z-10"
          />
          <motion.div
            className={cn(
              'h-full w-full rounded-[2px] origin-left',
              gen.rulerTone === 'danger'
                ? 'bg-risk-danger'
                : gen.rulerTone === 'caution'
                ? 'bg-[#945200]'
                : 'bg-[#0B7A53]'
            )}
            initial={prefersReducedMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: shouldShow ? targetScale : 0 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : {
                    duration: hasSwitchedSpecimen ? 0.34 : 0.54,
                    delay: hasSwitchedSpecimen ? 0 : 0.16 + idx * 0.09,
                    ease: [0.2, 0, 0, 1],
                  }
            }
          />
        </div>

        <div className="flex items-center justify-between pt-1 text-[12px]">
          <span className="font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
            竖线 = 100% 上限
          </span>
          <Link
            href={`/workbench?sample=${sampleId}&profile=${gen.profileId}`}
            className="inline-flex items-center gap-1 font-medium text-emeraldLab-700 hover:text-emeraldLab-900 transition-colors duration-150"
          >
            <span>工作台实测</span>
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Link>
        </div>
      </div>
    </motion.div>
  );
}

export function FamilyScrollytelling() {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [specimenIdx, setSpecimenIdx] = useState(0);
  const [hasSwitchedSpecimen, setHasSwitchedSpecimen] = useState(false);
  const [focusedMemberId, setFocusedMemberId] = useState<string>(
    SPECIMENS[0].generations[0].id
  );

  const specimen = SPECIMENS[specimenIdx];
  const activeGen =
    specimen.generations.find((g) => g.id === focusedMemberId) ??
    specimen.generations[0];

  const specimenTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleSwitchSpecimen = (idx: number) => {
    setHasSwitchedSpecimen(true);
    setSpecimenIdx(idx);
    setFocusedMemberId(SPECIMENS[idx].generations[0].id);
  };

  const handleSpecimenTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % SPECIMENS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + SPECIMENS.length) % SPECIMENS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = SPECIMENS.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      handleSwitchSpecimen(nextIdx);
      specimenTabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <ScrollDepthSection
      id="scenarios"
      sectionClassName="scroll-mt-14 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] py-16 sm:py-24"
      innerClassName="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-10"
    >
        {/* 顶部标题与样本切换行（无眉标，无居中堆砌） */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.32, ease: 'easeOut' }
          }
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[var(--border-hairline)]"
        >
          <div className="max-w-2xl space-y-3 min-w-0">
            <h2 className="display-head font-serif font-bold text-[28px] sm:text-[38px] leading-[1.18] tracking-[-0.02em] text-[var(--ink-primary)]">
              同一份食物，三类人群的临床实况同屏对照。
            </h2>
            <p className="prose-pretty text-[15px] sm:text-[16px] leading-[1.6] text-[var(--ink-secondary)]">
              移动鼠标或点击下方任意人群列（儿童、老人、青年），顶部原始配料栏将即时标出对应人群真正需要回避的成分与阈值红线。
            </p>
          </div>

          <div
            role="tablist"
            aria-label="对照样本选择"
            className="inline-flex shrink-0 border border-[var(--border-strong)] rounded-[4px] bg-[var(--bg-canvas)] p-0.5 self-start lg:self-end"
          >
            {SPECIMENS.map((item, idx) => {
              const active = idx === specimenIdx;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    specimenTabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onKeyDown={(e) => handleSpecimenTabKeyDown(e, idx)}
                  onClick={() => handleSwitchSpecimen(idx)}
                  className={cn(
                    'focus-ring-inset focus-visible:z-10 relative overflow-hidden px-3.5 py-2 rounded-[3px] text-[13px] font-medium transition-[background-color,color] duration-150 whitespace-nowrap',
                    active
                      ? 'bg-[#0B1210] text-[#F6F5F0] focus-ring-on-dark'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  )}
                >
                  {item.title}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </motion.div>

        {/* 样本档案与动态配料 X 光条 */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.32, delay: 0.06, ease: 'easeOut' }
          }
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center border border-[var(--border-hairline)] bg-[var(--bg-canvas)] rounded-[4px] p-4 sm:p-5"
        >
          <div className="lg:col-span-4 flex items-center gap-4 min-w-0">
            <ShowcaseImage
              filename={specimen.imageFile}
              alt={specimen.imageAlt}
              className="h-20 w-28 sm:h-24 sm:w-32 shrink-0 rounded-[3px] object-cover outline outline-1 -outline-offset-1 outline-black/10"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-[12px] text-[var(--ink-secondary)]">
                {specimen.category}
              </p>
              <h3 className="font-serif text-[18px] font-bold text-[var(--ink-primary)] leading-[1.3]">
                {specimen.title}
              </h3>
              <div className="flex items-center gap-3 font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                <span>{specimen.netWeight}</span>
                <span aria-hidden="true" className="h-3 w-px bg-[var(--border-hairline)]" />
                <span className="truncate">{specimen.barcode}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 lg:border-l lg:border-[var(--border-hairline)] lg:pl-6 space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--ink-secondary)]">
                当前聚焦透视：<strong className="font-semibold text-[var(--ink-primary)]">{activeGen.memberName}</strong>
              </span>
              <span className="text-[var(--ink-secondary)]">
                红线为禁避风险，琥珀线为定量提醒
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {specimen.ingredients.map((ing) => {
                const flaggedTone = activeGen.flaggedIngredientIds[ing.id];
                return (
                  <span
                    key={ing.id}
                    className={cn(
                      'inline-flex items-center px-2.5 py-1 text-[13px] rounded-[3px] border transition-[background-color,border-color,color] duration-150',
                      flaggedTone === 'danger'
                        ? 'bg-risk-dangerBg border-risk-danger text-[#991B1B] font-semibold border-b-2'
                        : flaggedTone === 'caution'
                        ? 'bg-risk-cautionBg border-[#945200] text-[#945200] font-medium border-b-2'
                        : flaggedTone === 'safe'
                        ? 'bg-risk-safeBg border-[#0B7A53] text-[#0B7A53] font-medium'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                    )}
                  >
                    {ing.label}
                  </span>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* 三代人同时呈现的建筑细线对照矩阵（摒弃隐藏 2/3 信息的 Tab 卡） */}
        <div className="grid grid-cols-1 lg:grid-cols-3 border border-[var(--border-hairline)] rounded-[4px] bg-[var(--bg-surface)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
          {specimen.generations.map((gen, idx) => (
            <GenerationColumnCard
              key={gen.folio}
              gen={gen}
              idx={idx}
              isSelected={gen.id === activeGen.id}
              sampleId={specimen.sampleId}
              hasSwitchedSpecimen={hasSwitchedSpecimen}
              prefersReducedMotion={prefersReducedMotion}
              onFocusMember={setFocusedMemberId}
            />
          ))}
        </div>
    </ScrollDepthSection>
  );
}
