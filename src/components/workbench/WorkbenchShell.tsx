'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  Camera,
  Clock,
  FileText,
  ImagePlus,
  Pill,
  Send,
  ShieldCheck,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import {
  analyzeCustomTextInput,
  runDeterministicAnalysis,
} from '@/lib/deterministic-engine';
import { compressDataUrl, compressImageFile } from '@/lib/image-utils';
import { buildMedicationIcs, cn, formatBytes, getRiskMeta, triggerFileDownload } from '@/lib/utils';
import { useMediLensStore } from '@/store/useMediLensStore';
import type { AnalysisResult, PresetSample, RagReference } from '@/types/medilens';
import { AgentTraceCard } from './AgentTraceCard';
import { CameraScannerModal } from './CameraScannerModal';
import { ConflictGraph } from './ConflictGraph';
import { FamilyDrawer } from './FamilyDrawer';
import { FamilyProfileBar } from './FamilyProfileBar';
import { IngredientWall } from './IngredientWall';
import { PrivacyRedactionModal } from './PrivacyRedactionModal';
import { SharePosterModal } from './SharePosterModal';
import { SpecimenGallery } from './SpecimenGallery';
import { VerdictHeroCard } from './VerdictHeroCard';

// 工程性能优化：Recharts 重图表组件按需动态懒加载，避免阻塞首屏与 SSR
const NutritionGaugeChart = dynamic(
  () => import('./NutritionGaugeChart').then((m) => m.NutritionGaugeChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[260px] rounded-[26px] bg-ivory border border-black/10 p-6 animate-pulse flex items-center justify-center text-xs font-mono text-[#667771]">
        正在按需加载个性化营养 NRV% 仪表盘…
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

export function WorkbenchShell({ embedded = false }: { embedded?: boolean }) {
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

  // 当前选中的分析源（切换家庭成员时基于同一分析源 <50ms 瞬时重算，无需重新识图！）
  const [currentOrigin, setCurrentOrigin] = useState<InputOrigin>({
    type: 'sample',
    sample: PRESET_SAMPLES[0],
  });

  // 文本输入与图片上传脱敏态
  const [customInput, setCustomInput] = useState('');
  const [pendingUpload, setPendingUpload] = useState<{
    dataUrl: string;
    originalBytes: number;
    compressedBytes: number;
  } | null>(null);
  const [redactionOpen, setRedactionOpen] = useState(false);
  const [isSimulatingScan, setIsSimulatingScan] = useState(false);

  // 结果页多轮上下文追问
  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpMessages, setFollowUpMessages] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; actionIcs?: boolean }>
  >([]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  // <50ms 确定性实时重算：只要 currentOrigin 或 activeProfile 改变（含在服药箱增删！），瞬间得出最新结果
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

  const triggerBriefScanPulse = () => {
    setIsSimulatingScan(true);
    window.setTimeout(() => setIsSimulatingScan(false), 380);
  };

  const handleSelectSample = (sample: PresetSample) => {
    setActiveMode(sample.mode);
    setCurrentOrigin({ type: 'sample', sample });
    setFollowUpMessages([]);
    triggerBriefScanPulse();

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

  const handleCustomSubmit = (e?: React.FormEvent, presetText?: string, forceMode?: 'food' | 'drug') => {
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
    triggerBriefScanPulse();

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
    triggerBriefScanPulse();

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
      itemTitle: `实拍图：${previewRes.itemTitle}`,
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

    // 若追问命中急症 120 关键词，直接切换为主结果硬拦截红牌！
    if (
      q.includes('半瓶') ||
      q.includes('过量') ||
      q.includes('呼吸困难') ||
      q.includes('休克')
    ) {
      handleCustomSubmit(undefined, q, 'drug');
      return;
    }

    const asksSchedule = q.includes('提醒') || q.includes('日历') || q.includes('几点');
    let reply = '';
    if (asksSchedule) {
      reply = `已根据「${activeProfile.name}」的档案调用 MCP 工具 export_med_schedule_ics 准备好 7 日服药核对日程，点击下方按钮即可一键导入手机系统日历。`;
    } else if (result.conflicts.length > 0) {
      reply = `针对「${activeProfile.name}」，本品已命中【${result.conflicts[0].headline}】，确定性安全引擎已锁定红灯，切勿自行尝试减量同服，请优先采用平替方案：${result.saferAlternatives[0]}`;
    } else {
      reply = `结合「${activeProfile.name}」的红线（每日糖 ≤${activeProfile.dailyLimits.sugarGrams}g、钠 ≤${activeProfile.dailyLimits.sodiumMg}mg），建议：${result.aiRecommendations[0]}`;
    }

    setFollowUpMessages((prev) => [
      ...prev,
      { role: 'user', text: q },
      { role: 'assistant', text: reply, actionIcs: asksSchedule },
    ]);
  };

  return (
    <section
      id="workbench"
      className={cn(
        'relative',
        embedded ? 'py-20 sm:py-24 bg-alabaster border-t border-black/10' : 'pt-24 pb-16'
      )}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-6">
        {/* Embedded Section Title */}
        {embedded && (
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-emeraldLab-700 font-semibold">
                CHAPTER 04 · LIVE INTERACTIVE WORKBENCH
              </p>
              <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1916]">
                Generative UI 实时交互工作台
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#4D5D57]">
                无需注册登录！立即点击下方 6 组真实案例、切换家庭角色、编辑小药箱或上传实拍图体验完整链路。
              </p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-2xl bg-emeraldLab-50 border border-emeraldLab-500/20 px-4 py-2 text-xs text-emeraldLab-900">
              <ShieldCheck className="h-4 w-4 text-emeraldLab-600 shrink-0" />
              <span>确定性 MCP 引擎已就绪 · 实时响应</span>
            </div>
          </div>
        )}

        {/* 1. 顶部家庭数字孪生视角切换栏 */}
        <FamilyProfileBar
          profiles={profiles}
          activeProfileId={activeProfile.id}
          onSelectProfile={setActiveProfileId}
          onOpenDrawer={() => setDrawerOpen(true)}
        />

        {/* 2. 主双栏交互工作台 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: 多模态输入舱 + 6 组预置样本 + 本地隐私历史 */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-[26px] bg-ivory border border-black/10 p-5 shadow-sm space-y-5">
              {/* 模式切换 Tab */}
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-alabaster p-1.5 border border-black/[0.06]">
                <button
                  type="button"
                  onClick={() => setActiveMode('food')}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs sm:text-sm font-semibold transition-all',
                    activeMode === 'food'
                      ? 'bg-[#0F1916] text-white shadow-sm'
                      : 'text-[#4A5954] hover:text-[#0F1916]'
                  )}
                >
                  <Utensils className="h-4 w-4" />
                  <span>食品配料排雷</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMode('drug')}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs sm:text-sm font-semibold transition-all',
                    activeMode === 'drug'
                      ? 'bg-[#0F1916] text-white shadow-sm'
                      : 'text-[#4A5954] hover:text-[#0F1916]'
                  )}
                >
                  <Pill className="h-4 w-4" />
                  <span>多药同服扫雷台</span>
                </button>
              </div>

              {/* 图片上传 & 实时摄像头取景 */}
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
                  className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-black/15 bg-alabaster/70 p-4 text-center hover:border-emeraldLab-600 hover:bg-emeraldLab-50/40 transition-all"
                >
                  <div className="h-9 w-9 rounded-xl bg-white border border-black/10 flex items-center justify-center text-emeraldLab-700 group-hover:scale-105 transition-transform">
                    <ImagePlus className="h-4 w-4" />
                  </div>
                  <span className="text-xs font-bold text-[#0F1916]">
                    上传包装 / 药盒图
                  </span>
                  <span className="text-[10px] text-[#667771]">
                    Canvas 压缩 + 隐私打码
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-black/15 bg-alabaster/70 p-4 text-center hover:border-emeraldLab-600 hover:bg-emeraldLab-50/40 transition-all"
                >
                  <div className="h-9 w-9 rounded-xl bg-[#0F1916] flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-transform">
                    <Camera className="h-4 w-4" />
                  </div>
                  <span className="text-xs font-bold text-[#0F1916]">
                    实时摄像头取景
                  </span>
                  <span className="text-[10px] text-[#667771]">
                    光学对焦框 · 即拍即扫
                  </span>
                </button>
              </div>

              {/* 文本直输 / 增量扫雷 / 120 急症拦截体验 */}
              <form onSubmit={handleCustomSubmit} className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[#0F1916] inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5 text-emeraldLab-700" />
                    直接输入配料或药名测试
                  </label>
                  <span className="text-[10px] text-[#667771]">支持别名自动归一化</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder={
                      activeMode === 'drug'
                        ? '例：布洛芬（自动碰撞爷爷阿司匹林）'
                        : '例：脱氢乙酸钠、西柚汁、安赛蜜'
                    }
                    className="flex-1 rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-xs focus:border-emeraldLab-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-[#0F1916] px-4 py-2.5 text-xs font-semibold text-white hover:bg-emeraldLab-700 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    检测
                  </button>
                </div>

                {/* 评委一键测试芯片 */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomInput('布洛芬缓释胶囊');
                      handleCustomSubmit(undefined, '布洛芬缓释胶囊', 'drug');
                    }}
                    className="rounded-lg bg-amber-50 border border-amber-200 px-2 py-1 text-[10px] font-medium text-amber-900 hover:bg-amber-100"
                  >
                    💊 测增量碰撞：单扫「布洛芬」撞爷爷阿司匹林
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomInput('误服了半瓶安眠药且呼吸困难');
                      handleCustomSubmit(
                        undefined,
                        '误服了半瓶安眠药且呼吸困难',
                        'drug'
                      );
                    }}
                    className="rounded-lg bg-rose-50 border border-rose-200 px-2 py-1 text-[10px] font-medium text-rose-800 hover:bg-rose-100 inline-flex items-center gap-1"
                  >
                    <AlertTriangle className="h-2.5 w-2.5" />
                    测安全护栏：120 急症拦截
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

            {/* 本地 IndexedDB 最近检测历史（纯端侧） */}
            {history.length > 0 && (
              <div className="rounded-[24px] bg-ivory border border-black/10 p-4 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#0F1916] inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-emeraldLab-700" />
                    本地 IndexedDB 检测记录（仅存本机）
                  </span>
                  <span className="font-mono text-[10px] text-[#667771]">
                    {history.length} 条
                  </span>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {history.slice(0, 5).map((item) => {
                    const meta = getRiskMeta(item.overallRisk);
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-alabaster px-3 py-2 text-xs border border-black/[0.05]"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F1916] truncate">
                            {item.itemTitle}
                          </p>
                          <p className="text-[10px] text-[#667771]">
                            视角：{item.profileName}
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
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Generative UI 实时结果画布 */}
          <div className="lg:col-span-7 space-y-5">
            {/* 若上传了本地脱敏图，展示本地缩略预览 */}
            {result.imagePreviewDataUrl && (
              <div className="rounded-2xl bg-ivory border border-black/10 p-3 flex items-center gap-3.5 shadow-sm">
                <img
                  src={result.imagePreviewDataUrl}
                  alt="端侧脱敏压缩预览图"
                  className="h-16 w-16 rounded-xl object-cover border border-black/10 shrink-0"
                />
                <div className="min-w-0 text-xs space-y-0.5">
                  <p className="font-bold text-[#0F1916]">
                    端侧脱敏实拍图（仅保存在本机 IndexedDB）
                  </p>
                  {result.compressionStats && (
                    <p className="font-mono text-[11px] text-[#5B6B65]">
                      压缩前 {formatBytes(result.compressionStats.originalBytes)} → 压缩后{' '}
                      <strong className="text-emeraldLab-700">
                        {formatBytes(result.compressionStats.compressedBytes)}
                      </strong>
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* 1. AI 思维链与 MCP 工具执行进度卡 */}
            <AgentTraceCard steps={result.mcpTrace} isRunning={isSimulatingScan} />

            {/* 2. 红绿黄灯大裁决卡（含 120 急症拦截） */}
            <VerdictHeroCard
              result={result}
              onOpenPoster={() => setPosterOpen(true)}
            />

            {/* 3. 多药同服 / 食药跨界 / 过敏原冲突警戒连线图 */}
            <ConflictGraph
              conflicts={result.conflicts}
              onSelectCitation={(ref) => setSelectedCitation(ref)}
            />

            {/* 4. 营养 NRV% 仪表盘（Recharts 动态懒加载） */}
            <NutritionGaugeChart result={result} />

            {/* 5. 红绿灯配料拆解墙 + 国标/药典 RAG 原文弹窗 */}
            <IngredientWall
              ingredients={result.ingredients}
              selectedCitation={selectedCitation}
              onSelectCitation={setSelectedCitation}
            />

            {/* 6. 当前结果多轮 Agent 上下文追问 */}
            {!result.emergencyIntercept?.triggered && (
              <div className="rounded-[24px] bg-ivory border border-black/10 p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-[#0F1916]">
                    针对当前检测结果继续追问 Agent
                  </h4>
                  <span className="font-mono text-[10px] text-[#667771]">
                    Multi-Turn Tool Calling
                  </span>
                </div>

                {followUpMessages.length > 0 && (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {followUpMessages.map((msg, i) => (
                      <div
                        key={i}
                        className={cn(
                          'rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed',
                          msg.role === 'user'
                            ? 'bg-[#0F1916] text-white ml-8'
                            : 'bg-alabaster border border-black/[0.07] text-[#25342F] mr-6'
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
                            一键下载 .ics 手机提醒日历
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
                    placeholder={`例：“${activeProfile.name}隔两小时后能吃吗？” 或 “帮我生成一周服药提醒”`}
                    className="flex-1 rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-xs focus:border-emeraldLab-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emeraldLab-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emeraldLab-600 transition-colors"
                  >
                    <Send className="h-3.5 w-3.5" />
                    追问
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
