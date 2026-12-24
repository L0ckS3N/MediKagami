'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  Check,
  ChevronDown,
  Cloud,
  Flame,
  HardDrive,
  History,
  ImagePlus,
  LogIn,
  LogOut,
  PanelLeftClose,
  Pill,
  SquarePen,
  Utensils,
} from 'lucide-react';
import { KagamiSeal, MediKagamiMark } from '@/components/brand/MediKagamiMark';
import { cn, formatBytes, getRiskMeta } from '@/lib/utils';
import type {
  AnalysisResult,
  AuthUser,
  LocalHistoryRecord,
  PresetSample,
  ScanMode,
  UserQuotaInfo,
} from '@/types/medilens';
import { HorizontalModeSlider } from './HorizontalModeSlider';
import { SamplePackagingVisual } from './SpecimenGallery';
import { LocalVectorBadge } from './LocalVectorBadge';

export type SidebarRecordCategory = 'uploads' | 'samples';

interface WorkbenchSidebarProps {
  isMobile: boolean;
  activeMode: ScanMode;
  onSwitchMode: (mode: ScanMode) => void;
  onNewSession: () => void;
  onCollapseSidebar: () => void;
  onTriggerUpload: () => void;
  onTriggerCamera: () => void;
  onOpenReportFromPreview: () => void;
  displayResult: AnalysisResult;
  currentSample: PresetSample | null;
  activeHistoryId: string | null;
  viewStage: 'welcome' | 'report';
  activeProfileName: string;
  localSampleSet: Set<string>;
  recordsOpen: boolean;
  onToggleRecordsOpen: () => void;
  onOpenSamplesList: () => void;
  recordCategory: SidebarRecordCategory;
  onChangeRecordCategory: (category: SidebarRecordCategory) => void;
  history: LocalHistoryRecord[];
  orderedSamples: PresetSample[];
  onSelectHistoryItem: (item: LocalHistoryRecord) => void;
  onSelectSample: (sample: PresetSample) => void;
  user: AuthUser | null;
  quota: UserQuotaInfo | null;
  onOpenAuthModal: () => void;
  onLogout: () => void;
}

const RECORD_TABS: SidebarRecordCategory[] = ['uploads', 'samples'];

export function WorkbenchSidebar({
  isMobile,
  activeMode,
  onSwitchMode,
  onNewSession,
  onCollapseSidebar,
  onTriggerUpload,
  onTriggerCamera,
  onOpenReportFromPreview,
  displayResult,
  currentSample,
  activeHistoryId,
  viewStage,
  activeProfileName,
  localSampleSet,
  recordsOpen,
  onToggleRecordsOpen,
  onOpenSamplesList,
  recordCategory,
  onChangeRecordCategory,
  history,
  orderedSamples,
  onSelectHistoryItem,
  onSelectSample,
  user,
  quota,
  onOpenAuthModal,
  onLogout,
}: WorkbenchSidebarProps) {
  const recordTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const sampleListRef = useRef<HTMLDivElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const [samplesHighlight, setSamplesHighlight] = useState(false);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const handleOpenSamplesWithFeedback = () => {
    onOpenSamplesList();
    setSamplesHighlight(true);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setSamplesHighlight(false);
      highlightTimerRef.current = null;
    }, 700);

    const focusFirstSample = () => {
      const container = sampleListRef.current;
      if (!container) return false;
      container.scrollTo({ top: 0, behavior: 'smooth' });
      const firstSampleBtn = container.querySelector<HTMLButtonElement>(
        'button[data-sample-item="true"]'
      );
      if (firstSampleBtn) {
        firstSampleBtn.focus();
        return true;
      }
      return false;
    };

    window.requestAnimationFrame(() => {
      if (!focusFirstSample()) {
        window.requestAnimationFrame(() => {
          focusFirstSample();
        });
      }
    });
  };

  const handleRecordTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % RECORD_TABS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + RECORD_TABS.length) % RECORD_TABS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = RECORD_TABS.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      onChangeRecordCategory(RECORD_TABS[nextIdx]);
      recordTabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-surface)] text-[var(--ink-primary)]">
      {/* 顶部品牌抬头与折叠控制 */}
      <div className="h-14 shrink-0 px-3.5 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)]">
        <Link
          href="/"
          className="flex items-center gap-2 min-w-0 group"
          title="返回食药明鉴首页"
        >
          <KagamiSeal className="h-6 w-6 shrink-0 transition-transform duration-200 group-hover:scale-[1.03]" />
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-serif font-bold text-[14px] tracking-[-0.02em] text-[var(--ink-primary)] whitespace-nowrap">
              食药明鉴
            </span>
            <span
              aria-hidden="true"
              className="h-3 w-px bg-[var(--border-strong)] shrink-0"
            />
            <MediKagamiMark
              size="sm"
              className="text-[12.5px]"
              showPrismUnderline={false}
            />
          </div>
        </Link>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onNewSession}
            title="新建核验"
            aria-label="新建核验"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
          >
            <SquarePen className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onCollapseSidebar}
            title="收起侧边栏"
            aria-label="收起侧边栏"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
          >
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* 桌面端横向拖动的三功能模式选择滑块（移动端改由底部 Gemini 风格切换条承载） */}
      {!isMobile && (
        <div className="shrink-0 px-3 pt-3 pb-3 border-b border-[var(--border-hairline)]">
          <HorizontalModeSlider value={activeMode} onChange={onSwitchMode} />
        </div>
      )}

      {/* 单张当前图片展示槽（移动端展开上传记录后自动隐藏，避免遮挡记录列表） */}
      {(!isMobile || !recordsOpen) && (
        <div className="shrink-0 px-3 py-3 border-b border-[var(--border-hairline)] space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11.5px] font-semibold text-[var(--ink-primary)]">
              当前图片
            </span>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onTriggerUpload}
                title={activeMode === 'meal' ? '上传餐盘照片' : '上传包装或药盒照片'}
                className="inline-flex items-center gap-1 h-6 px-2 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors duration-150"
              >
                <ImagePlus className="h-3 w-3 shrink-0" strokeWidth={1.85} />
                <span>上传</span>
              </button>
              <button
                type="button"
                onClick={onTriggerCamera}
                title="摄像头实时拍照"
                aria-label="摄像头实时拍照"
                className="inline-flex items-center justify-center h-6 w-6 rounded-[5px] bg-[#0B1210] text-[#FBBF24] hover:bg-[#101C18] transition-colors duration-150"
              >
                <Camera className="h-3 w-3 shrink-0" strokeWidth={1.85} />
              </button>
            </div>
          </div>

          {/* 仅展示一张当前选中/上传图片 */}
          {displayResult.imagePreviewDataUrl ? (
            <button
              type="button"
              onClick={onOpenReportFromPreview}
              className="group w-full text-left rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] overflow-hidden hover:border-[#0B1210] transition-colors duration-150"
            >
              <div className="relative aspect-[16/10] w-full bg-[#0B1210]/5">
                <img
                  src={displayResult.imagePreviewDataUrl}
                  alt={displayResult.itemTitle}
                  className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-black/10"
                />
                <span className="absolute top-1.5 left-1.5 rounded-[3px] bg-[#0B1210]/88 px-1.5 py-0.5 text-[10px] font-semibold text-[#F6F5F0]">
                  实拍原图
                </span>
              </div>
              <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                <p className="text-[12px] font-semibold text-[var(--ink-primary)] truncate">
                  {displayResult.itemTitle}
                </p>
                {displayResult.compressionStats && (
                  <span className="font-mono text-[10px] tabular-num text-[var(--ink-secondary)] shrink-0">
                    {formatBytes(displayResult.compressionStats.compressedBytes)}
                  </span>
                )}
              </div>
            </button>
          ) : currentSample ? (
            <button
              type="button"
              onClick={() => onSelectSample(currentSample)}
              className="group w-full text-left rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] overflow-hidden hover:border-[#0B1210] transition-colors duration-150"
            >
              <div className="relative w-full">
                <SamplePackagingVisual
                  sample={currentSample}
                  hasLocalFile={localSampleSet.has(currentSample.assetFile)}
                  compact
                />
                <span className="absolute top-1.5 left-1.5 z-10 rounded-[3px] bg-[#0B1210]/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#F6F5F0]">
                  内置示例
                </span>
              </div>
              <div className="px-2.5 py-2 space-y-1 bg-[var(--bg-surface)]">
                <p className="text-[12px] font-semibold text-[var(--ink-primary)] leading-[1.35] line-clamp-1 group-hover:text-emeraldLab-700 transition-colors duration-150">
                  {currentSample.title}
                </p>
                <p className="text-[10.5px] text-[var(--ink-secondary)] leading-[1.35] truncate">
                  {currentSample.subtitle}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="inline-flex items-center rounded-[2px] bg-alabaster border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)] shrink-0">
                    {currentSample.tag}
                  </span>
                </div>
              </div>
            </button>
          ) : (
            <div className="rounded-[6px] border border-dashed border-[var(--border-strong)] bg-alabaster/70 px-3 py-5 text-center space-y-2">
              <p className="text-[12px] font-semibold text-[var(--ink-primary)] truncate">
                {displayResult.itemTitle}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                当前为文本核验记录，暂无关联图片
              </p>
              <button
                type="button"
                onClick={onTriggerUpload}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[5px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 transition-colors duration-150"
              >
                <ImagePlus className="h-3 w-3 text-emeraldLab-700" />
                <span>上传实拍图片</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-between px-0.5 text-[10.5px] text-[var(--ink-secondary)]">
            <span>在下方记录中切换图片</span>
            <button
              type="button"
              onClick={handleOpenSamplesWithFeedback}
              className="font-medium text-emeraldLab-700 hover:underline underline-offset-2"
            >
              切换示例
            </button>
          </div>
        </div>
      )}

      {/* 默认折叠起来的记录区（内含「我的上传」与「内置示例」两个独立分类） */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-alabaster/35">
        <button
          type="button"
          aria-expanded={recordsOpen}
          title={`我的上传 ${history.length} 条 · 内置示例 ${orderedSamples.length} 组`}
          onClick={onToggleRecordsOpen}
          className={cn(
            'focus-ring-inset shrink-0 w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left border-b border-[var(--border-hairline)] transition-colors duration-200',
            samplesHighlight
              ? 'bg-emeraldLab-50/80'
              : 'bg-alabaster/60 hover:bg-[var(--bg-canvas)]'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <History
              className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0"
              strokeWidth={1.85}
            />
            <span className="text-[12.5px] font-semibold text-[var(--ink-primary)] truncate">
              记录与示例
            </span>
            <span className="rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[10px] tabular-num text-[var(--ink-secondary)]">
              {history.length + orderedSamples.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-[var(--ink-secondary)]">
            {isMobile && recordsOpen ? (
              <span className="text-[11px] font-medium text-emeraldLab-700">
                收起看图
              </span>
            ) : user ? (
              <Cloud
                className="h-3 w-3 text-emeraldLab-700"
                aria-hidden="true"
              />
            ) : (
              <HardDrive className="h-3 w-3" aria-hidden="true" />
            )}
            <ChevronDown
              className={cn(
                'h-4 w-4 transition-transform duration-200',
                recordsOpen && 'rotate-180'
              )}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
        </button>

        {recordsOpen && (
          <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-surface)] overflow-hidden">
            {/* 记录内部分类：我的上传 / 内置示例 */}
            <div
              role="tablist"
              aria-label="记录分类切换"
              className="shrink-0 grid grid-cols-2 border-b border-[var(--border-hairline)] bg-alabaster/65"
            >
              <button
                ref={(el) => {
                  recordTabRefs.current[0] = el;
                }}
                type="button"
                role="tab"
                aria-selected={recordCategory === 'uploads'}
                tabIndex={recordCategory === 'uploads' ? 0 : -1}
                onKeyDown={(e) => handleRecordTabKeyDown(e, 0)}
                onClick={() => onChangeRecordCategory('uploads')}
                className={cn(
                  'focus-ring-inset focus-visible:z-10 relative py-2 px-2 text-[11.5px] font-semibold transition-colors duration-150 flex items-center justify-center gap-1.5',
                  recordCategory === 'uploads'
                    ? 'text-[var(--ink-primary)] bg-[var(--bg-surface)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                )}
              >
                <span>我的上传</span>
                <span className="font-mono text-[10px] tabular-num text-[var(--ink-secondary)]">
                  {history.length}
                </span>
                {recordCategory === 'uploads' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar"
                  />
                )}
              </button>

              <button
                ref={(el) => {
                  recordTabRefs.current[1] = el;
                }}
                type="button"
                role="tab"
                aria-selected={recordCategory === 'samples'}
                tabIndex={recordCategory === 'samples' ? 0 : -1}
                onKeyDown={(e) => handleRecordTabKeyDown(e, 1)}
                onClick={() => onChangeRecordCategory('samples')}
                className={cn(
                  'focus-ring-inset focus-visible:z-10 relative py-2 px-2 text-[11.5px] font-semibold transition-[background-color,color,box-shadow] duration-200 flex items-center justify-center gap-1.5 border-l border-[var(--border-hairline)]',
                  samplesHighlight
                    ? 'bg-emeraldLab-50 text-emeraldLab-900 ring-1 ring-inset ring-emeraldLab-500/45'
                    : recordCategory === 'samples'
                    ? 'text-[var(--ink-primary)] bg-[var(--bg-surface)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                )}
              >
                <span>内置示例</span>
                <span className="font-mono text-[10px] tabular-num text-[var(--ink-secondary)]">
                  {orderedSamples.length}
                </span>
                {recordCategory === 'samples' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar"
                  />
                )}
              </button>
            </div>

            {/* 分类列表内容 */}
            <div
              ref={sampleListRef}
              className={cn(
                'flex-1 min-h-0 overflow-y-auto overlay-scroll transition-[background-color,box-shadow] duration-200',
                samplesHighlight &&
                  recordCategory === 'samples' &&
                  'bg-emeraldLab-50/40 ring-2 ring-inset ring-emeraldLab-500/40'
              )}
            >
              {recordCategory === 'uploads' ? (
                history.length === 0 ? (
                  <p className="px-3.5 py-5 text-[11.5px] text-[var(--ink-secondary)] leading-[1.55]">
                    暂无上传与核验记录。上传实拍图片或完成检测后将自动归档于此。
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {history.slice(0, 20).map((item) => {
                      const meta = getRiskMeta(item.overallRisk);
                      const isActiveHistory =
                        viewStage === 'report' &&
                        (activeHistoryId === item.id ||
                          (currentSample !== null &&
                            Boolean(item.sampleId) &&
                            currentSample.id === item.sampleId &&
                            activeProfileName === item.profileName));

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectHistoryItem(item)}
                          className={cn(
                            'focus-ring-inset group w-full text-left flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-[11.5px] transition-colors duration-150',
                            isActiveHistory
                              ? 'bg-[var(--bg-canvas)] border-l-2 border-l-[#0B1210]'
                              : 'hover:bg-alabaster/70'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {item.thumbnailDataUrl ? (
                              <img
                                src={item.thumbnailDataUrl}
                                alt={item.itemTitle}
                                className="h-7 w-7 rounded-[3px] object-cover outline outline-1 -outline-offset-1 outline-black/10 shrink-0"
                              />
                            ) : (
                              <span className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] shrink-0">
                                {item.mode === 'drug' ? (
                                  <Pill className="h-3.5 w-3.5" />
                                ) : item.mode === 'meal' ? (
                                  <Flame className="h-3.5 w-3.5" />
                                ) : (
                                  <Utensils className="h-3.5 w-3.5" />
                                )}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-[var(--ink-primary)] truncate group-hover:text-emeraldLab-700 transition-colors duration-150">
                                {item.itemTitle}
                              </p>
                              <p className="text-[10px] text-[var(--ink-secondary)] truncate">
                                {item.profileName}
                              </p>
                            </div>
                          </div>
                          <span
                            className={cn(
                              'shrink-0 rounded-[2px] px-1.5 py-0.5 text-[10px] font-semibold',
                              meta.colorBg,
                              meta.colorText
                            )}
                          >
                            {meta.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {orderedSamples.map((sample) => {
                    const isSelected = currentSample?.id === sample.id;
                    const dotClass =
                      sample.badgeColor === 'rose'
                        ? 'bg-risk-danger'
                        : sample.badgeColor === 'amber'
                        ? 'bg-risk-caution'
                        : 'bg-risk-safe';

                    return (
                      <button
                        key={sample.id}
                        type="button"
                        data-sample-item="true"
                        onClick={() => onSelectSample(sample)}
                        className={cn(
                          'focus-ring-inset group w-full text-left flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-[11.5px] transition-colors duration-150',
                          isSelected
                            ? 'bg-[var(--bg-canvas)] border-l-2 border-l-[#0B1210]'
                            : 'hover:bg-alabaster/70'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 shrink-0">
                            <SamplePackagingVisual
                              sample={sample}
                              hasLocalFile={localSampleSet.has(sample.assetFile)}
                              compact
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'h-1.5 w-1.5 rounded-full shrink-0',
                                  dotClass
                                )}
                              />
                              <p className="font-medium text-[var(--ink-primary)] truncate group-hover:text-emeraldLab-700 transition-colors duration-150">
                                {sample.title}
                              </p>
                            </div>
                            <p className="text-[10px] text-[var(--ink-secondary)] truncate pl-3">
                              {sample.tag}
                            </p>
                          </div>
                        </div>

                        {isSelected && (
                          <Check
                            className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0"
                            strokeWidth={2.4}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 端侧小向量模型缓存状态（bge-small-zh-v1.5 q8） */}
      <LocalVectorBadge />

      {/* 侧边栏底部：账号身份 / 登录与退出入口 */}
      <div
        className={cn(
          'shrink-0 border-t border-[var(--border-hairline)] px-3 pt-2.5 flex items-center justify-between gap-2 bg-[var(--bg-surface)]',
          isMobile
            ? 'pb-[max(0.625rem,env(safe-area-inset-bottom))]'
            : 'pb-2.5'
        )}
      >
        {user ? (
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B1210] text-[12px] font-bold text-[#F6F5F0] ring-2 ring-emeraldLab-500/40">
              {user.displayName.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 leading-tight">
              <p className="text-[12.5px] font-semibold text-[var(--ink-primary)] truncate">
                {user.displayName}
              </p>
              <p className="text-[10.5px] font-mono tabular-num text-emeraldLab-700 truncate">
                {quota ? `今日额度 ${quota.remaining}/${quota.limit}` : '已登录'}
              </p>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="flex items-center gap-2.5 min-w-0 flex-1 rounded-[6px] px-1.5 py-1 text-left hover:bg-[var(--bg-canvas)] transition-colors duration-150"
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B1210] text-[#FBBF24]">
              <LogIn className="h-3.5 w-3.5" strokeWidth={1.9} />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="text-[12.5px] font-semibold text-[var(--ink-primary)] truncate">
                登录 / 演示体验
              </p>
              <p className="text-[10.5px] text-[var(--ink-secondary)] truncate">
                解锁拍照识图与云同步
              </p>
            </div>
          </button>
        )}

        {user && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onLogout}
              title="退出登录"
              aria-label="退出登录"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-risk-danger transition-colors duration-150 enabled:active:scale-[0.96]"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
