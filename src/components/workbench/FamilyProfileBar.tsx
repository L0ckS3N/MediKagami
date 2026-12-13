'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Pill, Plus, ShieldAlert, SlidersHorizontal } from 'lucide-react';
import type { FamilyProfile } from '@/types/medilens';
import { cn } from '@/lib/utils';

interface FamilyProfileBarProps {
  profiles: FamilyProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onOpenDrawer: () => void;
}

export function FamilyProfileBar({
  profiles,
  activeProfileId,
  onSelectProfile,
  onOpenDrawer,
}: FamilyProfileBarProps) {
  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0];

  return (
    <div className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-strong)]">
      {/* 顶行：标题 + 管理入口 */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[var(--border-hairline)]">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
          <h1 className="font-serif text-[16px] font-bold text-[var(--ink-primary)]">
            人群健康档案
          </h1>
          <span className="text-[12px] text-[var(--ink-secondary)]">
            切换人群视角即时按对应健康指标与常备药箱重算结论
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenDrawer}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[12px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-[border-color,color,transform] duration-150 shrink-0 enabled:active:scale-[0.96]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" strokeWidth={1.75} />
          <span>管理档案与药箱</span>
        </button>
      </div>

      {/* 成员选择条（移动端统一竖排全宽，桌面端横向细线分栏） */}
      <div
        role="tablist"
        aria-label="人群档案切换"
        className="flex flex-col sm:flex-row sm:flex-wrap items-stretch border-b border-[var(--border-hairline)]"
      >
        {profiles.map((profile, idx) => {
          const isActive = profile.id === activeProfileId;
          const indexCode = String(idx + 1).padStart(2, '0');
          return (
            <button
              key={profile.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectProfile(profile.id)}
              className={cn(
                'relative flex items-center gap-3 px-4 py-3 text-left border-b sm:border-b-0 sm:border-r border-[var(--border-hairline)] transition-colors duration-150 sm:min-w-[200px] sm:flex-initial',
                isActive
                  ? 'bg-[#0B1210] text-[#F6F5F0]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]'
              )}
            >
              {/* 编号与年龄印章盒 */}
              <div
                className={cn(
                  'flex flex-col items-center justify-center h-10 w-10 shrink-0 rounded-[3px] border font-mono tabular-num',
                  isActive
                    ? 'bg-[#101C18] border-emeraldLab-500/60 text-emeraldLab-500'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--ink-primary)]'
                )}
              >
                <span className="text-[13px] font-bold leading-none">
                  {profile.age}
                </span>
                <span
                  className={cn(
                    'text-[9px] leading-none mt-0.5',
                    isActive ? 'text-[#F6F5F0]/65' : 'text-[var(--ink-secondary)]'
                  )}
                >
                  岁
                </span>
              </div>

              <div className="min-w-0 leading-tight">
                <div className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      'font-mono text-[11px] tabular-num',
                      isActive ? 'text-emeraldLab-500' : 'text-[var(--ink-secondary)]'
                    )}
                  >
                    {indexCode}
                  </span>
                  <span className="text-[14px] font-semibold truncate">
                    {profile.name}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={cn(
                      'truncate max-w-[140px]',
                      isActive ? 'text-[#F6F5F0]/75' : 'text-[var(--ink-secondary)]'
                    )}
                  >
                    {profile.conditions.slice(0, 2).join('、') || '常规健康'}
                  </span>

                  {profile.medications.length > 0 && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 font-mono tabular-num text-[10px] px-1.5 py-0.5 rounded-[2px] border shrink-0',
                        isActive
                          ? 'border-[#C27803]/70 bg-[#C27803]/20 text-[#FEF6E4]'
                          : 'border-risk-caution/40 bg-risk-cautionBg text-[#854D0E]'
                      )}
                    >
                      <Pill className="h-2.5 w-2.5 shrink-0" />
                      {profile.medications.length}药
                    </span>
                  )}

                  {profile.allergens.length > 0 && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 font-mono tabular-num text-[10px] px-1.5 py-0.5 rounded-[2px] border shrink-0',
                        isActive
                          ? 'border-[#D92D20]/80 bg-[#D92D20]/25 text-[#FEECEB]'
                          : 'border-risk-danger/40 bg-risk-dangerBg text-[#991B1B]'
                      )}
                    >
                      <ShieldAlert className="h-2.5 w-2.5 shrink-0" />
                      {profile.allergens.length}过敏
                    </span>
                  )}
                </div>
              </div>

              {isActive && (
                <motion.span
                  layoutId="activeFamilyRule"
                  transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-0 h-[3px] bg-prism-bar-dark"
                />
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenDrawer}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-3 text-[13px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-emeraldLab-700 transition-colors duration-150 shrink-0"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>新增档案</span>
        </button>
      </div>

      {/* 当前成员红线快览条（以竖向细线分隔，零中点拼接） */}
      {activeProfile && (
        <div className="px-4 sm:px-5 py-2.5 bg-[var(--bg-canvas)]/70 flex flex-wrap items-center gap-y-2 text-[12px] text-[var(--ink-secondary)]">
          <span className="font-semibold text-[var(--ink-primary)] mr-3">
            当前红线参考
          </span>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-baseline gap-1.5">
              <span>每日游离糖上限</span>
              <strong className="font-mono tabular-num font-semibold text-[var(--ink-primary)]">
                {activeProfile.dailyLimits.sugarGrams}g
              </strong>
            </span>

            <span
              aria-hidden="true"
              className="hidden sm:inline-block h-3 w-px bg-[var(--border-hairline)]"
            />

            <span className="inline-flex items-baseline gap-1.5">
              <span>每日钠上限</span>
              <strong className="font-mono tabular-num font-semibold text-[var(--ink-primary)]">
                {activeProfile.dailyLimits.sodiumMg}mg
              </strong>
            </span>

            {activeProfile.medications.length > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="hidden sm:inline-block h-3 w-px bg-[var(--border-hairline)]"
                />
                <span className="inline-flex items-center gap-1.5 text-[#854D0E] font-medium">
                  <Pill className="h-3.5 w-3.5 text-risk-caution shrink-0" strokeWidth={1.75} />
                  <span>
                    在服药箱：
                    {activeProfile.medications
                      .map((m) => m.brandName.split('（')[0])
                      .join('、')}
                  </span>
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
