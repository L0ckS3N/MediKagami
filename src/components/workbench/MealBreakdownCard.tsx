'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Info,
  PlusCircle,
} from 'lucide-react';
import {
  getProfileDailyCalorieLimit,
  MEAL_SLOT_META,
  scaleMealAnalysis,
  suggestMealSlotByHour,
} from '@/lib/meal-engine';
import { cn } from '@/lib/utils';
import type {
  AnalysisResult,
  DailyMealLogEntry,
  FamilyProfile,
  MealAnalysis,
  MealSlot,
} from '@/types/medilens';

interface MealBreakdownCardProps {
  result: AnalysisResult;
  profile: FamilyProfile;
  portionMultiplier: number;
  onChangePortionMultiplier: (multiplier: number) => void;
  onLogMeal: (payload: {
    mealSlot: MealSlot;
    scaledMeal: MealAnalysis;
    portionMultiplier: number;
  }) => Promise<string | void>;
  originKey?: string;
  mealLogs?: DailyMealLogEntry[];
}

const PORTION_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0.5, label: '0.5× 半份' },
  { value: 0.75, label: '0.75× 少吃' },
  { value: 1, label: '1× 标准' },
  { value: 1.25, label: '1.25× 偏多' },
  { value: 1.5, label: '1.5× 加量' },
];

const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export function MealBreakdownCard({
  result,
  profile,
  portionMultiplier,
  onChangePortionMultiplier,
  onLogMeal,
  originKey,
  mealLogs,
}: MealBreakdownCardProps) {
  const baseMeal = result.mealAnalysis;
  const mealScopeKey = originKey ?? baseMeal?.mealTitle ?? result.itemTitle;

  const [selectedSlot, setSelectedSlot] = useState<MealSlot>(
    baseMeal?.mealSlotSuggested ?? suggestMealSlotByHour()
  );
  const [logging, setLogging] = useState(false);
  const [loggedRecord, setLoggedRecord] = useState<{
    key: string;
    logId: string | null;
  } | null>(null);

  const suggestedSlotRef = useRef<MealSlot | undefined>(
    baseMeal?.mealSlotSuggested
  );
  suggestedSlotRef.current = baseMeal?.mealSlotSuggested;
  const prevScopeKeyRef = useRef(mealScopeKey);

  useEffect(() => {
    if (prevScopeKeyRef.current === mealScopeKey) return;
    prevScopeKeyRef.current = mealScopeKey;
    setSelectedSlot(suggestedSlotRef.current ?? suggestMealSlotByHour());
    setLoggedRecord(null);
  }, [mealScopeKey]);

  useEffect(() => {
    if (
      loggedRecord?.logId &&
      mealLogs &&
      !mealLogs.some((l) => l.id === loggedRecord.logId)
    ) {
      setLoggedRecord(null);
    }
  }, [loggedRecord, mealLogs]);

  const scaledMeal = useMemo(() => {
    if (!baseMeal) return null;
    return scaleMealAnalysis(baseMeal, portionMultiplier);
  }, [baseMeal, portionMultiplier]);

  if (!scaledMeal) return null;

  const dailyKcalLimit = getProfileDailyCalorieLimit(profile);
  const kcalPct = Math.round(
    (scaledMeal.totalCaloriesKcal / dailyKcalLimit) * 100
  );
  const currentCheckKey = `${mealScopeKey}:${profile.id}:${selectedSlot}:${portionMultiplier}`;
  const loggedStillExists = !loggedRecord
    ? false
    : loggedRecord.logId && mealLogs
    ? mealLogs.some((l) => l.id === loggedRecord.logId)
    : true;
  const isJustLogged = Boolean(
    loggedRecord && loggedRecord.key === currentCheckKey && loggedStillExists
  );

  const handleConfirmLog = async () => {
    if (logging) return;
    setLogging(true);
    try {
      const createdId = await onLogMeal({
        mealSlot: selectedSlot,
        scaledMeal,
        portionMultiplier,
      });
      setLoggedRecord({
        key: currentCheckKey,
        logId: typeof createdId === 'string' ? createdId : null,
      });
    } finally {
      setLogging(false);
    }
  };

  return (
    <section className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden">
      {/* 头部标题 + 置信度 */}
      <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-[17px] font-bold text-[var(--ink-primary)]">
            本餐热量与菜品营养拆解
          </h3>
          <p className="text-[12px] text-[var(--ink-secondary)] mt-0.5">
            按「{profile.name}」日参考热量{' '}
            <span className="font-mono tabular-num">{dailyKcalLimit} kcal</span>{' '}
            实时换算
          </p>
        </div>
        <span className="font-mono text-[11px] tabular-num text-[var(--ink-secondary)] shrink-0">
          {scaledMeal.items.length} 项食物 / 置信度{' '}
          {Math.round(scaledMeal.confidence * 100)}%
        </span>
      </div>

      {/* 份量倍率校准带 */}
      <div className="px-5 sm:px-6 py-3 bg-alabaster/70 border-b border-[var(--border-hairline)] flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-semibold text-[var(--ink-primary)] mr-1">
          实际食量校准
        </span>
        <div className="flex flex-wrap gap-1.5">
          {PORTION_OPTIONS.map((opt) => {
            const active = portionMultiplier === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChangePortionMultiplier(opt.value)}
                className={cn(
                  'px-2.5 py-1 rounded-[3px] border font-mono text-[12px] tabular-num transition-[background-color,color,border-color,transform] duration-150 enabled:active:scale-[0.96]',
                  active
                    ? 'bg-[#0B1210] text-[#F6F5F0] border-[#0B1210]'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 核心热量暗房板 + 右侧宏量供能光谱（平铺双栏，零三层套卡） */}
      <div className="grid grid-cols-1 md:grid-cols-12 border-b border-[var(--border-hairline)] divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
        {/* 左侧：暗房热量读数 */}
        <div className="md:col-span-5 bg-[#0B1210] text-[#F6F5F0] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-emeraldLab-500 font-medium">整餐估算热量</span>
            <span
              className={cn(
                'font-mono text-[11px] tabular-num px-2 py-0.5 rounded-[2px] border',
                kcalPct >= 45
                  ? 'border-[#C27803] bg-[#C27803]/20 text-[#FEF6E4]'
                  : 'border-emeraldLab-500/50 bg-emeraldLab-500/15 text-emeraldLab-100'
              )}
            >
              占全天 {kcalPct}%
            </span>
          </div>

          <div>
            <div className="flex items-baseline gap-1.5 font-mono tabular-num">
              <span className="text-[38px] font-semibold leading-none tracking-[-0.03em] text-[#F6F5F0]">
                {scaledMeal.totalCaloriesKcal}
              </span>
              <span className="text-[13px] text-[rgba(246,245,240,0.72)]">
                kcal
              </span>
            </div>
            <p className="mt-1.5 font-mono text-[11px] tabular-num text-[rgba(246,245,240,0.68)]">
              ≈ {scaledMeal.totalEnergyKj} kJ（日参考 {dailyKcalLimit} kcal）
            </p>
          </div>

          <div className="flex items-center gap-2 pt-3 border-t border-[rgba(246,245,240,0.14)] text-[12px] text-[rgba(246,245,240,0.82)]">
            <Activity className="h-3.5 w-3.5 text-emeraldLab-500 shrink-0" />
            <span>
              约合快走{' '}
              <strong className="font-mono tabular-num text-[#F6F5F0]">
                {scaledMeal.exerciseEquivalent.briskWalkMin}
              </strong>{' '}
              分钟，或慢跑{' '}
              <strong className="font-mono tabular-num text-[#F6F5F0]">
                {scaledMeal.exerciseEquivalent.joggingMin}
              </strong>{' '}
              分钟
            </span>
          </div>
        </div>

        {/* 右侧：宏量供能光谱 + 游离糖/钠/纤维三格 */}
        <div className="md:col-span-7 flex flex-col justify-between bg-[var(--bg-surface)]">
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
              <span className="font-semibold text-[var(--ink-primary)]">
                三大营养素供能比
              </span>
              <span className="font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                碳水 {scaledMeal.macroRatios.carbPct}% / 蛋白{' '}
                {scaledMeal.macroRatios.proteinPct}% / 脂肪{' '}
                {scaledMeal.macroRatios.fatPct}%
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-[2px] bg-ink-primary/10 flex">
              <div
                style={{ width: `${scaledMeal.macroRatios.carbPct}%` }}
                className="bg-risk-caution"
                title={`碳水供能 ${scaledMeal.macroRatios.carbPct}%`}
              />
              <div
                style={{ width: `${scaledMeal.macroRatios.proteinPct}%` }}
                className="bg-emeraldLab-600"
                title={`蛋白质供能 ${scaledMeal.macroRatios.proteinPct}%`}
              />
              <div
                style={{ width: `${scaledMeal.macroRatios.fatPct}%` }}
                className="bg-risk-danger"
                title={`脂肪供能 ${scaledMeal.macroRatios.fatPct}%`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[12px] text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 bg-risk-caution" aria-hidden="true" />
                碳水{' '}
                <strong className="font-mono tabular-num text-[var(--ink-primary)]">
                  {scaledMeal.totalCarbG}g
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 bg-emeraldLab-600" aria-hidden="true" />
                蛋白质{' '}
                <strong className="font-mono tabular-num text-[var(--ink-primary)]">
                  {scaledMeal.totalProteinG}g
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 bg-risk-danger" aria-hidden="true" />
                脂肪{' '}
                <strong className="font-mono tabular-num text-[var(--ink-primary)]">
                  {scaledMeal.totalFatG}g
                </strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 border-t border-[var(--border-hairline)] bg-alabaster/55 divide-x divide-[var(--border-hairline)]">
            <div className="px-4 py-3">
              <p className="text-[11px] text-[var(--ink-secondary)]">游离糖</p>
              <p className="mt-0.5 font-mono text-[15px] font-semibold tabular-num text-[var(--ink-primary)]">
                {scaledMeal.totalSugarG}
                <span className="text-[11px] font-normal text-[var(--ink-secondary)] ml-0.5">
                  g
                </span>
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[var(--ink-secondary)]">钠估算</p>
              <p
                className={cn(
                  'mt-0.5 font-mono text-[15px] font-semibold tabular-num',
                  scaledMeal.totalSodiumMg >= profile.dailyLimits.sodiumMg * 0.65
                    ? 'text-risk-danger'
                    : 'text-[var(--ink-primary)]'
                )}
              >
                {scaledMeal.totalSodiumMg}
                <span className="text-[11px] font-normal text-[var(--ink-secondary)] ml-0.5">
                  mg
                </span>
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[var(--ink-secondary)]">膳食纤维</p>
              <p className="mt-0.5 font-mono text-[15px] font-semibold tabular-num text-emeraldLab-700">
                {scaledMeal.totalFiberG}
                <span className="text-[11px] font-normal text-[var(--ink-secondary)] ml-0.5">
                  g
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 一键打卡记入今日饮食账本 */}
      <div className="px-5 sm:px-6 py-3.5 bg-emeraldLab-50/70 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-semibold text-[var(--ink-primary)] mr-1">
            记入餐次
          </span>
          {MEAL_SLOTS.map((slot) => (
            <button
              key={slot}
              type="button"
              aria-pressed={selectedSlot === slot}
              onClick={() => setSelectedSlot(slot)}
              className={cn(
                'px-2.5 py-1 rounded-[3px] border text-[12px] font-medium transition-colors duration-150',
                selectedSlot === slot
                  ? 'bg-[#0B1210] text-[#F6F5F0] border-[#0B1210]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-emeraldLab-600'
              )}
            >
              {MEAL_SLOT_META[slot].label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={logging}
          onClick={() => void handleConfirmLog()}
          className={cn(
            'shrink-0 inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-[4px] text-[13px] font-medium transition-[background-color,transform] duration-150 enabled:active:scale-[0.96] disabled:opacity-50',
            isJustLogged
              ? 'bg-emeraldLab-700 text-white hover:bg-emeraldLab-600'
              : 'bg-[#0B1210] text-[#F6F5F0] hover:bg-emeraldLab-700'
          )}
        >
          {isJustLogged ? (
            <>
              <Check className="h-4 w-4 shrink-0" />
              <span>
                已记入今日{MEAL_SLOT_META[selectedSlot].label}（再记一份）
              </span>
            </>
          ) : (
            <>
              <PlusCircle className="h-4 w-4 shrink-0 text-emeraldLab-500" />
              <span>
                打卡记入今日热量（+{scaledMeal.totalCaloriesKcal} kcal）
              </span>
            </>
          )}
        </button>
      </div>

      {/* 逐项菜品拆解台账（细线行列表，零套娃卡片） */}
      <div className="divide-y divide-[var(--border-hairline)]">
        {scaledMeal.items.map((item) => {
          const sharePct =
            scaledMeal.totalCaloriesKcal > 0
              ? Math.round(
                  (item.caloriesKcal / scaledMeal.totalCaloriesKcal) * 100
                )
              : 0;
          const giMeta =
            item.giLevel === 'high'
              ? { label: '高 GI', cls: 'bg-risk-dangerBg text-[#991B1B] border-risk-danger/35' }
              : item.giLevel === 'medium'
              ? { label: '中 GI', cls: 'bg-risk-cautionBg text-[#854D0E] border-risk-caution/35' }
              : item.giLevel === 'low'
              ? { label: '低 GI', cls: 'bg-risk-safeBg text-emeraldLab-900 border-risk-safe/35' }
              : null;

          return (
            <div
              key={item.id}
              className="px-5 sm:px-6 py-4 space-y-2.5 hover:bg-alabaster/45 transition-colors duration-150"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-[14px] font-bold text-[var(--ink-primary)]">
                    {item.name}
                  </span>
                  <span className="text-[12px] text-[var(--ink-secondary)]">
                    {item.portionLabel}
                  </span>
                  {item.cookingMethod && (
                    <span className="px-1.5 py-0.5 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] text-[var(--ink-secondary)]">
                      {item.cookingMethod}
                    </span>
                  )}
                  {giMeta && (
                    <span
                      className={cn(
                        'rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                        giMeta.cls
                      )}
                    >
                      {giMeta.label}
                    </span>
                  )}
                </div>

                <div className="font-mono tabular-num shrink-0">
                  <span className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    {item.caloriesKcal}
                  </span>
                  <span className="text-[11px] text-[var(--ink-secondary)] ml-0.5">
                    kcal
                  </span>
                  <span className="ml-1.5 text-[11px] text-[var(--ink-secondary)]">
                    ({sharePct}%)
                  </span>
                </div>
              </div>

              <div className="h-1 w-full bg-ink-primary/10 overflow-hidden">
                <div
                  className={cn(
                    'h-full w-full origin-left transition-transform duration-300 ease-out',
                    sharePct >= 45 ? 'bg-risk-caution' : 'bg-emeraldLab-600'
                  )}
                  style={{
                    transform: `scaleX(${Math.min(1, Math.max(0.04, sharePct / 100))})`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                <span>蛋白 {item.proteinG}g</span>
                <span>碳水 {item.carbG}g</span>
                <span>脂肪 {item.fatG}g</span>
                <span>糖 {item.sugarG}g</span>
                <span>钠 {item.sodiumMg}mg</span>
                {item.fiberG !== undefined && item.fiberG > 0 && (
                  <span className="text-emeraldLab-700">纤维 {item.fiberG}g</span>
                )}
              </div>

              {item.riskNote && (
                <p className="text-[12px] text-[var(--ink-secondary)] leading-[1.55]">
                  提示：{item.riskNote}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* 营养亮点与膳食注意点 */}
      {(scaledMeal.healthHighlights.length > 0 ||
        scaledMeal.dietaryWarnings.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 border-t border-[var(--border-hairline)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)]">
          {scaledMeal.healthHighlights.length > 0 && (
            <div className="p-4 sm:p-5 bg-risk-safeBg/55 space-y-1.5">
              <p className="text-[12px] font-bold text-emeraldLab-900">营养亮点</p>
              <ul className="space-y-1 text-[13px] text-[var(--ink-primary)] leading-[1.55]">
                {scaledMeal.healthHighlights.map((hl) => (
                  <li key={hl}>— {hl}</li>
                ))}
              </ul>
            </div>
          )}

          {scaledMeal.dietaryWarnings.length > 0 && (
            <div className="p-4 sm:p-5 bg-risk-cautionBg/65 space-y-1.5">
              <p className="text-[12px] font-bold text-[#854D0E]">膳食留意点</p>
              <ul className="space-y-1 text-[13px] text-[#6B4510] leading-[1.55]">
                {scaledMeal.dietaryWarnings.map((warn) => (
                  <li key={warn}>— {warn}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 诚实估算说明 */}
      <div className="px-5 sm:px-6 py-3 border-t border-[var(--border-hairline)] bg-alabaster/50 text-[11px] text-[var(--ink-secondary)] flex items-start gap-2 leading-[1.55]">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--ink-secondary)]" />
        <span>{scaledMeal.estimationNote}</span>
      </div>
    </section>
  );
}
