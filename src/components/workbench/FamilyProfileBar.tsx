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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emeraldLab-700 bg-emeraldLab-50 border border-emeraldLab-500/20 px-2 py-0.5 rounded-md">
              DIGITAL TWIN · 家庭数字孪生视角
            </span>
            <span className="text-[11px] text-[#5B6B65]">
              点击切换成员，下方结论 &lt;50ms 即时重算
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenDrawer}
          className="self-start md:self-auto inline-flex items-center gap-1.5 rounded-xl border border-black/12 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1916] hover:bg-alabaster transition-colors"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-emeraldLab-700" />
          <span>编辑档案 &amp; 家庭小药箱</span>
        </button>
      </div>

      {/* 成员切换选项卡 */}
      <div className="mt-4 flex flex-wrap gap-2.5">
        {profiles.map((profile) => {
          const isActive = profile.id === activeProfileId;
          return (
            <button
              key={profile.id}
              type="button"
              onClick={() => onSelectProfile(profile.id)}
              className={cn(
                'relative flex items-center gap-3 rounded-2xl px-4 py-2.5 text-left transition-all border',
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
              <span className="relative z-10 text-xl leading-none">
                {profile.avatarEmoji}
              </span>
              <div className="relative z-10 leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold">{profile.name}</span>
                  <span
                    className={cn(
                      'font-mono text-[10px] px-1.5 py-0.5 rounded',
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
                        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px]',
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
                        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px]',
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
          className="inline-flex items-center gap-1.5 rounded-2xl border border-dashed border-black/20 px-3.5 py-2.5 text-xs font-medium text-[#52625C] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors"
        >
          <Plus className="h-4 w-4" />
          <span>新增成员</span>
        </button>
      </div>

      {/* 当前成员摘要与在服小药箱快览 */}
      {activeProfile && (
        <div className="mt-4 pt-3.5 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[#465650]">
            <span className="font-semibold text-[#0F1916]">
              当前监控红线：
            </span>
            <span className="font-mono rounded-lg bg-alabaster px-2 py-0.5 border border-black/[0.06]">
              糖 ≤{activeProfile.dailyLimits.sugarGrams}g/日
            </span>
            <span className="font-mono rounded-lg bg-alabaster px-2 py-0.5 border border-black/[0.06]">
              钠 ≤{activeProfile.dailyLimits.sodiumMg}mg/日
            </span>
            {activeProfile.medications.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 text-amber-900 px-2.5 py-0.5 border border-amber-200/80 font-medium">
                <Pill className="h-3 w-3 text-amber-600" />
                小药箱联动：
                {activeProfile.medications.map((m) => m.brandName.split('（')[0]).join('、')}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
