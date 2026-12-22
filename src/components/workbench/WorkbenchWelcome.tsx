'use client';

import React, { useMemo, useRef } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Camera,
  Flame,
  ImagePlus,
  Loader2,
  Lock,
  LogIn,
  Pill,
  Plus,
  ShieldAlert,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import { cn } from '@/lib/utils';
import type {
  AuthUser,
  FamilyProfile,
  PresetSample,
  ScanMode,
} from '@/types/medilens';
import {
  MobileGeminiModeSwitcher,
  WORKBENCH_MODES,
} from './HorizontalModeSlider';

export function getModeInputPlaceholder(mode: ScanMode): string {
  if (mode === 'meal') {
    return '输入餐食菜品，如：红烧肉120g、白米饭…';
  }
  if (mode === 'drug') {
    return '输入药名或成分，如：布洛芬、999感冒灵…';
  }
  return '输入配料或添加剂，如：脱氢乙酸钠、西柚汁…';
}

interface WorkbenchWelcomeProps {
  activeMode: ScanMode;
  onSwitchMode: (mode: ScanMode) => void;
  activeProfile: FamilyProfile;
  onOpenFamilyDrawer: () => void;
  customInput: string;
  onChangeCustomInput: (value: string) => void;
  onSubmitCustom: (
    e?: React.FormEvent,
    presetText?: string,
    forceMode?: ScanMode
  ) => void;
  onSelectSample: (sample: PresetSample) => void;
  onOpenMealTracker: () => void;
  onTriggerUpload: () => void;
  onTriggerCamera: () => void;
  isAnalyzing: boolean;
  user: AuthUser | null;
  onOpenAuthModal: () => void;
  inputError?: string | null;
  onClearInputError?: () => void;
}

export function WorkbenchWelcome({
  activeMode,
  onSwitchMode,
  activeProfile,
  onOpenFamilyDrawer,
  customInput,
  onChangeCustomInput,
  onSubmitCustom,
  onSelectSample,
  onOpenMealTracker,
  onTriggerUpload,
  onTriggerCamera,
  isAnalyzing,
  user,
  onOpenAuthModal,
  inputError,
  onClearInputError,
}: WorkbenchWelcomeProps) {
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const desktopInputRef = useRef<HTMLInputElement | null>(null);

  const handleFormSubmit = (
    e: React.FormEvent,
    variant: 'mobile' | 'desktop'
  ) => {
    if (!customInput.trim()) {
      (variant === 'mobile' ? mobileInputRef : desktopInputRef).current?.focus();
    }
    onSubmitCustom(e);
  };
  const activeModeMeta = useMemo(
    () => WORKBENCH_MODES.find((m) => m.id === activeMode) ?? WORKBENCH_MODES[0],
    [activeMode]
  );

  // 按当前模式定制欢迎区标题与三条快捷提示
  const welcomeCopy = useMemo(() => {
    const sampleById = (id: string) => PRESET_SAMPLES.find((s) => s.id === id);

    if (activeMode === 'meal') {
      const braised = sampleById('sample-meal-braised-pork');
      const fitness = sampleById('sample-meal-fitness-bowl');
      return {
        prefix: '今天这顿饭想算算',
        highlight: '热量与营养',
        suffix: '？',
        placeholder: getModeInputPlaceholder('meal'),
        suggestions: [
          {
            label: '拆解「红烧肉盖饭配例汤」整餐热量与高血压控钠红线',
            Icon: Flame,
            action: () => braised && onSelectSample(braised),
          },
          {
            label: '评估「轻食煎鸡胸藜麦波奇碗」蛋白质与膳食纤维配比',
            Icon: Utensils,
            action: () => fitness && onSelectSample(fitness),
          },
          {
            label: '快速估算：煎蛋 2 个、全麦吐司 2 片、无糖拿铁',
            Icon: Sparkles,
            action: () =>
              onSubmitCustom(undefined, '煎蛋2个、全麦吐司2片、拿铁', 'meal'),
          },
        ],
      };
    }

    if (activeMode === 'drug') {
      const coldMeds = sampleById('sample-cold-meds');
      const cefixime = sampleById('sample-cefixime-huoxiang');
      return {
        prefix: '需要核查哪些药物的',
        highlight: '冲突与叠服',
        suffix: '？',
        placeholder: getModeInputPlaceholder('drug'),
        suggestions: [
          {
            label: '多药叠加扫雷：999 感冒灵胶囊 × 泰诺林（对乙酰氨基酚缓释片）',
            Icon: Pill,
            action: () => coldMeds && onSelectSample(coldMeds),
          },
          {
            label: '双硫仑硬锁核验：头孢克肟胶囊 × 传统藿香正气水',
            Icon: ShieldAlert,
            action: () => cefixime && onSelectSample(cefixime),
          },
          {
            label: '按当前常备药箱自检：布洛芬缓释胶囊',
            Icon: Sparkles,
            action: () => onSubmitCustom(undefined, '布洛芬缓释胶囊', 'drug'),
          },
        ],
      };
    }

    const grapefruit = sampleById('sample-grapefruit-soda');
    const yolkPie = sampleById('sample-yolk-pie');
    return {
      prefix: '需要我为你核验哪份',
      highlight: '配料安全线',
      suffix: '？',
      placeholder: getModeInputPlaceholder('food'),
      suggestions: [
        {
          label: '食药跨界核验：「鲜榨红西柚气泡饮」与慢病老人在服氨氯地平冲突',
          Icon: ShieldAlert,
          action: () => grapefruit && onSelectSample(grapefruit),
        },
        {
          label: '新国标禁添检查：「法式夹心蛋黄派（旧标）」脱氢乙酸钠与过敏原',
          Icon: Utensils,
          action: () => yolkPie && onSelectSample(yolkPie),
        },
        {
          label: '快速自检配料：脱氢乙酸钠、果葡糖浆、安赛蜜',
          Icon: Sparkles,
          action: () =>
            onSubmitCustom(
              undefined,
              '脱氢乙酸钠、果葡糖浆、安赛蜜',
              'food'
            ),
        },
      ],
    };
  }, [activeMode, onSelectSample, onSubmitCustom]);

  return (
    <>
      {/* 移动端欢迎态：上方居中问候与快捷入口，下方固定 Gemini 模式切换 + 对话框 */}
      <div className="flex lg:hidden flex-1 min-h-0 flex-col overflow-hidden bg-prism-ambient-workbench">
        <div className="flex-1 min-h-0 overflow-y-auto overlay-scroll px-4 sm:px-6 pt-4 pb-3 flex flex-col">
          <div className="my-auto w-full max-w-[540px] mx-auto flex flex-col items-center py-3">
            {/* 当前守护成员上下文提示 */}
            <button
              type="button"
              onClick={onOpenFamilyDrawer}
              className="mb-4 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl sm:rounded-full border border-[var(--border-hairline)] bg-ivory/90 backdrop-blur-sm px-3.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:border-emeraldLab-600 transition-colors duration-150"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emeraldLab-500 shrink-0" />
              <span>
                当前适用人群：
                <strong className="font-semibold text-[var(--ink-primary)]">
                  {activeProfile.name}
                </strong>
                （{activeProfile.age}岁
                {activeProfile.medications.length > 0
                  ? ` · 在服 ${activeProfile.medications.length} 药`
                  : ''}
                ）
              </span>
              <span className="text-[11px] font-mono tabular-num text-emeraldLab-700">
                糖≤{activeProfile.dailyLimits.sugarGrams}g / 钠≤
                {activeProfile.dailyLimits.sodiumMg}mg
              </span>
            </button>

            {/* 主问候标题 */}
            <h1 className="max-w-[320px] sm:max-w-none text-center font-serif font-bold text-[25px] sm:text-[32px] leading-[1.28] tracking-[-0.02em] text-[var(--ink-primary)] mb-5">
              <span className="inline-block">{welcomeCopy.prefix}</span>
              <span className="inline-block text-prism-gradient">
                {welcomeCopy.highlight}
                {welcomeCopy.suffix}
              </span>
            </h1>

            {/* 快捷操作胶囊组 */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onTriggerUpload}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <ImagePlus
                  className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0"
                  strokeWidth={1.85}
                />
                <span>
                  {activeMode === 'meal' ? '上传餐盘照片' : '上传包装 / 药盒'}
                </span>
              </button>

              <button
                type="button"
                onClick={onTriggerCamera}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-prismOrange-600 transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <Camera
                  className="h-3.5 w-3.5 text-prismOrange-600 shrink-0"
                  strokeWidth={1.85}
                />
                <span>实时拍照识图</span>
              </button>

              {activeMode === 'meal' && (
                <button
                  type="button"
                  onClick={onOpenMealTracker}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
                >
                  <Flame
                    className="h-3.5 w-3.5 text-prismOrange-600 shrink-0"
                    strokeWidth={1.85}
                  />
                  <span>打开今日热量账本</span>
                </button>
              )}
            </div>

            {/* 三条简洁快捷示例行 */}
            <div className="mt-5 w-full space-y-1">
              {welcomeCopy.suggestions.map((sug) => {
                const SugIcon = sug.Icon;
                return (
                  <button
                    key={sug.label}
                    type="button"
                    onClick={sug.action}
                    className="group w-full flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-[13.5px] text-[var(--ink-secondary)] hover:bg-ivory/85 hover:text-[var(--ink-primary)] transition-colors duration-150"
                  >
                    <SugIcon
                      className="h-4 w-4 shrink-0 text-[var(--ink-secondary)] group-hover:text-emeraldLab-700 transition-colors duration-150"
                      strokeWidth={1.75}
                    />
                    <span className="truncate min-w-0">{sug.label}</span>
                  </button>
                );
              })}
            </div>

            {/* 轻量访客与隐私提示 */}
            <div className="mt-5 w-full flex items-center justify-center text-[12px] text-[var(--ink-secondary)]">
              {!user ? (
                <div className="dark-surface inline-flex flex-wrap items-center justify-center gap-2 rounded-[20px] sm:rounded-full bg-[#0B1210] text-[#F6F5F0] px-3.5 py-2 sm:pl-3.5 sm:pr-1.5 sm:py-1 border border-[rgba(246,245,240,0.14)]">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] text-center">
                    <Lock className="h-3 w-3 text-[#FBBF24] shrink-0" />
                    <span>
                      左侧 {PRESET_SAMPLES.length} 组标本免登录秒测；登录后解锁实拍识图与追问
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-prism-cta text-[11.5px] font-bold transition-[filter,transform] duration-150 enabled:active:scale-[0.96]"
                  >
                    <LogIn className="h-3 w-3 shrink-0" />
                    <span>一键体验</span>
                  </button>
                </div>
              ) : (
                <p className="text-[11.5px] text-[var(--ink-secondary)] text-center">
                  实拍原图仅留存本机浏览器端侧 · 点击左上角查看标本或直接下方输入核验
                </p>
              )}
            </div>
          </div>
        </div>

        {/* 底部固定操作区：Gemini 风格模式切换 + 底部悬浮对话框 */}
        <div className="shrink-0 px-3.5 sm:px-6 pt-2 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-alabaster via-alabaster/95 to-transparent">
          <div className="mx-auto w-full max-w-[660px] flex flex-col items-center gap-2.5">
            <MobileGeminiModeSwitcher
              value={activeMode}
              onChange={onSwitchMode}
              layoutId="mobileWelcomeModePill"
            />

            <form
              onSubmit={(e) => handleFormSubmit(e, 'mobile')}
              className="w-full"
            >
              {inputError && (
                <p
                  id="welcome-composer-error-mobile"
                  role="alert"
                  className="mb-1.5 flex items-center gap-1.5 px-3 text-[12px] font-medium text-[#B42318]"
                >
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0 text-risk-danger"
                    aria-hidden="true"
                  />
                  <span>{inputError}</span>
                </p>
              )}
              <div
                className={cn(
                  'relative flex items-center gap-1.5 rounded-[28px] bg-[var(--bg-surface)] border px-2.5 py-1.5 shadow-[0_12px_36px_-14px_rgba(11,18,16,0.18)] transition-[border-color,box-shadow] duration-150',
                  inputError
                    ? 'border-risk-danger/70 focus-within:border-risk-danger focus-within:ring-2 focus-within:ring-risk-danger/30'
                    : 'border-[var(--border-strong)] focus-within:border-emeraldLab-600 focus-within:ring-2 focus-within:ring-emeraldLab-600/75'
                )}
              >
                <button
                  type="button"
                  onClick={onTriggerUpload}
                  title={
                    activeMode === 'meal'
                      ? '上传餐盘照片'
                      : '上传食品包装或药盒照片'
                  }
                  aria-label="上传图片"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
                >
                  <Plus className="h-5 w-5" strokeWidth={1.9} />
                </button>

                <label
                  htmlFor="welcome-workbench-input-mobile"
                  className="sr-only"
                >
                  输入配料表、菜名或药品名称
                </label>
                <input
                  ref={mobileInputRef}
                  id="welcome-workbench-input-mobile"
                  name="customInput"
                  type="text"
                  aria-invalid={Boolean(inputError)}
                  aria-describedby={
                    inputError ? 'welcome-composer-error-mobile' : undefined
                  }
                  value={customInput}
                  onChange={(e) => {
                    if (inputError) onClearInputError?.();
                    onChangeCustomInput(e.target.value);
                  }}
                  placeholder={welcomeCopy.placeholder}
                  className="flex-1 min-w-0 bg-transparent py-2 text-base sm:text-[15px] text-[var(--ink-primary)] placeholder:text-ink-secondary/80 focus:outline-none"
                />

                <button
                  type="button"
                  onClick={onTriggerCamera}
                  title="摄像头实时拍照"
                  aria-label="摄像头实时拍照"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
                >
                  <Camera className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </button>

                <button
                  type="submit"
                  disabled={isAnalyzing}
                  aria-label="开始核验"
                  className="relative overflow-hidden inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B1210] text-[#F6F5F0] hover:bg-[#101C18] disabled:opacity-45 transition-[background-color,transform] duration-150 enabled:active:scale-[0.94]"
                >
                  {isAnalyzing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp
                      className="h-4 w-4 text-[#FBBF24]"
                      strokeWidth={2.2}
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
                  />
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* 桌面端欢迎态：居中悬浮输入画布 */}
      <div className="hidden lg:flex flex-1 min-h-0 overflow-y-auto bg-prism-ambient-workbench flex-col justify-between px-8 py-6">
        <div className="flex-1 flex flex-col items-center justify-center max-w-[720px] w-full mx-auto py-6">
          {/* 当前守护成员上下文提示 */}
          <button
            type="button"
            onClick={onOpenFamilyDrawer}
            className="mb-4 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[var(--border-hairline)] bg-ivory/90 backdrop-blur-sm px-3.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:border-emeraldLab-600 transition-colors duration-150"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emeraldLab-500" />
            <span>
              当前适用人群：
              <strong className="font-semibold text-[var(--ink-primary)]">
                {activeProfile.name}
              </strong>
              （{activeProfile.age}岁
              {activeProfile.medications.length > 0
                ? ` · 在服 ${activeProfile.medications.length} 药`
                : ''}
              ）
            </span>
            <span className="text-[11px] font-mono tabular-num text-emeraldLab-700">
              糖≤{activeProfile.dailyLimits.sugarGrams}g / 钠≤
              {activeProfile.dailyLimits.sodiumMg}mg
            </span>
          </button>

          {/* 主问候标题 */}
          <h1 className="display-head text-center font-serif font-bold text-[36px] leading-[1.2] tracking-[-0.02em] text-[var(--ink-primary)] mb-7">
            {welcomeCopy.prefix}
            <span className="text-prism-gradient">{welcomeCopy.highlight}</span>
            {welcomeCopy.suffix}
          </h1>

          {/* 居中悬浮胶囊输入栏 */}
          <form
            onSubmit={(e) => handleFormSubmit(e, 'desktop')}
            className="w-full max-w-[660px]"
          >
            <div
              className={cn(
                'relative flex items-center gap-2 rounded-[28px] bg-[var(--bg-surface)] border px-3 py-2 shadow-[0_12px_36px_-14px_rgba(11,18,16,0.16)] transition-[border-color,box-shadow] duration-150',
                inputError
                  ? 'border-risk-danger/70 focus-within:border-risk-danger focus-within:ring-2 focus-within:ring-risk-danger/30'
                  : 'border-[var(--border-strong)] focus-within:border-emeraldLab-600 focus-within:ring-2 focus-within:ring-emeraldLab-600/75'
              )}
            >
              <button
                type="button"
                onClick={onTriggerUpload}
                title={
                  activeMode === 'meal'
                    ? '上传餐盘照片'
                    : '上传食品包装或药盒照片'
                }
                aria-label="上传图片"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <Plus className="h-5 w-5" strokeWidth={1.9} />
              </button>

              <label
                htmlFor="welcome-workbench-input-desktop"
                className="sr-only"
              >
                输入配料表、菜名或药品名称
              </label>
              <input
                ref={desktopInputRef}
                id="welcome-workbench-input-desktop"
                name="customInput"
                type="text"
                aria-invalid={Boolean(inputError)}
                aria-describedby={
                  inputError ? 'welcome-composer-error-desktop' : undefined
                }
                value={customInput}
                onChange={(e) => {
                  if (inputError) onClearInputError?.();
                  onChangeCustomInput(e.target.value);
                }}
                placeholder={welcomeCopy.placeholder}
                className="flex-1 min-w-0 bg-transparent py-2 text-[15px] text-[var(--ink-primary)] placeholder:text-ink-secondary/80 focus:outline-none"
              />

              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] shrink-0">
                <activeModeMeta.Icon className="h-3 w-3 text-emeraldLab-700" />
                <span>{activeModeMeta.label}</span>
              </span>

              <button
                type="button"
                onClick={onTriggerCamera}
                title="摄像头实时拍照"
                aria-label="摄像头实时拍照"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <Camera className="h-[18px] w-[18px]" strokeWidth={1.85} />
              </button>

              <button
                type="submit"
                disabled={isAnalyzing}
                aria-label="开始核验"
                className="relative overflow-hidden inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B1210] text-[#F6F5F0] hover:bg-[#101C18] disabled:opacity-45 transition-[background-color,transform] duration-150 enabled:active:scale-[0.94]"
              >
                {isAnalyzing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp
                    className="h-4 w-4 text-[#FBBF24]"
                    strokeWidth={2.2}
                  />
                )}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
                />
              </button>
            </div>
            {inputError && (
              <p
                id="welcome-composer-error-desktop"
                role="alert"
                className="mt-2 flex items-center justify-center gap-1.5 px-3 text-[12px] font-medium text-[#B42318]"
              >
                <AlertTriangle
                  className="h-3.5 w-3.5 shrink-0 text-risk-danger"
                  aria-hidden="true"
                />
                <span>{inputError}</span>
              </p>
            )}
          </form>

          {/* 胶囊下方快捷操作按钮组 */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onTriggerUpload}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
            >
              <ImagePlus
                className="h-3.5 w-3.5 text-emeraldLab-700"
                strokeWidth={1.85}
              />
              <span>
                {activeMode === 'meal' ? '上传餐盘照片' : '上传包装 / 药盒'}
              </span>
            </button>

            <button
              type="button"
              onClick={onTriggerCamera}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-prismOrange-600 transition-colors duration-150 enabled:active:scale-[0.96]"
            >
              <Camera
                className="h-3.5 w-3.5 text-prismOrange-600"
                strokeWidth={1.85}
              />
              <span>实时拍照识图</span>
            </button>

            {activeMode === 'meal' && (
              <button
                type="button"
                onClick={onOpenMealTracker}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <Flame
                  className="h-3.5 w-3.5 text-prismOrange-600"
                  strokeWidth={1.85}
                />
                <span>打开今日热量账本</span>
              </button>
            )}
          </div>

          {/* 三条简洁快捷示例行 */}
          <div className="mt-7 w-full max-w-[540px] space-y-1">
            {welcomeCopy.suggestions.map((sug) => {
              const SugIcon = sug.Icon;
              return (
                <button
                  key={sug.label}
                  type="button"
                  onClick={sug.action}
                  className="group w-full flex items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-left text-[13.5px] text-[var(--ink-secondary)] hover:bg-ivory/85 hover:text-[var(--ink-primary)] transition-colors duration-150"
                >
                  <SugIcon
                    className="h-4 w-4 shrink-0 text-[var(--ink-secondary)] group-hover:text-emeraldLab-700 transition-colors duration-150"
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{sug.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 底部轻量访客与隐私提示 */}
        <div className="shrink-0 max-w-[660px] w-full mx-auto pt-2 flex flex-wrap items-center justify-center gap-3 text-[12px] text-[var(--ink-secondary)]">
          {!user ? (
            <div className="dark-surface inline-flex flex-wrap items-center justify-center gap-2.5 rounded-full bg-[#0B1210] text-[#F6F5F0] pl-3.5 pr-1.5 py-1 border border-[rgba(246,245,240,0.14)]">
              <span className="inline-flex items-center gap-1.5 text-[11.5px]">
                <Lock className="h-3 w-3 text-[#FBBF24]" />
                <span>
                  左侧 {PRESET_SAMPLES.length} 组标本免登录秒测；登录后解锁实拍识图与追问
                </span>
              </span>
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-prism-cta text-[11.5px] font-bold transition-[filter,transform] duration-150 enabled:active:scale-[0.96]"
              >
                <LogIn className="h-3 w-3" />
                <span>一键体验</span>
              </button>
            </div>
          ) : (
            <p className="text-[11.5px] text-[var(--ink-secondary)] text-center">
              实拍原图仅留存本机浏览器端侧 · 点击左侧任意标本图片或直接输入即可开始核验
            </p>
          )}
        </div>
      </div>
    </>
  );
}
