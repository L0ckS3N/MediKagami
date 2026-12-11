'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Camera,
  Clock,
  FileText,
  ImagePlus,
  Pill,
  Send,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import {
  analyzeCustomTextInput,
  runDeterministicAnalysis,
} from '@/lib/deterministic-engine';
import { compressDataUrl, compressImageFile } from '@/lib/image-utils';
import {
  buildMedicationIcs,
  cn,
  formatBytes,
  getRiskMeta,
  triggerFileDownload,
} from '@/lib/utils';
import { useMediLensStore } from '@/store/useMediLensStore';
import type { AnalysisResult, PresetSample, RagReference } from '@/types/medilens';
import { CameraScannerModal } from './CameraScannerModal';
import { ConflictGraph } from './ConflictGraph';
import { FamilyDrawer } from './FamilyDrawer';
import { FamilyProfileBar } from './FamilyProfileBar';
import { IngredientWall } from './IngredientWall';
import { PrivacyRedactionModal } from './PrivacyRedactionModal';
import { SharePosterModal } from './SharePosterModal';
import { SpecimenGallery } from './SpecimenGallery';
import { VerdictHeroCard } from './VerdictHeroCard';

const NutritionGaugeChart = dynamic(
  () => import('./NutritionGaugeChart').then((m) => m.NutritionGaugeChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[240px] rounded-[26px] bg-ivory border border-black/10 p-6 animate-pulse flex items-center justify-center text-xs text-[#667771]">
        正在加载营养占比图表…
      </div>
    ),
  }
);

type InputOrigin =
  | { type: 'sample'; sample: PresetSample }
  | {
      type: 'custom';
      rawText: string;
      mode: 'food' | 'drug';
      imagePreviewDataUrl?: string;
      compressionStats?: AnalysisResult['compressionStats'];
    };

export function WorkbenchShell() {
  const {
    profiles,
    activeProfileId,
    activeMode,
    history,
    hydrate,
    setActiveProfileId,
    setActiveMode,
    recordHistory,
  } = useMediLensStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [selectedCitation, setSelectedCitation] = useState<RagReference | null>(null);

  const [currentOrigin, setCurrentOrigin] = useState<InputOrigin>({
    type: 'sample',
    sample: PRESET_SAMPLES[0],
  });

  const [customInput, setCustomInput] = useState('');
  const [pendingUpload, setPendingUpload] = useState<{
    dataUrl: string;
    originalBytes: number;
    compressedBytes: number;
  } | null>(null);
  const [redactionOpen, setRedactionOpen] = useState(false);

  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpMessages, setFollowUpMessages] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; actionIcs?: boolean }>
  >([]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // 支持从首页带参跳转指定示例（例如 /workbench?sample=sample-cold-meds）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sampleId = params.get('sample');
    if (!sampleId) return;
    const matched = PRESET_SAMPLES.find((s) => s.id === sampleId);
    if (matched) {
      setActiveMode(matched.mode);
      setCurrentOrigin({ type: 'sample', sample: matched });
      if (matched.defaultFocusProfileId) {
        setActiveProfileId(matched.defaultFocusProfileId);
      }
    }
  }, [setActiveMode, setActiveProfileId]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  const result: AnalysisResult = useMemo(() => {
    if (currentOrigin.type === 'sample') {
      const s = currentOrigin.sample;
      return runDeterministicAnalysis({
        mode: s.mode,
        itemTitle: s.title,
        itemSubtitle: s.subtitle,
        extractedItems: s.extractedItems,
        drugItems: s.drugItems,
        nutrition: s.nutrition,
        profile: activeProfile,
      });
    }
    return analyzeCustomTextInput(
      currentOrigin.rawText,
      currentOrigin.mode,
      activeProfile,
      currentOrigin.imagePreviewDataUrl,
      currentOrigin.compressionStats
    );
  }, [currentOrigin, activeProfile]);

  const handleSelectSample = (sample: PresetSample) => {
    setActiveMode(sample.mode);
    setCurrentOrigin({ type: 'sample', sample });
    setFollowUpMessages([]);

    const previewRes = runDeterministicAnalysis({
      mode: sample.mode,
      itemTitle: sample.title,
      itemSubtitle: sample.subtitle,
      extractedItems: sample.extractedItems,
      drugItems: sample.drugItems,
      nutrition: sample.nutrition,
      profile: activeProfile,
    });
    void recordHistory({
      id: `hist-${sample.id}-${Date.now()}`,
      createdAt: Date.now(),
      mode: sample.mode,
      itemTitle: sample.title,
      profileName: activeProfile.name,
      overallRisk: previewRes.overallRisk,
      sampleId: sample.id,
    });
  };

  const handleCustomSubmit = (
    e?: React.FormEvent,
    presetText?: string,
    forceMode?: 'food' | 'drug'
  ) => {
    if (e) e.preventDefault();
    const text = (presetText ?? customInput).trim();
    if (!text) return;
    const modeToUse = forceMode ?? activeMode;
    setActiveMode(modeToUse);
    setCurrentOrigin({
      type: 'custom',
      rawText: text,
      mode: modeToUse,
    });
    setFollowUpMessages([]);

    const previewRes = analyzeCustomTextInput(text, modeToUse, activeProfile);
    void recordHistory({
      id: `hist-custom-${Date.now()}`,
      createdAt: Date.now(),
      mode: modeToUse,
      itemTitle: previewRes.itemTitle,
      profileName: activeProfile.name,
      overallRisk: previewRes.overallRisk,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPendingUpload({
        dataUrl: compressed.dataUrl,
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
      });
      setRedactionOpen(true);
    } catch {
      // ignore invalid file
    } finally {
      e.target.value = '';
    }
  };

  const handleCameraCapture = async (rawDataUrl: string) => {
    setCameraOpen(false);
    try {
      const compressed = await compressDataUrl(rawDataUrl);
      setPendingUpload({
        dataUrl: compressed.dataUrl,
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
      });
      setRedactionOpen(true);
    } catch {
      // ignore
    }
  };

  const finalizeUploadedImage = (finalDataUrl: string, wasRedacted: boolean) => {
    setRedactionOpen(false);
    const stats = pendingUpload
      ? {
          originalBytes: pendingUpload.originalBytes,
          compressedBytes: pendingUpload.compressedBytes,
          redacted: wasRedacted,
        }
      : undefined;

    const fallbackText =
      customInput.trim() ||
      (activeMode === 'drug'
        ? '999感冒灵颗粒 + 泰诺酚麻美敏片'
        : '西柚浓缩汁、果葡糖浆、脱氢乙酸钠、乙酰磺胺酸钾');

    setCurrentOrigin({
      type: 'custom',
      rawText: fallbackText,
      mode: activeMode,
      imagePreviewDataUrl: finalDataUrl,
      compressionStats: stats,
    });
    setFollowUpMessages([]);

    const previewRes = analyzeCustomTextInput(
      fallbackText,
      activeMode,
      activeProfile,
      finalDataUrl,
      stats
    );
    void recordHistory({
      id: `hist-img-${Date.now()}`,
      createdAt: Date.now(),
      mode: activeMode,
      itemTitle: `图片检测：${previewRes.itemTitle}`,
      profileName: activeProfile.name,
      overallRisk: previewRes.overallRisk,
      thumbnailDataUrl: finalDataUrl,
    });
    setPendingUpload(null);
  };

  const handleFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUpInput.trim();
    if (!q) return;
    setFollowUpInput('');

    if (
      q.includes('半瓶') ||
      q.includes('过量') ||
      q.includes('呼吸困难') ||
      q.includes('休克')
    ) {
      handleCustomSubmit(undefined, q, 'drug');
      return;
    }

    const asksSchedule =
      q.includes('提醒') || q.includes('日历') || q.includes('几点');
    let reply = '';
    if (asksSchedule) {
      reply = `已为「${activeProfile.name}」准备好 7 日服药提醒日程，点击下方按钮即可直接导入手机系统日历。`;
    } else if (result.conflicts.length > 0) {
      reply = `针对「${activeProfile.name}」，本品存在【${result.conflicts[0].headline}】，不建议自行减量或间隔同服，建议优先选择更安全的替代方案：${result.saferAlternatives[0]}`;
    } else {
      reply = `结合「${activeProfile.name}」的每日参考上限（糖 ≤${activeProfile.dailyLimits.sugarGrams}g、钠 ≤${activeProfile.dailyLimits.sodiumMg}mg），建议：${result.aiRecommendations[0]}`;
    }

    setFollowUpMessages((prev) => [
      ...prev,
      { role: 'user', text: q },
      { role: 'assistant', text: reply, actionIcs: asksSchedule },
    ]);
  };

  return (
    <section className="relative pt-24 pb-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-5 sm:space-y-6">
        {/* 1. 顶部家庭成员切换栏 */}
        <FamilyProfileBar
          profiles={profiles}
          activeProfileId={activeProfile.id}
          onSelectProfile={setActiveProfileId}
          onOpenDrawer={() => setDrawerOpen(true)}
        />

        {/* 2. 主双栏工作台 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* 左侧：输入与示例区 */}
          <div className="lg:col-span-5 space-y-5 min-w-0">
            <div className="rounded-[26px] bg-ivory border border-black/10 p-4 sm:p-5 shadow-sm space-y-5">
              {/* 检测模式切换 */}
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-alabaster p-1.5 border border-black/[0.06]">
                <button
                  type="button"
                  onClick={() => setActiveMode('food')}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-semibold transition-all',
                    activeMode === 'food'
                      ? 'bg-[#0F1916] text-white shadow-sm'
                      : 'text-[#4A5954] hover:text-[#0F1916]'
                  )}
                >
                  <Utensils className="h-4 w-4 shrink-0" />
                  <span>食品配料</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMode('drug')}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-semibold transition-all',
                    activeMode === 'drug'
                      ? 'bg-[#0F1916] text-white shadow-sm'
                      : 'text-[#4A5954] hover:text-[#0F1916]'
                  )}
                >
                  <Pill className="h-4 w-4 shrink-0" />
                  <span>多药检测</span>
                </button>
              </div>

              {/* 图片上传与拍照 */}
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-black/15 bg-alabaster/70 p-3.5 sm:p-4 text-center hover:border-emeraldLab-600 hover:bg-emeraldLab-50/40 transition-all"
                >
                  <div className="h-9 w-9 rounded-xl bg-white border border-black/10 flex items-center justify-center text-emeraldLab-700 group-hover:scale-105 transition-transform">
                    <ImagePlus className="h-4 w-4" />
                  </div>
                  <span className="text-xs font-bold text-[#0F1916]">
                    上传包装 / 药盒
                  </span>
                  <span className="text-[11px] text-[#667771]">支持本地涂抹隐私</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-black/15 bg-alabaster/70 p-3.5 sm:p-4 text-center hover:border-emeraldLab-600 hover:bg-emeraldLab-50/40 transition-all"
                >
                  <div className="h-9 w-9 rounded-xl bg-[#0F1916] flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-transform">
                    <Camera className="h-4 w-4" />
                  </div>
                  <span className="text-xs font-bold text-[#0F1916]">
                    摄像头拍照
                  </span>
                  <span className="text-[11px] text-[#667771]">对准配料或药盒</span>
                </button>
              </div>

              {/* 手动输入检测 */}
              <form onSubmit={handleCustomSubmit} className="space-y-2.5">
                <label className="font-semibold text-xs text-[#0F1916] inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" />
                  输入配料或药品名称
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder={
                      activeMode === 'drug'
                        ? '输入药名，如：布洛芬缓释胶囊'
                        : '输入配料，如：脱氢乙酸钠、西柚汁'
                    }
                    className="flex-1 min-w-0 rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-xs focus:border-emeraldLab-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-[#0F1916] px-4 py-2.5 text-xs font-semibold text-white hover:bg-emeraldLab-700 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    检测
                  </button>
                </div>

                {/* 快捷填入提示 */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#667771]">
                  <span>快捷输入：</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomInput('布洛芬缓释胶囊');
                      handleCustomSubmit(undefined, '布洛芬缓释胶囊', 'drug');
                    }}
                    className="rounded-lg bg-alabaster border border-black/10 px-2 py-0.5 text-[#2E3C37] hover:bg-white transition-colors"
                  >
                    布洛芬缓释胶囊
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomInput('脱氢乙酸钠、果葡糖浆、安赛蜜');
                      handleCustomSubmit(
                        undefined,
                        '脱氢乙酸钠、果葡糖浆、安赛蜜',
                        'food'
                      );
                    }}
                    className="rounded-lg bg-alabaster border border-black/10 px-2 py-0.5 text-[#2E3C37] hover:bg-white transition-colors"
                  >
                    脱氢乙酸钠 · 安赛蜜
                  </button>
                </div>
              </form>

              <div className="border-t border-black/[0.08] pt-4">
                <SpecimenGallery
                  samples={PRESET_SAMPLES}
                  activeSampleId={
                    currentOrigin.type === 'sample' ? currentOrigin.sample.id : null
                  }
                  onSelectSample={handleSelectSample}
                />
              </div>
            </div>

            {/* 本地最近检测记录 */}
            {history.length > 0 && (
              <div className="rounded-[24px] bg-ivory border border-black/10 p-4 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#0F1916] inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" />
                    最近记录
                  </span>
                  <span className="text-[11px] text-[#667771]">仅保存在本机</span>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {history.slice(0, 5).map((item) => {
                    const meta = getRiskMeta(item.overallRisk);
                    const matchedSample = item.sampleId
                      ? PRESET_SAMPLES.find((s) => s.id === item.sampleId)
                      : undefined;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={!matchedSample}
                        onClick={() => matchedSample && handleSelectSample(matchedSample)}
                        className={cn(
                          'w-full text-left flex items-center justify-between gap-2 rounded-xl bg-alabaster px-3 py-2 text-xs border border-black/[0.05] transition-colors',
                          matchedSample && 'hover:bg-white hover:border-black/15'
                        )}
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F1916] truncate">
                            {item.itemTitle}
                          </p>
                          <p className="text-[10px] text-[#667771]">
                            成员：{item.profileName}
                          </p>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold',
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
              </div>
            )}
          </div>

          {/* 右侧：检测报告区 */}
          <div className="lg:col-span-7 space-y-5 min-w-0">
            {/* 本地上传图缩略预览 */}
            {result.imagePreviewDataUrl && (
              <div className="rounded-2xl bg-ivory border border-black/10 p-3 flex items-center gap-3.5 shadow-sm">
                <img
                  src={result.imagePreviewDataUrl}
                  alt="已上传图片预览"
                  className="h-14 w-14 rounded-xl object-cover border border-black/10 shrink-0"
                />
                <div className="min-w-0 text-xs space-y-0.5">
                  <p className="font-semibold text-[#0F1916]">
                    已上传图片（仅保存在本机）
                  </p>
                  {result.compressionStats && (
                    <p className="text-[11px] text-[#5B6B65]">
                      {result.compressionStats.redacted ? '已完成隐私涂抹 · ' : ''}
                      大小 {formatBytes(result.compressionStats.compressedBytes)}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* 1. 核心安全结论卡 */}
            <VerdictHeroCard
              result={result}
              onOpenPoster={() => setPosterOpen(true)}
            />

            {/* 2. 冲突风险提醒 */}
            <ConflictGraph
              conflicts={result.conflicts}
              onSelectCitation={(ref) => setSelectedCitation(ref)}
            />

            {/* 3. 营养摄入占比 */}
            <NutritionGaugeChart result={result} />

            {/* 4. 配料与成分明细 */}
            <IngredientWall
              ingredients={result.ingredients}
              selectedCitation={selectedCitation}
              onSelectCitation={setSelectedCitation}
            />

            {/* 5. 针对当前报告继续提问 */}
            {!result.emergencyIntercept?.triggered && (
              <div className="rounded-[24px] bg-ivory border border-black/10 p-5 shadow-sm space-y-3">
                <h4 className="text-sm font-bold text-[#0F1916]">继续提问</h4>

                {followUpMessages.length > 0 && (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {followUpMessages.map((msg, i) => (
                      <div
                        key={i}
                        className={cn(
                          'rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed',
                          msg.role === 'user'
                            ? 'bg-[#0F1916] text-white ml-6 sm:ml-10'
                            : 'bg-alabaster border border-black/[0.07] text-[#25342F] mr-4 sm:mr-8'
                        )}
                      >
                        <p>{msg.text}</p>
                        {msg.actionIcs && (
                          <button
                            type="button"
                            onClick={() => {
                              const ics = buildMedicationIcs({
                                medTitle: result.itemTitle,
                                profileName: result.profileSnapshotName,
                                note: result.verdictTitle,
                              });
                              triggerFileDownload(
                                ics,
                                `medikagami-${result.profileSnapshotName}-提醒.ics`,
                                'text/calendar;charset=utf-8'
                              );
                            }}
                            className="mt-2 inline-flex items-center gap-1 rounded-lg bg-emeraldLab-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emeraldLab-600"
                          >
                            下载手机提醒日历 (.ics)
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleFollowUp} className="flex gap-2">
                  <input
                    type="text"
                    value={followUpInput}
                    onChange={(e) => setFollowUpInput(e.target.value)}
                    placeholder={`例：“${activeProfile.name}隔两小时后能吃吗？” 或 “生成一周服药提醒”`}
                    className="flex-1 min-w-0 rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-xs focus:border-emeraldLab-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emeraldLab-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emeraldLab-600 transition-colors"
                  >
                    <Send className="h-3.5 w-3.5 shrink-0" />
                    提问
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 抽屉与弹窗 */}
      <FamilyDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />

      {cameraOpen && (
        <CameraScannerModal
          onClose={() => setCameraOpen(false)}
          onCapture={(dataUrl) => void handleCameraCapture(dataUrl)}
        />
      )}

      {redactionOpen && pendingUpload && (
        <PrivacyRedactionModal
          imageUrl={pendingUpload.dataUrl}
          onCancel={() => finalizeUploadedImage(pendingUpload.dataUrl, false)}
          onConfirm={(redactedUrl, wasRedacted) =>
            finalizeUploadedImage(redactedUrl, wasRedacted)
          }
        />
      )}

      {posterOpen && (
        <SharePosterModal result={result} onClose={() => setPosterOpen(false)} />
      )}
    </section>
  );
}
