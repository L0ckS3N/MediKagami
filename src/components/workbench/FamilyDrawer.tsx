'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Cloud, Lock, Pill, Plus, Trash2, UserPlus, X } from 'lucide-react';
import type { ActiveMedication, FamilyProfile } from '@/types/medilens';
import {
  evaluateDrugInteractions,
  expandDrugBrandToActives,
  resolveMedicationActives,
} from '@/lib/deterministic-engine';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus';
import {
  MAX_MED_ACTIVE_COUNT,
  MAX_MED_ACTIVE_LENGTH,
  MAX_MED_BRAND_LENGTH,
  MAX_PROFILE_MEDICATIONS,
  MAX_PROFILE_NAME_LENGTH,
  MAX_PROFILE_TAG_COUNT,
  MAX_PROFILE_TAG_LENGTH,
  MAX_PROFILES_PER_ACCOUNT,
} from '@/lib/workbench-helpers';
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
    brandName: '头孢克肟胶囊',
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

  const drawerRef = useRef<HTMLElement | null>(null);
  const customMedNameRef = useRef<HTMLInputElement | null>(null);
  const newNameRef = useRef<HTMLInputElement | null>(null);
  const customConditionRef = useRef<HTMLInputElement | null>(null);
  const customAllergenRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [newName, setNewName] = useState('');
  const [newAge, setNewAge] = useState('35');
  const [customMedName, setCustomMedName] = useState('');
  const [customMedActive, setCustomMedActive] = useState('');
  const [showCustomCondition, setShowCustomCondition] = useState(false);
  const [customConditionInput, setCustomConditionInput] = useState('');
  const [showCustomAllergen, setShowCustomAllergen] = useState(false);
  const [customAllergenInput, setCustomAllergenInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [medFormError, setMedFormError] = useState('');
  const [profileFormError, setProfileFormError] = useState('');
  const [conditionFormError, setConditionFormError] = useState('');
  const [allergenFormError, setAllergenFormError] = useState('');

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0];

  const handleTrapClose = useCallback(() => {
    onCloseRef.current();
  }, []);

  useDialogFocusTrap({
    open,
    containerRef: drawerRef,
    onClose: handleTrapClose,
  });

  useEffect(() => {
    if (!open) {
      setConfirmDeleteId(null);
      setMedFormError('');
      setProfileFormError('');
      setConditionFormError('');
      setAllergenFormError('');
    }
  }, [open]);

  useEffect(() => {
    setConfirmDeleteId(null);
    setMedFormError('');
    setProfileFormError('');
    setConditionFormError('');
    setAllergenFormError('');
  }, [activeProfile?.id]);

  const cabinetInternalConflicts = useMemo(() => {
    if (!activeProfile || activeProfile.medications.length < 2) return [];
    const evaluated = evaluateDrugInteractions({
      scannedDrugs: activeProfile.medications.map((m) => ({
        brandName: m.brandName,
        activeIngredients: m.activeIngredients,
      })),
      cabinetDrugs: [],
    });
    return evaluated.conflicts;
  }, [activeProfile]);

  const getLatestActiveProfile = (): FamilyProfile | undefined => {
    const state = useMediLensStore.getState();
    return (
      state.profiles.find((p) => p.id === (activeProfile?.id ?? state.activeProfileId)) ||
      state.profiles[0]
    );
  };

  const toggleCondition = async (cond: string) => {
    const latest = getLatestActiveProfile();
    if (!latest) return;
    const exists = latest.conditions.includes(cond);
    if (!exists && latest.conditions.length >= MAX_PROFILE_TAG_COUNT) {
      setConditionFormError(
        `最多支持保留 ${MAX_PROFILE_TAG_COUNT} 项健康状况标签，请先移除旧标签后再添加`
      );
      return;
    }
    setConditionFormError('');
    const nextConditions = exists
      ? latest.conditions.filter((c) => c !== cond)
      : [...latest.conditions, cond];
    await upsertProfile({ ...latest, conditions: nextConditions });
  };

  const toggleAllergen = async (allergen: string) => {
    const latest = getLatestActiveProfile();
    if (!latest) return;
    const exists = latest.allergens.includes(allergen);
    if (!exists && latest.allergens.length >= MAX_PROFILE_TAG_COUNT) {
      setAllergenFormError(
        `最多支持保留 ${MAX_PROFILE_TAG_COUNT} 项过敏原标签，请先移除旧标签后再添加`
      );
      return;
    }
    setAllergenFormError('');
    const nextAllergens = exists
      ? latest.allergens.filter((a) => a !== allergen)
      : [...latest.allergens, allergen];
    await upsertProfile({ ...latest, allergens: nextAllergens });
  };

  const handleAddCustomCondition = async (e: React.FormEvent) => {
    e.preventDefault();
    const latest = getLatestActiveProfile();
    if (!latest) return;
    if (latest.conditions.length >= MAX_PROFILE_TAG_COUNT) {
      setConditionFormError(
        `最多支持保留 ${MAX_PROFILE_TAG_COUNT} 项健康状况标签，请先移除旧标签后再添加`
      );
      return;
    }
    if (!customConditionInput.trim()) {
      setConditionFormError('请输入自定义健康状况后再添加');
      customConditionRef.current?.focus();
      return;
    }
    const incoming = customConditionInput
      .split(/[、,，\n]+/)
      .map((s) => s.trim().slice(0, MAX_PROFILE_TAG_LENGTH))
      .filter(Boolean);
    if (incoming.length === 0) {
      setConditionFormError('请输入自定义健康状况后再添加');
      customConditionRef.current?.focus();
      return;
    }
    setConditionFormError('');
    const merged = Array.from(new Set([...latest.conditions, ...incoming])).slice(
      0,
      MAX_PROFILE_TAG_COUNT
    );
    await upsertProfile({ ...latest, conditions: merged });
    setCustomConditionInput('');
  };

  const handleAddCustomAllergen = async (e: React.FormEvent) => {
    e.preventDefault();
    const latest = getLatestActiveProfile();
    if (!latest) return;
    if (latest.allergens.length >= MAX_PROFILE_TAG_COUNT) {
      setAllergenFormError(
        `最多支持保留 ${MAX_PROFILE_TAG_COUNT} 项过敏原标签，请先移除旧标签后再添加`
      );
      return;
    }
    if (!customAllergenInput.trim()) {
      setAllergenFormError('请输入自定义过敏原名称后再添加');
      customAllergenRef.current?.focus();
      return;
    }
    const incoming = customAllergenInput
      .split(/[、,，\n]+/)
      .map((s) => s.trim().slice(0, MAX_PROFILE_TAG_LENGTH))
      .filter(Boolean);
    if (incoming.length === 0) {
      setAllergenFormError('请输入自定义过敏原名称后再添加');
      customAllergenRef.current?.focus();
      return;
    }
    setAllergenFormError('');
    const merged = Array.from(new Set([...latest.allergens, ...incoming])).slice(
      0,
      MAX_PROFILE_TAG_COUNT
    );
    await upsertProfile({ ...latest, allergens: merged });
    setCustomAllergenInput('');
  };

  const handleQuickAddMed = async (preset: Omit<ActiveMedication, 'id'>) => {
    const latest = getLatestActiveProfile();
    if (!latest) return;
    if (latest.medications.some((m) => m.brandName === preset.brandName)) {
      return;
    }
    if (latest.medications.length >= MAX_PROFILE_MEDICATIONS) {
      setMedFormError(
        `单个档案最多支持保存 ${MAX_PROFILE_MEDICATIONS} 种常备药，请先移出闲置药品后再添加`
      );
      return;
    }
    setMedFormError('');
    await addMedicationToProfile(latest.id, {
      ...preset,
      id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
  };

  const handleAddCustomMed = async (e: React.FormEvent) => {
    e.preventDefault();
    const latest = getLatestActiveProfile();
    if (!latest) return;
    if (latest.medications.length >= MAX_PROFILE_MEDICATIONS) {
      setMedFormError(
        `单个档案最多支持保存 ${MAX_PROFILE_MEDICATIONS} 种常备药，请先移出闲置药品后再添加`
      );
      return;
    }
    const trimmedName = customMedName.trim();
    if (!trimmedName) {
      setMedFormError('请输入药品名称后再添加');
      customMedNameRef.current?.focus();
      return;
    }
    if (trimmedName.length > MAX_MED_BRAND_LENGTH) {
      setMedFormError(`药品名称最多 ${MAX_MED_BRAND_LENGTH} 个字符`);
      customMedNameRef.current?.focus();
      return;
    }
    setMedFormError('');
    const rawActiveText = customMedActive.trim();
    const rawActives = rawActiveText
      ? resolveMedicationActives(
          trimmedName,
          rawActiveText.split(/[、,，\s]+/).filter(Boolean)
        )
      : expandDrugBrandToActives(trimmedName).activeIngredients;
    const actives = Array.from(
      new Set(
        rawActives
          .map((item) => item.trim().slice(0, MAX_MED_ACTIVE_LENGTH))
          .filter(Boolean)
      )
    ).slice(0, MAX_MED_ACTIVE_COUNT);
    await addMedicationToProfile(latest.id, {
      id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      brandName: trimmedName.slice(0, MAX_MED_BRAND_LENGTH),
      activeIngredients:
        actives.length > 0
          ? actives
          : [trimmedName.slice(0, MAX_MED_ACTIVE_LENGTH)],
      dosageNote: '按说明书服用',
      scheduleHint: '已加入常备药箱自动核对',
    });
    setCustomMedName('');
    setCustomMedActive('');
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentProfiles = useMediLensStore.getState().profiles;
    if (currentProfiles.length >= MAX_PROFILES_PER_ACCOUNT) {
      setProfileFormError(
        `最多支持保存 ${MAX_PROFILES_PER_ACCOUNT} 个健康档案，请先删除闲置档案后再创建`
      );
      return;
    }
    const trimmedName = newName.trim();
    if (!trimmedName) {
      setProfileFormError('请输入人群称呼后再创建档案');
      newNameRef.current?.focus();
      return;
    }
    if (trimmedName.length > MAX_PROFILE_NAME_LENGTH) {
      setProfileFormError(`档案称呼最多 ${MAX_PROFILE_NAME_LENGTH} 个字符`);
      newNameRef.current?.focus();
      return;
    }
    setProfileFormError('');
    const ageNum = Math.max(1, Math.min(110, Number(newAge) || 30));
    const created: FamilyProfile = {
      id: `profile-${Date.now()}`,
      name: trimmedName.slice(0, MAX_PROFILE_NAME_LENGTH),
      roleLabel: ageNum >= 60 ? '老人档案' : ageNum <= 12 ? '儿童档案' : '青年档案',
      age: ageNum,
      avatarEmoji: ageNum >= 60 ? '👵' : ageNum <= 12 ? '🧒' : '🧑',
      accentColor: '#0D7A5A',
      conditions: ageNum <= 12 ? ['儿童'] : [],
      allergens: [],
      medications: [],
      dailyLimits: {
        sugarGrams: ageNum <= 12 ? 15 : ageNum >= 60 ? 18 : 25,
        sodiumMg: ageNum <= 12 ? 1200 : ageNum >= 60 ? 1500 : 2000,
        fatGrams: ageNum <= 12 ? 40 : ageNum >= 60 ? 45 : 55,
        energyKj: ageNum <= 12 ? 5600 : ageNum >= 60 ? 7200 : 7500,
      },
      summaryNote: '人群健康档案',
    };
    await upsertProfile(created);
    setActiveProfileId(created.id);
    setNewName('');
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="family-drawer-title"
          className="fixed inset-0 z-[75] flex justify-end"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={onClose}
            className="absolute inset-0 bg-[#0B1210]/50 backdrop-blur-[2px]"
          />

          <motion.aside
            ref={drawerRef}
            tabIndex={-1}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', duration: 0.42, bounce: 0 }}
            className="overlay-scroll relative z-10 w-full max-w-lg bg-[var(--bg-surface)] h-[100dvh] overflow-y-auto border-l border-[var(--border-strong)] p-5 sm:p-6 flex flex-col gap-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[12px] text-emeraldLab-700 font-medium">
                  {user ? (
                    <>
                      <Cloud className="h-3.5 w-3.5 shrink-0" />
                      <span>已同步至账号「{user.displayName}」</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      <span>当前仅存本机</span>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          openAuthModal('登录后即可将人群健康档案与常备药箱云端多端同步。');
                        }}
                        className="ml-1 underline underline-offset-2 font-semibold hover:text-emeraldLab-900"
                      >
                        登录云同步
                      </button>
                    </>
                  )}
                </div>
                <h3
                  id="family-drawer-title"
                  className="mt-1 font-serif text-[20px] font-bold text-[var(--ink-primary)]"
                >
                  人群档案与常备药箱
                </h3>
              </div>
              <button
                type="button"
                aria-label="关闭档案管理"
                onClick={onClose}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] hover:bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] shrink-0 transition-colors duration-150"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* 选择成员 */}
            <div className="flex flex-wrap gap-2">
              {profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={p.id === activeProfile?.id}
                  onClick={() => setActiveProfileId(p.id)}
                  className={cn(
                    'inline-flex items-baseline gap-2 rounded-[4px] px-3 py-1.5 text-[13px] font-medium border transition-colors duration-150',
                    p.id === activeProfile?.id
                      ? 'bg-[#0B1210] text-[#F6F5F0] border-[#0B1210]'
                      : 'bg-[var(--bg-canvas)] text-[var(--ink-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                  )}
                >
                  <span>{p.name}</span>
                  <span className="font-mono text-[11px] tabular-num opacity-75">
                    {p.age}岁
                  </span>
                </button>
              ))}
            </div>

            {activeProfile && (
              <>
                {/* 慢病与健康标签 */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                      健康状况（{activeProfile.name}）
                    </h4>
                    {profiles.length > 1 &&
                      (confirmDeleteId === activeProfile.id ? (
                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void removeProfile(activeProfile.id);
                            }}
                            aria-label={`确认删除档案 ${activeProfile.name}`}
                            className="inline-flex items-center h-7 px-2.5 rounded-[3px] bg-risk-danger text-[12px] font-semibold text-white hover:bg-[#B42318] transition-colors duration-150"
                          >
                            确认删除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="inline-flex items-center h-7 px-2 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(activeProfile.id)}
                          className="inline-flex items-center gap-1 text-[12px] text-risk-danger hover:underline shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>删除档案</span>
                        </button>
                      ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {CONDITION_OPTIONS.map((c) => {
                      const active = activeProfile.conditions.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void toggleCondition(c)}
                          className={cn(
                            'rounded-[4px] px-3 py-1.5 text-[12px] font-medium border transition-colors duration-150',
                            active
                              ? 'bg-emeraldLab-700 text-white border-emeraldLab-700'
                              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                          )}
                        >
                          {active ? '✓ ' : '+ '}
                          {c}
                        </button>
                      );
                    })}

                    {/* 已添加的自定义健康状况标签 */}
                    {activeProfile.conditions
                      .filter((c) => !CONDITION_OPTIONS.includes(c))
                      .map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-pressed={true}
                          title="点击移除该自定义健康状况"
                          onClick={() => void toggleCondition(c)}
                          className="rounded-[4px] px-3 py-1.5 text-[12px] font-medium border bg-emeraldLab-700 text-white border-emeraldLab-700 hover:bg-emeraldLab-900 transition-colors duration-150"
                        >
                          ✓ {c} ×
                        </button>
                      ))}

                    <button
                      type="button"
                      aria-expanded={showCustomCondition}
                      onClick={() => {
                        setShowCustomCondition((prev) => {
                          if (prev) setConditionFormError('');
                          return !prev;
                        });
                      }}
                      className={cn(
                        'rounded-[4px] px-3 py-1.5 text-[12px] font-medium border transition-colors duration-150',
                        showCustomCondition
                          ? 'bg-[#0B1210] text-[#F6F5F0] border-[#0B1210]'
                          : 'border-dashed border-[var(--border-strong)] bg-alabaster/70 text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700'
                      )}
                    >
                      {showCustomCondition ? '收起其他' : '+ 其他'}
                    </button>
                  </div>

                  {showCustomCondition && (
                    <div className="space-y-1.5 pt-1">
                      <form
                        onSubmit={(e) => void handleAddCustomCondition(e)}
                        className="flex items-center gap-2"
                      >
                        <label htmlFor="custom-condition-input" className="sr-only">
                          输入自定义健康状况
                        </label>
                        <input
                          ref={customConditionRef}
                          id="custom-condition-input"
                          type="text"
                          maxLength={64}
                          aria-invalid={Boolean(conditionFormError)}
                          aria-describedby={
                            conditionFormError ? 'custom-condition-error' : undefined
                          }
                          placeholder="自定义健康状况（如：慢性肾病、乳糖不耐受、胃溃疡）"
                          value={customConditionInput}
                          onChange={(e) => {
                            setCustomConditionInput(e.target.value);
                            if (conditionFormError) setConditionFormError('');
                          }}
                          className={cn(
                            'flex-1 min-w-0 h-9 rounded-[4px] border bg-white px-3 text-base sm:text-[12.5px] text-[var(--ink-primary)]',
                            conditionFormError
                              ? 'border-risk-danger'
                              : 'border-[var(--border-strong)]'
                          )}
                        />
                        <button
                          type="submit"
                          disabled={activeProfile.conditions.length >= 12}
                          className="shrink-0 h-9 px-3.5 rounded-[4px] bg-emeraldLab-700 text-white text-[12.5px] font-medium hover:bg-emeraldLab-600 disabled:opacity-50 transition-colors duration-150 enabled:active:scale-[0.96]"
                        >
                          添加
                        </button>
                      </form>
                      {conditionFormError && (
                        <p
                          id="custom-condition-error"
                          role="alert"
                          className="text-[12px] text-[#991B1B] font-medium"
                        >
                          {conditionFormError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* 过敏原 */}
                <div className="space-y-2.5">
                  <h4 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                    过敏原禁忌
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {ALLERGEN_OPTIONS.map((al) => {
                      const active = activeProfile.allergens.includes(al);
                      return (
                        <button
                          key={al}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void toggleAllergen(al)}
                          className={cn(
                            'rounded-[4px] px-3 py-1.5 text-[12px] font-medium border transition-colors duration-150',
                            active
                              ? 'bg-risk-danger text-white border-risk-danger'
                              : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-risk-danger hover:text-risk-danger'
                          )}
                        >
                          {active ? '✕ ' : '+ '}
                          {al}
                        </button>
                      );
                    })}

                    {/* 已添加的自定义过敏原标签 */}
                    {activeProfile.allergens
                      .filter((al) => !ALLERGEN_OPTIONS.includes(al))
                      .map((al) => (
                        <button
                          key={al}
                          type="button"
                          aria-pressed={true}
                          title="点击移除该自定义过敏原"
                          onClick={() => void toggleAllergen(al)}
                          className="rounded-[4px] px-3 py-1.5 text-[12px] font-medium border bg-risk-danger text-white border-risk-danger hover:bg-[#B42318] transition-colors duration-150"
                        >
                          ✕ {al}
                        </button>
                      ))}

                    <button
                      type="button"
                      aria-expanded={showCustomAllergen}
                      onClick={() => {
                        setShowCustomAllergen((prev) => {
                          if (prev) setAllergenFormError('');
                          return !prev;
                        });
                      }}
                      className={cn(
                        'rounded-[4px] px-3 py-1.5 text-[12px] font-medium border transition-colors duration-150',
                        showCustomAllergen
                          ? 'bg-[#0B1210] text-[#F6F5F0] border-[#0B1210]'
                          : 'border-dashed border-[var(--border-strong)] bg-alabaster/70 text-[var(--ink-primary)] hover:border-risk-danger hover:text-risk-danger'
                      )}
                    >
                      {showCustomAllergen ? '收起其他' : '+ 其他'}
                    </button>
                  </div>

                  {showCustomAllergen && (
                    <div className="space-y-1.5 pt-1">
                      <form
                        onSubmit={(e) => void handleAddCustomAllergen(e)}
                        className="flex items-center gap-2"
                      >
                        <label htmlFor="custom-allergen-input" className="sr-only">
                          输入自定义过敏原
                        </label>
                        <input
                          ref={customAllergenRef}
                          id="custom-allergen-input"
                          type="text"
                          maxLength={64}
                          aria-invalid={Boolean(allergenFormError)}
                          aria-describedby={
                            allergenFormError ? 'custom-allergen-error' : undefined
                          }
                          placeholder="自定义过敏原（如：芒果、芝麻、鸡蛋、小麦、大豆）"
                          value={customAllergenInput}
                          onChange={(e) => {
                            setCustomAllergenInput(e.target.value);
                            if (allergenFormError) setAllergenFormError('');
                          }}
                          className={cn(
                            'flex-1 min-w-0 h-9 rounded-[4px] border bg-white px-3 text-base sm:text-[12.5px] text-[var(--ink-primary)]',
                            allergenFormError
                              ? 'border-risk-danger'
                              : 'border-[var(--border-strong)]'
                          )}
                        />
                        <button
                          type="submit"
                          disabled={activeProfile.allergens.length >= 12}
                          className="shrink-0 h-9 px-3.5 rounded-[4px] bg-risk-danger text-white text-[12.5px] font-medium hover:bg-[#B42318] disabled:opacity-50 transition-colors duration-150 enabled:active:scale-[0.96]"
                        >
                          添加
                        </button>
                      </form>
                      {allergenFormError && (
                        <p
                          id="custom-allergen-error"
                          role="alert"
                          className="text-[12px] text-[#991B1B] font-medium"
                        >
                          {allergenFormError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* 常备药箱 */}
                <div className="rounded-[4px] bg-risk-cautionBg/60 border border-risk-caution/45 p-4 space-y-3.5">
                  <div className="flex items-center gap-2">
                    <Pill className="h-4 w-4 text-risk-caution shrink-0" />
                    <h4 className="text-[14px] font-bold text-[var(--ink-primary)]">
                      常备药箱（当前在服药物）
                    </h4>
                  </div>
                  <p className="text-[12px] text-[#6B4510] leading-[1.55]">
                    添加后，在检测食品或新购药品时会自动比对是否存在药物或食药冲突。
                  </p>

                  {cabinetInternalConflicts.length > 0 && (
                    <div
                      role="alert"
                      className="rounded-[4px] border border-risk-danger/50 bg-risk-dangerBg px-3.5 py-2.5 space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#991B1B]">
                        <AlertTriangle className="h-4 w-4 text-risk-danger shrink-0" />
                        <span>
                          常备药箱存量药存在 {cabinetInternalConflicts.length} 组同服冲突！
                        </span>
                      </div>
                      <ul className="space-y-1 text-[11.5px] text-[#7F1D1D] leading-[1.5]">
                        {cabinetInternalConflicts.map((c) => (
                          <li key={c.id}>
                            <span className="font-semibold">
                              {c.sourceNode} × {c.targetNode}
                            </span>
                            ：{c.headline}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeProfile.medications.length === 0 ? (
                    <p className="rounded-[3px] bg-[var(--bg-surface)] px-3 py-2.5 text-[12px] text-[var(--ink-secondary)] border border-[var(--border-hairline)]">
                      当前暂无在服药，可点击下方常用药快捷加入或手动录入。
                    </p>
                  ) : (
                    <div className="divide-y divide-risk-caution/25 border border-risk-caution/35 rounded-[3px] bg-[var(--bg-surface)]">
                      {activeProfile.medications.map((med) => (
                        <div
                          key={med.id}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-[var(--ink-primary)] break-words">
                              {med.brandName}
                            </p>
                            <p className="text-[11px] text-[var(--ink-secondary)]">
                              主要成分：{med.activeIngredients.join('、')}（{med.dosageNote}）
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void removeMedicationFromProfile(activeProfile.id, med.id)
                            }
                            className="shrink-0 inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-risk-danger hover:bg-risk-dangerBg transition-colors duration-150"
                            aria-label={`从药箱移出 ${med.brandName}`}
                            title="移出药箱"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 常用药快速添加 */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <p className="text-[12px] font-medium text-[#6B4510]">
                        常用药一键录入
                      </p>
                      <span className="font-mono text-[10.5px] tabular-num text-[#6B4510]">
                        {activeProfile.medications.length}/{MAX_PROFILE_MEDICATIONS}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_MED_PRESETS.map((preset) => (
                        <button
                          key={preset.brandName}
                          type="button"
                          disabled={
                            activeProfile.medications.length >=
                            MAX_PROFILE_MEDICATIONS
                          }
                          onClick={() => void handleQuickAddMed(preset)}
                          className="inline-flex items-center gap-1 rounded-[3px] bg-[var(--bg-surface)] border border-risk-caution/45 px-2.5 py-1 text-[12px] font-medium text-[#6B4510] hover:bg-risk-cautionBg disabled:opacity-45 transition-colors duration-150"
                        >
                          <Plus className="h-3 w-3 shrink-0" />
                          <span>{preset.brandName.split('（')[0]}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 手动添加药物 */}
                  <div className="space-y-1.5 pt-1">
                    <form
                      onSubmit={handleAddCustomMed}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2"
                    >
                      <label htmlFor="custom-med-name" className="sr-only">
                        药品名称
                      </label>
                      <input
                        ref={customMedNameRef}
                        id="custom-med-name"
                        type="text"
                        maxLength={MAX_MED_BRAND_LENGTH}
                        aria-invalid={Boolean(medFormError)}
                        aria-describedby={medFormError ? 'custom-med-error' : undefined}
                        placeholder="药品名称（如：布洛芬）"
                        value={customMedName}
                        onChange={(e) => {
                          setCustomMedName(e.target.value);
                          if (medFormError) setMedFormError('');
                        }}
                        className={cn(
                          'sm:col-span-5 h-9 rounded-[4px] border bg-white px-3 text-base sm:text-[13px] text-[var(--ink-primary)]',
                          medFormError
                            ? 'border-risk-danger'
                            : 'border-[var(--border-strong)]'
                        )}
                      />
                      <label htmlFor="custom-med-active" className="sr-only">
                        有效成分
                      </label>
                      <input
                        id="custom-med-active"
                        type="text"
                        maxLength={120}
                        placeholder="有效成分（可选）"
                        value={customMedActive}
                        onChange={(e) => setCustomMedActive(e.target.value)}
                        className="sm:col-span-5 h-9 rounded-[4px] border border-[var(--border-strong)] bg-white px-3 text-base sm:text-[13px] text-[var(--ink-primary)]"
                      />
                      <button
                        type="submit"
                        disabled={
                          activeProfile.medications.length >=
                          MAX_PROFILE_MEDICATIONS
                        }
                        className="sm:col-span-2 h-9 rounded-[4px] bg-[#0B1210] text-[#F6F5F0] text-[13px] font-medium hover:bg-emeraldLab-700 disabled:opacity-45 transition-colors duration-150 enabled:active:scale-[0.96]"
                      >
                        添加
                      </button>
                    </form>
                    {medFormError && (
                      <p
                        id="custom-med-error"
                        role="alert"
                        className="text-[12px] text-[#991B1B] font-medium"
                      >
                        {medFormError}
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* 新增人群档案 */}
            <form
              onSubmit={handleCreateProfile}
              className="rounded-[4px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink-primary)]">
                <UserPlus className="h-4 w-4 text-emeraldLab-700 shrink-0" />
                <span>新增人群档案</span>
              </div>
              <div className="space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <label htmlFor="new-member-name" className="sr-only">
                    人群称呼
                  </label>
                  <input
                    ref={newNameRef}
                    id="new-member-name"
                    type="text"
                    maxLength={MAX_PROFILE_NAME_LENGTH}
                    aria-invalid={Boolean(profileFormError)}
                    aria-describedby={
                      profileFormError ? 'new-member-name-error' : undefined
                    }
                    placeholder="称呼（如：控糖青年 / 孕期女性 / 慢病老人）"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (profileFormError) setProfileFormError('');
                    }}
                    className={cn(
                      'sm:col-span-6 h-9 rounded-[4px] border bg-white px-3 text-base sm:text-[13px] text-[var(--ink-primary)]',
                      profileFormError
                        ? 'border-risk-danger'
                        : 'border-[var(--border-strong)]'
                    )}
                  />
                  <label htmlFor="new-member-age" className="sr-only">
                    年龄
                  </label>
                  <input
                    id="new-member-age"
                    type="number"
                    min={1}
                    max={110}
                    placeholder="年龄"
                    value={newAge}
                    onChange={(e) => setNewAge(e.target.value)}
                    className="sm:col-span-3 h-9 rounded-[4px] border border-[var(--border-strong)] bg-white px-3 text-base sm:text-[13px] font-mono tabular-num text-[var(--ink-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={profiles.length >= MAX_PROFILES_PER_ACCOUNT}
                    className="sm:col-span-3 h-9 rounded-[4px] bg-emeraldLab-700 text-white text-[13px] font-medium hover:bg-emeraldLab-600 disabled:opacity-45 transition-colors duration-150 enabled:active:scale-[0.96]"
                  >
                    创建
                  </button>
                </div>
                {profileFormError && (
                  <p
                    id="new-member-name-error"
                    role="alert"
                    className="text-[12px] text-[#991B1B] font-medium"
                  >
                    {profileFormError}
                  </p>
                )}
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
