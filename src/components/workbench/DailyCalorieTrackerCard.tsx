'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cloud,
  HardDrive,
  Trash2,
} from 'lucide-react';
import {
  getLocalDateKey,
  getProfileDailyCalorieLimit,
  MEAL_SLOT_META,
  round1,
} from '@/lib/meal-engine';
import { cn, getRiskMeta } from '@/lib/utils';
import type {
  DailyMealLogEntry,
  FamilyProfile,
  MealSlot,
} from '@/types/medilens';

interface DailyCalorieTrackerCardProps {
  profile: FamilyProfile;
  mealLogs: DailyMealLogEntry[];
  isLoggedIn: boolean;
  onDeleteLog: (id: string) => Promise<void>;
}

const ORDERED_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export function DailyCalorieTrackerCard({
  profile,
  mealLogs,
  isLoggedIn,
  onDeleteLog,
}: DailyCalorieTrackerCardProps) {
  const todayKey = getLocalDateKey();
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [activeSlotFilter, setActiveSlotFilter] = useState<MealSlot | 'all'>('all');
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDeleteLogId(null);
  }, [profile.id, activeSlotFilter]);

  const todayLogs = useMemo(
    () =>
      mealLogs
        .filter(
          (entry) =>
            entry.dateKey === todayKey && entry.profileId === profile.id
        )
        .sort((a, b) => b.createdAt - a.createdAt),
    [mealLogs, todayKey, profile.id]
  );

  const totals = useMemo(() => {
    const slotCalories: Record<MealSlot, number> = {
      breakfast: 0,
      lunch: 0,
      dinner: 0,
      snack: 0,
    };
    let caloriesKcal = 0;
    let proteinG = 0;
    let fatG = 0;
    let carbG = 0;
    let sugarG = 0;
    let sodiumMg = 0;
    let fiberG = 0;

    for (const log of todayLogs) {
      caloriesKcal += log.caloriesKcal;
      proteinG += log.proteinG;
      fatG += log.fatG;
      carbG += log.carbG;
      sugarG += log.sugarG;
      sodiumMg += log.sodiumMg;
      fiberG += log.fiberG || 0;
      slotCalories[log.mealSlot] += log.caloriesKcal;
    }

    return {
      caloriesKcal: Math.round(caloriesKcal),
      proteinG: round1(proteinG),
      fatG: round1(fatG),
      carbG: round1(carbG),
      sugarG: round1(sugarG),
      sodiumMg: Math.round(sodiumMg),
      fiberG: round1(fiberG),
      slotCalories,
    };
  }, [todayLogs]);

  const dailyKcalLimit = getProfileDailyCalorieLimit(profile);
  const kcalPct = Math.round((totals.caloriesKcal / dailyKcalLimit) * 100);
  const remainingKcal = dailyKcalLimit - totals.caloriesKcal;
  const recommendedProteinG = Math.max(
    40,
    Math.round((dailyKcalLimit * 0.16) / 4)
  );

  const visibleLogs =
    activeSlotFilter === 'all'
      ? todayLogs
      : todayLogs.filter((l) => l.mealSlot === activeSlotFilter);

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
  };

  const nutrientBars = [
    {
      label: '蛋白质',
      value: totals.proteinG,
      limit: recommendedProteinG,
      unit: 'g',
      pct: Math.round((totals.proteinG / recommendedProteinG) * 100),
      barColor: 'bg-emeraldLab-600',
      isTargetGoal: true,
    },
    {
      label: '总脂肪',
      value: totals.fatG,
      limit: profile.dailyLimits.fatGrams,
      unit: 'g',
      pct: Math.round((totals.fatG / profile.dailyLimits.fatGrams) * 100),
      barColor:
        totals.fatG > profile.dailyLimits.fatGrams
          ? 'bg-risk-danger'
          : 'bg-risk-caution',
      isTargetGoal: false,
    },
    {
      label: '游离糖',
      value: totals.sugarG,
      limit: profile.dailyLimits.sugarGrams,
      unit: 'g',
      pct: Math.round((totals.sugarG / profile.dailyLimits.sugarGrams) * 100),
      barColor:
        totals.sugarG > profile.dailyLimits.sugarGrams
          ? 'bg-risk-danger'
          : 'bg-risk-caution',
      isTargetGoal: false,
    },
    {
      label: '钠累计',
      value: totals.sodiumMg,
      limit: profile.dailyLimits.sodiumMg,
      unit: 'mg',
      pct: Math.round((totals.sodiumMg / profile.dailyLimits.sodiumMg) * 100),
      barColor:
        totals.sodiumMg > profile.dailyLimits.sodiumMg
          ? 'bg-risk-danger'
          : 'bg-emeraldLab-600',
      isTargetGoal: false,
    },
  ];

  return (
    <section className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden">
      {/* 顶行：日期与同步状态 */}
      <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-serif text-[17px] font-bold text-[var(--ink-primary)]">
            今日饮食热量账本
          </h3>
          <p className="text-[12px] text-[var(--ink-secondary)] mt-0.5">
            <span className="font-mono tabular-num">{todayKey}</span>
            <span className="mx-2 text-[var(--border-strong)]">|</span>
            <span>人群：{profile.name}</span>
            <span className="mx-2 text-[var(--border-strong)]">|</span>
            <span>已记 {todayLogs.length} 餐</span>
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-secondary)] shrink-0">
          {isLoggedIn ? (
            <>
              <Cloud className="h-3.5 w-3.5 text-emeraldLab-700" />
              <span>云端同步</span>
            </>
          ) : (
            <>
              <HardDrive className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
              <span>本机记录</span>
            </>
          )}
        </span>
      </div>

      {/* 主热量进度带（平铺，零三层嵌套） */}
      <div className="px-5 sm:px-6 py-4 bg-[var(--bg-canvas)]/55 border-b border-[var(--border-hairline)] space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[12px] text-[var(--ink-secondary)]">
              今日累计摄入热量
            </p>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-num">
              <span className="text-[32px] font-semibold leading-none text-[var(--ink-primary)]">
                {totals.caloriesKcal}
              </span>
              <span className="text-[13px] text-[var(--ink-secondary)]">
                / {dailyKcalLimit} kcal ({kcalPct}%)
              </span>
            </div>
          </div>

          <span
            className={cn(
              'px-2.5 py-1 rounded-[3px] border font-mono text-[12px] tabular-num font-semibold',
              remainingKcal >= 0
                ? 'bg-risk-safeBg text-emeraldLab-900 border-risk-safe/35'
                : 'bg-risk-dangerBg text-[#991B1B] border-risk-danger/45'
            )}
          >
            {remainingKcal >= 0
              ? `余量 ${remainingKcal} kcal`
              : `已超 ${Math.abs(remainingKcal)} kcal`}
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[var(--ink-primary)]/10">
          <div
            className={cn(
              'h-full w-full origin-left transition-transform duration-300 ease-out',
              kcalPct > 100
                ? 'bg-risk-danger'
                : kcalPct >= 85
                ? 'bg-risk-caution'
                : 'bg-emeraldLab-600'
            )}
            style={{
              transform: `scaleX(${Math.min(1, Math.max(0, kcalPct / 100))})`,
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ink-secondary)]">
          <span>
            累计碳水{' '}
            <strong className="font-mono tabular-num text-[var(--ink-primary)]">
              {totals.carbG}g
            </strong>
            <span className="mx-2 text-[var(--border-strong)]">|</span>
            膳食纤维{' '}
            <strong className="font-mono tabular-num text-emeraldLab-700">
              {totals.fiberG}g
            </strong>
          </span>
          <span className="text-[11px]">切换顶部人群自动切至对应账本</span>
        </div>
      </div>

      {/* 四大营养素进度格（单层细线四列） */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-[var(--border-hairline)] divide-x divide-y sm:divide-y-0 divide-[var(--border-hairline)]">
        {nutrientBars.map((bar) => (
          <div key={bar.label} className="px-4 py-3 space-y-1.5 min-w-0">
            <div className="flex items-baseline justify-between text-[11px]">
              <span className="text-[var(--ink-secondary)]">{bar.label}</span>
              <span
                className={cn(
                  'font-mono tabular-num font-semibold',
                  !bar.isTargetGoal && bar.pct >= 100
                    ? 'text-risk-danger'
                    : 'text-[var(--ink-primary)]'
                )}
              >
                {bar.pct}%
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden bg-[var(--ink-primary)]/10">
              <div
                className={cn(
                  'h-full w-full origin-left transition-transform duration-300 ease-out',
                  bar.barColor
                )}
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, bar.pct / 100))})`,
                }}
              />
            </div>
            <p className="font-mono text-[10px] tabular-num text-[var(--ink-secondary)] truncate">
              {bar.value}
              {bar.unit} / {bar.limit}
              {bar.unit}
            </p>
          </div>
        ))}
      </div>

      {/* 四餐分时筛选条 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-[var(--border-hairline)] divide-x divide-y sm:divide-y-0 divide-[var(--border-hairline)]">
        {ORDERED_SLOTS.map((slot) => {
          const kcal = totals.slotCalories[slot];
          const isActive = activeSlotFilter === slot;
          return (
            <button
              key={slot}
              type="button"
              aria-pressed={isActive}
              onClick={() =>
                setActiveSlotFilter((prev) => (prev === slot ? 'all' : slot))
              }
              className={cn(
                'focus-ring-inset focus-visible:z-10 relative overflow-hidden px-4 py-2.5 text-left transition-colors duration-150',
                isActive
                  ? 'bg-[#0B1210] text-[#F6F5F0] focus-ring-on-dark'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]'
              )}
            >
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[12px] font-semibold">
                  {MEAL_SLOT_META[slot].label}
                </span>
                <span
                  className={cn(
                    'font-mono text-[12px] tabular-num font-semibold',
                    isActive
                      ? 'text-[#FBBF24]'
                      : kcal > 0
                      ? 'text-emeraldLab-700'
                      : 'text-[var(--ink-secondary)]'
                  )}
                >
                  {kcal > 0 ? `${kcal}` : '--'}
                </span>
              </div>
              <p
                className={cn(
                  'mt-0.5 text-[10px] truncate',
                  isActive ? 'text-[#F6F5F0]/70' : 'text-[var(--ink-secondary)]'
                )}
              >
                {kcal > 0 ? 'kcal 点击筛选' : MEAL_SLOT_META[slot].targetPctHint}
              </p>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 今日已打卡餐次明细 */}
      {todayLogs.length === 0 ? (
        <div className="px-5 py-5 text-center space-y-1 bg-[var(--bg-canvas)]/35">
          <p className="text-[13px] font-medium text-[var(--ink-primary)]">
            「{profile.name}」今日尚无饮食打卡记录
          </p>
          <p className="text-[12px] text-[var(--ink-secondary)]">
            上传餐盘照片、输入菜名或选择餐食样本后，点击「打卡记入今日热量」即可实时累计
          </p>
        </div>
      ) : (
        <div>
          <div className="px-5 py-2.5 bg-[var(--bg-canvas)]/55 border-b border-[var(--border-hairline)] flex items-center justify-between text-[12px]">
            <span className="font-semibold text-[var(--ink-primary)]">
              今日打卡明细（{visibleLogs.length} 条）
            </span>
            {activeSlotFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setActiveSlotFilter('all')}
                className="text-[12px] font-medium text-emeraldLab-700 underline underline-offset-2"
              >
                显示全部餐次
              </button>
            )}
          </div>

          <div className="divide-y divide-[var(--border-hairline)] max-h-72 overflow-y-auto">
            {visibleLogs.map((log) => {
              const isExpanded = expandedLogId === log.id;
              const riskMeta = getRiskMeta(log.overallRisk);
              return (
                <div key={log.id} className="px-5 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      {log.thumbnailDataUrl && (
                        <img
                          src={log.thumbnailDataUrl}
                          alt={log.title}
                          className="h-9 w-9 rounded-[3px] object-cover outline outline-1 -outline-offset-1 outline-black/10 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-[2px] bg-[#0B1210] px-1.5 py-0.5 text-[10px] font-semibold text-emeraldLab-500 shrink-0">
                            {MEAL_SLOT_META[log.mealSlot].label}
                          </span>
                          <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                            {log.title}
                          </span>
                          {log.portionMultiplier !== 1 && (
                            <span className="rounded-[2px] border border-[var(--border-hairline)] px-1 py-0.5 font-mono text-[10px] tabular-num text-[var(--ink-secondary)]">
                              {log.portionMultiplier}×
                            </span>
                          )}
                          <span
                            className={cn(
                              'rounded-[2px] px-1.5 py-0.5 text-[10px] font-semibold',
                              riskMeta.colorBg,
                              riskMeta.colorText
                            )}
                          >
                            {riskMeta.shortLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                          {formatTime(log.createdAt)} 蛋白 {log.proteinG}g / 碳水{' '}
                          {log.carbG}g / 脂肪 {log.fatG}g / 钠 {log.sodiumMg}mg
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[14px] font-semibold tabular-num text-[var(--ink-primary)]">
                        +{log.caloriesKcal}
                        <span className="text-[10px] font-normal text-[var(--ink-secondary)] ml-0.5">
                          kcal
                        </span>
                      </span>
                      {log.items.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedLogId((prev) =>
                              prev === log.id ? null : log.id
                            )
                          }
                          aria-expanded={isExpanded}
                          aria-label="展开或收起菜品拆解明细"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      )}
                      {confirmDeleteLogId === log.id ? (
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteLogId(null);
                              void onDeleteLog(log.id);
                            }}
                            aria-label={`确认删除 ${log.title}`}
                            className="inline-flex items-center h-7 px-2 rounded-[3px] bg-risk-danger text-[11px] font-semibold text-white hover:bg-[#B42318] transition-colors duration-150"
                          >
                            确认
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLogId(null)}
                            aria-label="取消删除打卡"
                            className="inline-flex items-center h-7 px-1.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteLogId(log.id)}
                          aria-label={`删除饮食打卡 ${log.title}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] hover:bg-risk-dangerBg hover:text-risk-danger transition-colors duration-150"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && log.items.length > 0 && (
                    <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
                      {log.items.map((dish) => (
                        <div
                          key={dish.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[12px] py-1"
                        >
                          <span className="text-[var(--ink-primary)]">
                            {dish.name}
                            <span className="text-[var(--ink-secondary)] ml-1.5">
                              ({dish.portionLabel})
                            </span>
                          </span>
                          <span className="font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                            <strong className="text-[var(--ink-primary)]">
                              {dish.caloriesKcal} kcal
                            </strong>{' '}
                            蛋 {dish.proteinG}g / 碳 {dish.carbG}g / 脂 {dish.fatG}g
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
