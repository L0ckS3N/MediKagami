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
    <div className="rounded-[24px] bg-ivory border border-black/10 p-4 sm:p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-[#0F1916]">家庭成员</h2>
          <span className="text-xs text-[#5B6B65]">
            切换成员后将按其档案与在服药实时更新结论
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenDrawer}
          className="inline-flex items-center gap-1.5 rounded-xl border border-black/12 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1916] hover:bg-alabaster transition-colors shrink-0"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" />
          <span>管理档案与药箱</span>
        </button>
      </div>

      {/* 成员切换列表 */}
      <div className="mt-3.5 grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5">
        {profiles.map((profile) => {
          const isActive = profile.id === activeProfileId;
          return (
            <button
              key={profile.id}
              type="button"
              onClick={() => onSelectProfile(profile.id)}
              className={cn(
                'relative flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-all border min-w-0',
                isActive
                  ? 'border-[#0F1916] text-white shadow-md'
                  : 'bg-alabaster/80 border-black/[0.08] text-[#1D2B26] hover:bg-white hover:border-black/20'
              )}
            >
              {isActive && (
                <motion.div
                  layoutId="activeFamilyPill"
                  transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  className="absolute inset-0 rounded-2xl bg-[#0F1916]"
                />
              )}
              <span className="relative z-10 text-xl leading-none shrink-0">
                {profile.avatarEmoji}
              </span>
              <div className="relative z-10 leading-tight min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-semibold">{profile.name}</span>
                  <span
                    className={cn(
                      'font-mono text-[10px] px-1.5 py-0.5 rounded shrink-0',
                      isActive
                        ? 'bg-white/15 text-emerald-300'
                        : 'bg-black/[0.06] text-[#5B6B65]'
                    )}
                  >
                    {profile.age}岁
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className={isActive ? 'text-white/75' : 'text-[#5B6B65]'}>
                    {profile.conditions.slice(0, 2).join(' · ') || '常规健康'}
                  </span>
                  {profile.medications.length > 0 && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] shrink-0',
                        isActive
                          ? 'bg-amber-400/20 text-amber-200 border border-amber-300/30'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      )}
                    >
                      <Pill className="h-2.5 w-2.5" />
                      在服 {profile.medications.length} 药
                    </span>
                  )}
                  {profile.allergens.length > 0 && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] shrink-0',
                        isActive
                          ? 'bg-rose-500/25 text-rose-200 border border-rose-400/35'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      )}
                    >
                      <ShieldAlert className="h-2.5 w-2.5" />
                      过敏原 {profile.allergens.length}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenDrawer}
          className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-dashed border-black/20 px-3.5 py-2.5 text-xs font-medium text-[#52625C] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>新增成员</span>
        </button>
      </div>

      {/* 当前成员红线快览 */}
      {activeProfile && (
        <div className="mt-3.5 pt-3 border-t border-black/[0.06] flex flex-wrap items-center gap-2 text-xs text-[#465650]">
          <span className="font-semibold text-[#0F1916]">每日参考上限：</span>
          <span className="font-mono rounded-lg bg-alabaster px-2 py-0.5 border border-black/[0.06]">
            糖 ≤{activeProfile.dailyLimits.sugarGrams}g
          </span>
          <span className="font-mono rounded-lg bg-alabaster px-2 py-0.5 border border-black/[0.06]">
            钠 ≤{activeProfile.dailyLimits.sodiumMg}mg
          </span>
          {activeProfile.medications.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 text-amber-900 px-2.5 py-0.5 border border-amber-200/80 font-medium break-all sm:break-normal">
              <Pill className="h-3 w-3 text-amber-600 shrink-0" />
              <span>
                在服：
                {activeProfile.medications
                  .map((m) => m.brandName.split('（')[0])
                  .join('、')}
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
