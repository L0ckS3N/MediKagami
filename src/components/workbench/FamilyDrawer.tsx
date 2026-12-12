'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Cloud, Lock, Pill, Plus, Trash2, UserPlus, X } from 'lucide-react';
import type { ActiveMedication, FamilyProfile } from '@/types/medilens';
import { useMediLensStore } from '@/store/useMediLensStore';
import { cn } from '@/lib/utils';

interface FamilyDrawerProps {
  open: boolean;
  onClose: () => void;
}

const QUICK_MED_PRESETS: Array<Omit<ActiveMedication, 'id'>> = [
  {
    brandName: '苯磺酸氨氯地平片（络活喜）',
    activeIngredients: ['氨氯地平'],
    dosageNote: '5mg / 每日1次',
    scheduleHint: '严禁同食西柚汁',
  },
  {
    brandName: '头孢克肟分散片',
    activeIngredients: ['头孢菌素类'],
    dosageNote: '100mg / 每日2次',
    scheduleHint: '停药7日内禁酒及含醇零食',
  },
  {
    brandName: '阿司匹林肠溶片',
    activeIngredients: ['阿司匹林'],
    dosageNote: '100mg / 每日1次',
    scheduleHint: '避免联用布洛芬与酒精',
  },
  {
    brandName: '999 感冒灵颗粒',
    activeIngredients: ['对乙酰氨基酚', '马来酸氯苯那敏'],
    dosageNote: '1袋 / 每日3次',
    scheduleHint: '切勿与泰诺/感康等叠加',
  },
  {
    brandName: '布洛芬缓释胶囊（芬必得）',
    activeIngredients: ['布洛芬'],
    dosageNote: '300mg / 每日2次',
    scheduleHint: '餐后服用，避开阿司匹林',
  },
];

const CONDITION_OPTIONS = [
  '高血压',
  '2型糖尿病',
  '控糖减脂',
  '痛风',
  '高血脂',
  '儿童',
  '孕妇',
  '过敏体质',
];

const ALLERGEN_OPTIONS = ['花生蛋白', '食用酒精', '牛奶', '坚果', '海鲜'];

export function FamilyDrawer({ open, onClose }: FamilyDrawerProps) {
  const {
    user,
    openAuthModal,
    profiles,
    activeProfileId,
    setActiveProfileId,
    upsertProfile,
    removeProfile,
    addMedicationToProfile,
    removeMedicationFromProfile,
  } = useMediLensStore();

  const [newName, setNewName] = useState('');
  const [newAge, setNewAge] = useState('35');
  const [customMedName, setCustomMedName] = useState('');
  const [customMedActive, setCustomMedActive] = useState('');

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const toggleCondition = async (cond: string) => {
    if (!activeProfile) return;
    const exists = activeProfile.conditions.includes(cond);
    const nextConditions = exists
      ? activeProfile.conditions.filter((c) => c !== cond)
      : [...activeProfile.conditions, cond];
    await upsertProfile({ ...activeProfile, conditions: nextConditions });
  };

  const toggleAllergen = async (allergen: string) => {
    if (!activeProfile) return;
    const exists = activeProfile.allergens.includes(allergen);
    const nextAllergens = exists
      ? activeProfile.allergens.filter((a) => a !== allergen)
      : [...activeProfile.allergens, allergen];
    await upsertProfile({ ...activeProfile, allergens: nextAllergens });
  };

  const handleQuickAddMed = async (preset: Omit<ActiveMedication, 'id'>) => {
    if (!activeProfile) return;
    if (activeProfile.medications.some((m) => m.brandName === preset.brandName)) {
      return;
    }
    await addMedicationToProfile(activeProfile.id, {
      ...preset,
      id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
  };

  const handleAddCustomMed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile || !customMedName.trim()) return;
    const actives = (customMedActive.trim() || customMedName.trim())
      .split(/[、,，\s]+/)
      .filter(Boolean);
    await addMedicationToProfile(activeProfile.id, {
      id: `med-${Date.now()}`,
      brandName: customMedName.trim(),
      activeIngredients: actives,
      dosageNote: '按说明书服用',
      scheduleHint: '已加入家庭药箱自动核对',
    });
    setCustomMedName('');
    setCustomMedActive('');
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const ageNum = Math.max(1, Math.min(110, Number(newAge) || 30));
    const created: FamilyProfile = {
      id: `profile-${Date.now()}`,
      name: newName.trim(),
      roleLabel: ageNum >= 60 ? '长辈成员' : ageNum <= 12 ? '儿童成员' : '家庭成员',
      age: ageNum,
      avatarEmoji: ageNum >= 60 ? '👵' : ageNum <= 12 ? '🧒' : '🧑',
      accentColor: '#0D7A5A',
      conditions: ageNum <= 12 ? ['儿童'] : [],
      allergens: [],
      medications: [],
      dailyLimits: {
        sugarGrams: ageNum <= 12 ? 15 : 25,
        sodiumMg: ageNum >= 60 ? 1500 : 2000,
        fatGrams: 50,
        energyKj: 7500,
      },
      summaryNote: '家庭成员健康档案',
    };
    await upsertProfile(created);
    setActiveProfileId(created.id);
    setNewName('');
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[75] flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="relative z-10 w-full max-w-lg bg-ivory h-full overflow-y-auto shadow-2xl border-l border-black/10 p-5 sm:p-6 flex flex-col gap-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-black/10">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs text-emeraldLab-700 font-medium">
                  {user ? (
                    <>
                      <Cloud className="h-3.5 w-3.5 shrink-0" />
                      <span>已同步至账号「{user.displayName}」（原图仍仅留本机）</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      <span>当前仅存本机</span>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          openAuthModal('登录后即可将家庭健康档案与常备药箱云端多端同步。');
                        }}
                        className="ml-1 underline font-semibold hover:text-emeraldLab-900"
                      >
                        登录云同步
                      </button>
                    </>
                  )}
                </div>
                <h3 className="mt-1 text-lg sm:text-xl font-bold text-[#0F1916]">
                  家庭档案与常备药箱
                </h3>
              </div>
              <button
                type="button"
                aria-label="关闭档案管理"
                onClick={onClose}
                className="rounded-xl p-2 hover:bg-black/5 text-[#52625C] shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 选择成员 */}
            <div className="flex flex-wrap gap-2">
              {profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveProfileId(p.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium border transition-colors',
                    p.id === activeProfile?.id
                      ? 'bg-[#0F1916] text-white border-[#0F1916]'
                      : 'bg-white text-[#2E3C37] border-black/10 hover:bg-alabaster'
                  )}
                >
                  <span>{p.avatarEmoji}</span>
                  <span>{p.name}</span>
                </button>
              ))}
            </div>

            {activeProfile && (
              <>
                {/* 慢病与健康标签 */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[#0F1916]">
                      健康状况（{activeProfile.name}）
                    </h4>
                    {profiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void removeProfile(activeProfile.id)}
                        className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline shrink-0"
                      >
                        <Trash2 className="h-3 w-3" />
                        删除成员
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {CONDITION_OPTIONS.map((c) => {
                      const active = activeProfile.conditions.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => void toggleCondition(c)}
                          className={cn(
                            'rounded-xl px-3 py-1.5 text-xs font-medium border transition-all',
                            active
                              ? 'bg-emeraldLab-600 text-white border-emeraldLab-600'
                              : 'bg-white text-[#465650] border-black/10 hover:border-black/25'
                          )}
                        >
                          {active ? '✓ ' : '+ '}
                          {c}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 过敏原 */}
                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold text-[#0F1916]">
                    过敏原禁忌
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {ALLERGEN_OPTIONS.map((al) => {
                      const active = activeProfile.allergens.includes(al);
                      return (
                        <button
                          key={al}
                          type="button"
                          onClick={() => void toggleAllergen(al)}
                          className={cn(
                            'rounded-xl px-3 py-1.5 text-xs font-medium border transition-all',
                            active
                              ? 'bg-[#D92D20] text-white border-[#D92D20]'
                              : 'bg-white text-[#465650] border-black/10 hover:border-rose-300'
                          )}
                        >
                          {active ? '✕ ' : '+ '}
                          {al}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 常备药箱 */}
                <div className="rounded-2xl bg-amber-50/70 border border-amber-200/90 p-4 space-y-3.5">
                  <div className="flex items-center gap-2">
                    <Pill className="h-4 w-4 text-amber-700 shrink-0" />
                    <h4 className="text-sm font-bold text-[#0F1916]">
                      常备药箱（当前在服药物）
                    </h4>
                  </div>
                  <p className="text-xs text-[#5E4A24] leading-relaxed">
                    添加后，在检测食品或新购药品时会自动比对是否存在药物或食药冲突。
                  </p>

                  {activeProfile.medications.length === 0 ? (
                    <p className="rounded-xl bg-white/80 px-3 py-2.5 text-xs text-[#667771] border border-dashed border-amber-300">
                      当前暂无在服药，可点击下方快速添加或手动输入。
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeProfile.medications.map((med) => (
                        <div
                          key={med.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5 border border-amber-200/80"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F1916] break-words">
                              {med.brandName}
                            </p>
                            <p className="text-[11px] text-[#5B6B65]">
                              主要成分：{med.activeIngredients.join('、')} · {med.dosageNote}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void removeMedicationFromProfile(activeProfile.id, med.id)
                            }
                            className="shrink-0 rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                            title="移出药箱"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 常用药快速添加 */}
                  <div className="pt-1">
                    <p className="text-[11px] font-medium text-[#5E4A24] mb-1.5">
                      快速添加常用药：
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_MED_PRESETS.map((preset) => (
                        <button
                          key={preset.brandName}
                          type="button"
                          onClick={() => void handleQuickAddMed(preset)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-amber-300/80 px-2.5 py-1 text-[11px] font-medium text-[#4A3512] hover:bg-amber-100/70 transition-colors"
                        >
                          <Plus className="h-3 w-3 shrink-0" />
                          {preset.brandName.split('（')[0]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 手动添加药物 */}
                  <form
                    onSubmit={handleAddCustomMed}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1"
                  >
                    <input
                      type="text"
                      placeholder="药品名称（如：布洛芬）"
                      value={customMedName}
                      onChange={(e) => setCustomMedName(e.target.value)}
                      className="sm:col-span-5 rounded-xl border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-emeraldLab-600"
                    />
                    <input
                      type="text"
                      placeholder="有效成分（可选）"
                      value={customMedActive}
                      onChange={(e) => setCustomMedActive(e.target.value)}
                      className="sm:col-span-5 rounded-xl border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-emeraldLab-600"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-2 rounded-xl bg-[#0F1916] text-white text-xs font-semibold py-2 hover:bg-emeraldLab-700"
                    >
                      添加
                    </button>
                  </form>
                </div>
              </>
            )}

            {/* 新增家庭成员 */}
            <form
              onSubmit={handleCreateProfile}
              className="rounded-2xl bg-alabaster border border-black/10 p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F1916]">
                <UserPlus className="h-4 w-4 text-emeraldLab-700 shrink-0" />
                <span>新增家庭成员</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  placeholder="称呼（如：妈妈 / 爸爸）"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="sm:col-span-6 rounded-xl border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-emeraldLab-600"
                />
                <input
                  type="number"
                  min={1}
                  max={110}
                  placeholder="年龄"
                  value={newAge}
                  onChange={(e) => setNewAge(e.target.value)}
                  className="sm:col-span-3 rounded-xl border border-black/15 bg-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-emeraldLab-600"
                />
                <button
                  type="submit"
                  className="sm:col-span-3 rounded-xl bg-emeraldLab-700 text-white text-xs font-semibold py-2 hover:bg-emeraldLab-600"
                >
                  创建
                </button>
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
