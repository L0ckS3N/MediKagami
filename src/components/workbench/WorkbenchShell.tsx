'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  CalendarPlus,
  Camera,
  Clock,
  Cloud,
  FileText,
  ImagePlus,
  Loader2,
  Lock,
  LogIn,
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
import { consumeSseResponse } from '@/lib/sse-client';
import {
  buildMedicationIcs,
  cn,
  formatBytes,
  getRiskMeta,
  triggerFileDownload,
} from '@/lib/utils';
import { RichText } from '@/components/ui/RichText';
import {
  useMediLensStore,
  type CachedChatMessage,
} from '@/store/useMediLensStore';
import type {
  AiRuntimeMode,
  AnalysisResult,
  FamilyProfile,
  McpTraceStep,
  PresetSample,
  QualityRejection,
  RagReference,
  UserQuotaInfo,
} from '@/types/medilens';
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
    }
  | {
      type: 'image';
      mode: 'food' | 'drug';
      imagePreviewDataUrl: string;
      userHint: string;
      compressionStats?: AnalysisResult['compressionStats'];
    };

function buildOriginKey(origin: InputOrigin): string {
  if (origin.type === 'sample') return `sample:${origin.sample.id}`;
  if (origin.type === 'custom') return `custom:${origin.mode}:${origin.rawText.trim()}`;
  const tail = origin.imagePreviewDataUrl.slice(-48);
  return `image:${origin.mode}:${origin.imagePreviewDataUrl.length}:${tail}:${origin.userHint.trim()}`;
}

function buildProfileFingerprint(profile: FamilyProfile): string {
  const meds = profile.medications
    .map((m) => `${m.brandName}:${m.activeIngredients.join('/')}`)
    .sort()
    .join(';');
  return [
    profile.id,
    profile.age,
    profile.conditions.slice().sort().join(','),
    profile.allergens.slice().sort().join(','),
    meds,
    `${profile.dailyLimits.sugarGrams}/${profile.dailyLimits.sodiumMg}`,
  ].join('|');
}

export function WorkbenchShell() {
  const {
    initialized,
    authChecked,
    user,
    quota,
    openAuthModal,
    setQuota,
    profiles,
    activeProfileId,
    activeMode,
    history,
    hydrate,
    setActiveProfileId,
    setActiveMode,
    recordHistory,
    byokBaseUrl,
    byokApiKey,
    byokVisionModel,
    byokChatModel,
    reportCache,
    chatCache,
    setCachedReport,
    deleteCachedReport,
    setCachedChat,
  } = useMediLensStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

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

  // 后端流式分析增量状态（不阻塞 <50ms 确定性秒切）
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isStreamingAi, setIsStreamingAi] = useState(false);
  const [isFromCache, setIsFromCache] = useState(false);
  const [streamBanner, setStreamBanner] = useState<string | null>(null);
  const [liveSteps, setLiveSteps] = useState<McpTraceStep[]>([]);
  const [serverResult, setServerResult] = useState<AnalysisResult | null>(null);
  const [streamedInsight, setStreamedInsight] = useState('');
  const [qualityRejection, setQualityRejection] = useState<QualityRejection | null>(
    null
  );

  // 多轮流式追问状态（按当前卡片 + 成员持久化于会话缓存，切卡回来绝不丢失）
  const [followUpInput, setFollowUpInput] = useState('');
  const [chatStreaming, setChatStreaming] = useState(false);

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

  const originKey = useMemo(() => buildOriginKey(currentOrigin), [currentOrigin]);
  const profileFingerprint = useMemo(
    () => buildProfileFingerprint(activeProfile),
    [activeProfile]
  );
  const analysisCacheKey = useMemo(
    () => `${user?.id || 'guest'}::${originKey}::${profileFingerprint}`,
    [user?.id, originKey, profileFingerprint]
  );
  const chatScopeKey = useMemo(
    () => `${user?.id || 'guest'}::${originKey}::${activeProfile.id}`,
    [user?.id, originKey, activeProfile.id]
  );
  const followUpMessages: CachedChatMessage[] = useMemo(
    () => chatCache[chatScopeKey] ?? [],
    [chatCache, chatScopeKey]
  );

  const updateFollowUpMessages = useCallback(
    (
      scopeKey: string,
      updater: (prev: CachedChatMessage[]) => CachedChatMessage[]
    ) => {
      const current = useMediLensStore.getState().chatCache[scopeKey] ?? [];
      setCachedChat(scopeKey, updater(current));
    },
    [setCachedChat]
  );

  // <50ms 瞬时确定性计算底座（切换家庭成员时零等待立刻刷新红绿灯、冲突与 NRV 图表）
  const instantDeterministicResult: AnalysisResult = useMemo(() => {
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
    if (currentOrigin.type === 'custom') {
      return analyzeCustomTextInput(
        currentOrigin.rawText,
        currentOrigin.mode,
        activeProfile
      );
    }
    // 图片模式在视觉模型返回前的占位结构
    return {
      id: `img-pending-${activeProfile.id}`,
      timestamp: Date.now(),
      mode: currentOrigin.mode,
      itemTitle: '正在识别您上传的包装/药盒图片…',
      itemSubtitle: '本地已压缩脱敏 · 正在执行视觉结构化提取与清晰度门控',
      profileId: activeProfile.id,
      profileSnapshotName: activeProfile.name,
      overallRisk: 'CAUTION',
      riskScore: 60,
      verdictTitle: '视觉多模态引擎正在解析成分…',
      verdictSummary:
        '系统正在核验图片清晰度并提取配料表 / 药品活性成分，完成后自动联动家庭小药箱与国标 RAG。',
      ingredients: [],
      conflicts: [],
      aiRecommendations: ['正在提取配料与活性成分，请稍候数秒…'],
      saferAlternatives: ['核验完成后将为您展示针对性建议'],
      mcpTrace: [],
      ragReferences: [],
      deterministicOverrideApplied: false,
      canExportSchedule: false,
      imagePreviewDataUrl: currentOrigin.imagePreviewDataUrl,
      compressionStats: currentOrigin.compressionStats,
    };
  }, [currentOrigin, activeProfile]);

  const byokPayload = useMemo(() => {
    if (!byokBaseUrl.trim() || !byokApiKey.trim()) return undefined;
    return {
      baseUrl: byokBaseUrl.trim(),
      apiKey: byokApiKey.trim(),
      visionModel: byokVisionModel.trim() || undefined,
      chatModel: byokChatModel.trim() || undefined,
    };
  }, [byokBaseUrl, byokApiKey, byokVisionModel, byokChatModel]);

  /**
   * 调用后端流式 /api/analyze（真实 InMemory MCP + 混合 RAG + 视觉质量门控 + 流式 AI 解读）
   */
  const runServerAnalysis = useCallback(
    async (
      origin: InputOrigin,
      profileSnapshot: FamilyProfile,
      cacheKey: string,
      forceRefresh = false
    ) => {
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
      }

      // 命中会话缓存 -> 0ms 瞬时恢复 AI 解读与执行链，不重复调用模型、不扣额度！
      if (!forceRefresh) {
        const cached = useMediLensStore.getState().reportCache[cacheKey];
        if (cached) {
          setIsAnalyzing(false);
          setIsStreamingAi(false);
          setIsFromCache(true);
          setStreamBanner(null);
          setQualityRejection(null);
          setServerResult(cached.result);
          setLiveSteps(cached.steps);
          setStreamedInsight(cached.result.aiInsight || '');
          return;
        }
      }

      const controller = new AbortController();
      analyzeAbortRef.current = controller;

      setIsAnalyzing(true);
      setIsStreamingAi(false);
      setIsFromCache(false);
      setStreamBanner(null);
      setLiveSteps([]);
      setServerResult(null);
      setStreamedInsight('');
      setQualityRejection(null);

      try {
        const requestBody =
          origin.type === 'sample'
            ? {
                inputType: 'sample',
                mode: origin.sample.mode,
                sampleId: origin.sample.id,
                profile: profileSnapshot,
                byok: byokPayload,
              }
            : origin.type === 'custom'
            ? {
                inputType: 'text',
                mode: origin.mode,
                rawText: origin.rawText,
                profile: profileSnapshot,
                byok: byokPayload,
              }
            : {
                inputType: 'image',
                mode: origin.mode,
                rawText: origin.userHint || undefined,
                imageDataUrl: origin.imagePreviewDataUrl,
                profile: profileSnapshot,
                byok: byokPayload,
              };

        const res = await fetch('/api/analyze', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          if (res.status === 401 || errJson.code === 'AUTH_REQUIRED') {
            openAuthModal(
              errJson.error ||
                '登录后即可解锁真实拍照识图与自定义 AI 深度检测（支持评委演示号一键体验）。'
            );
            return;
          }
          setStreamBanner(errJson.error || '服务端暂时繁忙，已使用本地确定性规则兜底展示');
          return;
        }

        let accumulatedInsight = '';
        await consumeSseResponse(res, ({ event, data }) => {
          if (controller.signal.aborted) return;

          if (event === 'step') {
            const payload = data as { step?: McpTraceStep };
            if (payload.step) {
              setLiveSteps((prev) => [...prev, payload.step!]);
            }
          } else if (event === 'quality_reject') {
            const payload = data as {
              rejection: QualityRejection;
              trace?: McpTraceStep[];
            };
            setQualityRejection(payload.rejection);
            if (payload.trace) setLiveSteps(payload.trace);
            setIsStreamingAi(false);
          } else if (event === 'deterministic') {
            const payload = data as { result?: AnalysisResult };
            if (payload.result) {
              const enriched: AnalysisResult = {
                ...payload.result,
                imagePreviewDataUrl:
                  origin.type === 'image' ? origin.imagePreviewDataUrl : undefined,
                compressionStats:
                  origin.type === 'image' ? origin.compressionStats : undefined,
              };
              setServerResult(enriched);
              if (user) {
                setIsStreamingAi(true);
              }
            }
          } else if (event === 'ai_delta') {
            const payload = data as { delta?: string };
            if (payload.delta) {
              setIsStreamingAi(true);
              accumulatedInsight += payload.delta;
              setStreamedInsight(accumulatedInsight);
            }
          } else if (event === 'final') {
            const payload = data as {
              result?: AnalysisResult;
              runtimeMode?: AiRuntimeMode;
              runtimeNotice?: string;
              quota?: UserQuotaInfo | null;
            };
            setIsStreamingAi(false);
            if (payload.quota) {
              setQuota(payload.quota);
            }
            if (payload.result) {
              const merged: AnalysisResult = {
                ...payload.result,
                imagePreviewDataUrl:
                  origin.type === 'image' ? origin.imagePreviewDataUrl : undefined,
                compressionStats:
                  origin.type === 'image' ? origin.compressionStats : undefined,
              };
              setServerResult(merged);
              if (merged.mcpTrace?.length) {
                setLiveSteps(merged.mcpTrace);
              }
              if (merged.aiInsight) {
                setStreamedInsight(merged.aiInsight);
              }

              // 写入会话级智能缓存：切走再切回 0ms 恢复，彻底杜绝重复耗额
              if (!merged.emergencyIntercept?.triggered) {
                setCachedReport(cacheKey, {
                  result: merged,
                  steps: merged.mcpTrace || [],
                  cachedAt: Date.now(),
                });
              }

              // 本地保存带缩略图的历史（原图绝不上传云端）
              void recordHistory({
                id: merged.id,
                createdAt: merged.timestamp,
                mode: merged.mode,
                itemTitle:
                  origin.type === 'image'
                    ? `实拍检测：${merged.itemTitle}`
                    : merged.itemTitle,
                profileName: merged.profileSnapshotName,
                overallRisk: merged.overallRisk,
                thumbnailDataUrl:
                  origin.type === 'image' ? origin.imagePreviewDataUrl : undefined,
                sampleId: origin.type === 'sample' ? origin.sample.id : undefined,
                summary: merged.verdictTitle,
              });
            }
          } else if (event === 'error') {
            const payload = data as { error?: string };
            setStreamBanner(payload.error || '分析流中断，已自动保留确定性核验结果');
            setIsStreamingAi(false);
          }
        });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setStreamBanner('网络波动，已无缝回退为本地国标与药典确定性核验');
      } finally {
        if (!controller.signal.aborted) {
          setIsAnalyzing(false);
          setIsStreamingAi(false);
        }
      }
    },
    [byokPayload, openAuthModal, recordHistory, setCachedReport, setQuota, user]
  );

  // 等待本地 IndexedDB 缓存加载与登录态检查完成后再决定命中缓存还是请求后端（杜绝刷新时误重复调 AI）
  useEffect(() => {
    if (!initialized || !authChecked) return;
    if (currentOrigin.type === 'image' && !user) return;
    if (currentOrigin.type === 'custom' && !user) return;
    void runServerAnalysis(currentOrigin, activeProfile, analysisCacheKey, false);

    return () => {
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
      }
    };
  }, [
    initialized,
    authChecked,
    currentOrigin,
    activeProfile,
    analysisCacheKey,
    user,
    runServerAnalysis,
  ]);

  const handleForceRefreshAi = useCallback(() => {
    if (!user) {
      openAuthModal('登录后即可重新调用 AI 生成实时解读。');
      return;
    }
    deleteCachedReport(analysisCacheKey);
    void runServerAnalysis(currentOrigin, activeProfile, analysisCacheKey, true);
  }, [
    activeProfile,
    analysisCacheKey,
    currentOrigin,
    deleteCachedReport,
    openAuthModal,
    runServerAnalysis,
    user,
  ]);

  // 合并最终用于 UI 渲染的报告（确保成员切换时 <50ms 无感立刻更新！）
  const displayResult: AnalysisResult = useMemo(() => {
    if (qualityRejection) {
      return {
        ...instantDeterministicResult,
        qualityRejection,
        mcpTrace: liveSteps.length > 0 ? liveSteps : instantDeterministicResult.mcpTrace,
      };
    }

    const serverMatchesProfile =
      serverResult && serverResult.profileId === activeProfile.id;

    const base = serverMatchesProfile ? serverResult : instantDeterministicResult;
    return {
      ...base,
      aiInsight: streamedInsight || base.aiInsight,
      mcpTrace: liveSteps.length > 0 ? liveSteps : base.mcpTrace,
    };
  }, [
    qualityRejection,
    serverResult,
    activeProfile.id,
    instantDeterministicResult,
    streamedInsight,
    liveSteps,
  ]);

  const requireLoginForFeature = (reason: string): boolean => {
    if (user) return true;
    openAuthModal(reason);
    return false;
  };

  const handleSelectSample = (sample: PresetSample) => {
    setActiveMode(sample.mode);
    setCurrentOrigin({ type: 'sample', sample });
  };

  const handleCustomSubmit = (
    e?: React.FormEvent,
    presetText?: string,
    forceMode?: 'food' | 'drug'
  ) => {
    if (e) e.preventDefault();
    const text = (presetText ?? customInput).trim();
    if (!text) return;

    if (
      !requireLoginForFeature(
        '登录后即可解锁自定义配料/药品的完整 AI + MCP 深度检测与云端记录同步（支持评委演示号一键登录）。'
      )
    ) {
      return;
    }

    const modeToUse = forceMode ?? activeMode;
    setActiveMode(modeToUse);
    setCurrentOrigin({
      type: 'custom',
      rawText: text,
      mode: modeToUse,
    });
  };

  const handleTriggerUpload = () => {
    if (
      !requireLoginForFeature(
        '登录后即可解锁上传食品包装与药盒图片的视觉多模态识图（原图仅留本机，支持涂抹隐私）。'
      )
    ) {
      return;
    }
    fileInputRef.current?.click();
  };

  const handleTriggerCamera = () => {
    if (
      !requireLoginForFeature(
        '登录后即可开启实时摄像头拍照识图与清晰度门控检测（支持评委演示号 1 秒一键登录）。'
      )
    ) {
      return;
    }
    setCameraOpen(true);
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

    setCurrentOrigin({
      type: 'image',
      mode: activeMode,
      imagePreviewDataUrl: finalDataUrl,
      userHint: customInput.trim(),
      compressionStats: stats,
    });
    setPendingUpload(null);
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUpInput.trim();
    if (!q || chatStreaming) return;

    if (
      !requireLoginForFeature(
        '登录后即可针对当前检测报告发起多轮 AI 深度追问，并自动调用 MCP 生成手机服药提醒日历。'
      )
    ) {
      return;
    }

    setFollowUpInput('');
    const targetScopeKey = chatScopeKey;
    const userMsgId = `msg-u-${Date.now()}`;
    const assistantMsgId = `msg-a-${Date.now() + 1}`;
    const prevHistory = followUpMessages.map((m) => ({
      role: m.role,
      text: m.text,
    }));

    updateFollowUpMessages(targetScopeKey, (prev) => [
      ...prev,
      { id: userMsgId, role: 'user', text: q },
      { id: assistantMsgId, role: 'assistant', text: '', streaming: true },
    ]);
    setChatStreaming(true);

    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
    }
    const controller = new AbortController();
    chatAbortRef.current = controller;

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question: q,
          history: prevHistory,
          reportContext: {
            itemTitle: displayResult.itemTitle,
            mode: displayResult.mode,
            overallRisk: displayResult.overallRisk,
            verdictTitle: displayResult.verdictTitle,
            verdictSummary: displayResult.verdictSummary,
            profileName: activeProfile.name,
            profileAge: activeProfile.age,
            conditions: activeProfile.conditions,
            allergens: activeProfile.allergens,
            medications: activeProfile.medications.map(
              (m) => `${m.brandName}(${m.activeIngredients.join('/')})`
            ),
            dailySugarLimit: activeProfile.dailyLimits.sugarGrams,
            dailySodiumLimit: activeProfile.dailyLimits.sodiumMg,
            conflicts: displayResult.conflicts.map(
              (c) => `[${c.severity}] ${c.headline}：${c.actionAdvice}`
            ),
            recommendations: displayResult.aiRecommendations,
            saferAlternatives: displayResult.saferAlternatives,
          },
          byok: byokPayload,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        updateFollowUpMessages(targetScopeKey, (prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  text: errJson.error || '追问请求未能完成，请稍后重试',
                  streaming: false,
                }
              : m
          )
        );
        if (res.status === 401) {
          openAuthModal(errJson.error);
        }
        return;
      }

      let accText = '';
      let toolIcs: { filename: string; icsContent: string } | null = null;

      await consumeSseResponse(res, ({ event, data }) => {
        if (event === 'emergency') {
          const payload = data as { headline?: string; text?: string };
          updateFollowUpMessages(targetScopeKey, (prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    text: `${payload.headline || '请立即拨打 120'}\n${payload.text || ''}`,
                    emergency: true,
                    streaming: false,
                  }
                : m
            )
          );
        } else if (event === 'tool') {
          const payload = data as {
            ics?: { filename: string; icsContent: string };
          };
          if (payload.ics) {
            toolIcs = payload.ics;
            updateFollowUpMessages(targetScopeKey, (prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, ics: toolIcs } : m
              )
            );
          }
        } else if (event === 'delta') {
          const payload = data as { delta?: string };
          if (payload.delta) {
            accText += payload.delta;
            updateFollowUpMessages(targetScopeKey, (prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, text: accText } : m
              )
            );
          }
        } else if (event === 'final') {
          const payload = data as {
            text?: string;
            citations?: Array<{ code: string; title: string }>;
            ics?: { filename: string; icsContent: string } | null;
            quota?: UserQuotaInfo | null;
          };
          if (payload.quota) setQuota(payload.quota);
          updateFollowUpMessages(targetScopeKey, (prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    text: payload.text || accText,
                    citations: payload.citations,
                    ics: payload.ics ?? toolIcs,
                    streaming: false,
                  }
                : m
            )
          );
        } else if (event === 'error') {
          const payload = data as { error?: string };
          updateFollowUpMessages(targetScopeKey, (prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    text: payload.error || '回答生成失败，请重试',
                    streaming: false,
                  }
                : m
            )
          );
        }
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      updateFollowUpMessages(targetScopeKey, (prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, text: '网络连接中断，请稍后重试', streaming: false }
            : m
        )
      );
    } finally {
      setChatStreaming(false);
    }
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

        {/* 未登录访客引导条（模式 A：预设示例零门槛免费体验，登录解锁完整 AI 与多端同步） */}
        {!user && (
          <div className="rounded-2xl bg-gradient-to-r from-[#0F1916] via-[#132620] to-[#0F1916] text-white px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-emerald-400/20 shadow-sm">
            <div className="flex items-start sm:items-center gap-2.5 text-xs leading-relaxed">
              <Lock className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong className="text-emerald-300">访客模式：</strong>
                可直接免费体验下方 6 组常见示例与家庭视角秒切；登录后解锁
                <strong> 真实拍照识图、自定义 AI 深度检测、多轮追问与云端档案同步</strong>
                （提供评委一键体验号）。
              </span>
            </div>
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emeraldLab-500 px-3.5 py-2 text-xs font-bold text-[#06241B] hover:bg-emerald-400 transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>登录 / 演示一键体验</span>
            </button>
          </div>
        )}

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
                  onClick={handleTriggerUpload}
                  className="group relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-black/15 bg-alabaster/70 p-3.5 sm:p-4 text-center hover:border-emeraldLab-600 hover:bg-emeraldLab-50/40 transition-all"
                >
                  {!user && (
                    <span className="absolute top-2 right-2 rounded-md bg-black/5 px-1.5 py-0.5 text-[9px] font-semibold text-[#5B6B65]">
                      需登录
                    </span>
                  )}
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
                  onClick={handleTriggerCamera}
                  className="group relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-black/15 bg-alabaster/70 p-3.5 sm:p-4 text-center hover:border-emeraldLab-600 hover:bg-emeraldLab-50/40 transition-all"
                >
                  {!user && (
                    <span className="absolute top-2 right-2 rounded-md bg-black/5 px-1.5 py-0.5 text-[9px] font-semibold text-[#5B6B65]">
                      需登录
                    </span>
                  )}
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
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-xs text-[#0F1916] inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" />
                    输入配料或药品名称
                  </label>
                  {user && quota && (
                    <span className="font-mono text-[10px] text-[#5B6B65]">
                      今日 AI 剩余 {quota.remaining}/{quota.limit}
                    </span>
                  )}
                </div>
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
                    disabled={isAnalyzing}
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-[#0F1916] px-4 py-2.5 text-xs font-semibold text-white hover:bg-emeraldLab-700 disabled:opacity-60 transition-colors"
                  >
                    {isAnalyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    )}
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

            {/* 最近检测记录（登录同步摘要；原图缩略图只留本机） */}
            {history.length > 0 && (
              <div className="rounded-[24px] bg-ivory border border-black/10 p-4 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#0F1916] inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" />
                    最近记录
                  </span>
                  <span className="text-[11px] text-[#667771] inline-flex items-center gap-1">
                    {user ? (
                      <>
                        <Cloud className="h-3 w-3 text-emeraldLab-700" />
                        摘要已同步账号
                      </>
                    ) : (
                      '仅保存在本机'
                    )}
                  </span>
                </div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {history.slice(0, 6).map((item) => {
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
            {streamBanner && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
                {streamBanner}
              </div>
            )}

            {/* 本地上传图缩略预览 */}
            {displayResult.imagePreviewDataUrl && (
              <div className="rounded-2xl bg-ivory border border-black/10 p-3 flex items-center gap-3.5 shadow-sm">
                <img
                  src={displayResult.imagePreviewDataUrl}
                  alt="已上传图片预览"
                  className="h-14 w-14 rounded-xl object-cover border border-black/10 shrink-0"
                />
                <div className="min-w-0 text-xs space-y-0.5">
                  <p className="font-semibold text-[#0F1916]">
                    已上传实拍图（原图仅保留本机，不落盘服务器）
                  </p>
                  {displayResult.compressionStats && (
                    <p className="text-[11px] text-[#5B6B65]">
                      {displayResult.compressionStats.redacted ? '已完成隐私涂抹 · ' : ''}
                      压缩后 {formatBytes(displayResult.compressionStats.compressedBytes)}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* 1. 核心安全结论卡（支持流式 AI 深度解读、会话缓存 & 图像质量门控拒答引导） */}
            <VerdictHeroCard
              result={displayResult}
              isStreamingAi={isStreamingAi}
              isFromCache={isFromCache}
              onRefreshAi={user ? handleForceRefreshAi : undefined}
              onOpenPoster={() => setPosterOpen(true)}
              onRetakeCamera={handleTriggerCamera}
              onReuploadImage={handleTriggerUpload}
            />

            {/* 非拒答且非急症拦截时渲染完整图谱 */}
            {!displayResult.qualityRejection?.rejected &&
              !displayResult.emergencyIntercept?.triggered && (
                <>
                  {/* 2. 冲突风险提醒 */}
                  <ConflictGraph
                    conflicts={displayResult.conflicts}
                    onSelectCitation={(ref) => setSelectedCitation(ref)}
                  />

                  {/* 3. 营养摄入占比 */}
                  <NutritionGaugeChart result={displayResult} />

                  {/* 4. 配料与成分明细 */}
                  <IngredientWall
                    ingredients={displayResult.ingredients}
                    selectedCitation={selectedCitation}
                    onSelectCitation={setSelectedCitation}
                  />

                  {/* 5. 针对当前报告多轮 AI 追问（真实 SSE + MCP .ics 生成） */}
                  <div className="rounded-[24px] bg-ivory border border-black/10 p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#0F1916]">
                        向鏡音继续提问
                      </h4>
                      {!user ? (
                        <span className="text-[11px] text-[#667771]">
                          登录后解锁鏡音多轮追问与 MCP 服药日历
                        </span>
                      ) : followUpMessages.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setCachedChat(chatScopeKey, [])}
                          className="text-[11px] text-[#667771] hover:text-rose-700 transition-colors"
                        >
                          清空当前对话
                        </button>
                      ) : null}
                    </div>

                    {followUpMessages.length > 0 && (
                      <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                        {followUpMessages.map((msg) => (
                          <div
                            key={msg.id}
                            className={cn(
                              'rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap',
                              msg.role === 'user'
                                ? 'bg-[#0F1916] text-white ml-6 sm:ml-10'
                                : msg.emergency
                                ? 'bg-rose-50 border border-rose-300 text-rose-900 font-semibold mr-4 sm:mr-8'
                                : 'bg-alabaster border border-black/[0.07] text-[#25342F] mr-4 sm:mr-8'
                            )}
                          >
                            {msg.role === 'assistant' ? (
                              msg.text ? (
                                <RichText
                                  text={msg.text}
                                  className={msg.emergency ? 'text-rose-900' : undefined}
                                />
                              ) : (
                                <p className="text-[#5B6B65]">
                                  {msg.streaming ? '鏡音正在结合报告与国标库整理回复…' : ''}
                                </p>
                              )
                            ) : (
                              <p>{msg.text}</p>
                            )}

                            {msg.citations && msg.citations.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {msg.citations.map((c) => (
                                  <span
                                    key={c.code}
                                    className="rounded-md bg-white border border-black/10 px-1.5 py-0.5 font-mono text-[10px] text-emeraldLab-800"
                                  >
                                    [{c.code}]
                                  </span>
                                ))}
                              </div>
                            )}

                            {msg.ics && (
                              <button
                                type="button"
                                onClick={() => {
                                  const icsText =
                                    msg.ics?.icsContent ||
                                    buildMedicationIcs({
                                      medTitle: displayResult.itemTitle,
                                      profileName: displayResult.profileSnapshotName,
                                      note: displayResult.verdictTitle,
                                    });
                                  triggerFileDownload(
                                    icsText,
                                    msg.ics?.filename ||
                                      `medikagami-${displayResult.profileSnapshotName}-提醒.ics`,
                                    'text/calendar;charset=utf-8'
                                  );
                                }}
                                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-emeraldLab-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emeraldLab-600"
                              >
                                <CalendarPlus className="h-3.5 w-3.5" />
                                下载 MCP 生成的手机提醒日历 (.ics)
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={(e) => void handleFollowUp(e)} className="flex gap-2">
                      <input
                        type="text"
                        value={followUpInput}
                        onChange={(e) => setFollowUpInput(e.target.value)}
                        placeholder={`问问鏡音：“${activeProfile.name}隔两小时后能吃吗？” 或 “帮我生成一周服药提醒日历”`}
                        className="flex-1 min-w-0 rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-xs focus:border-emeraldLab-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={chatStreaming}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emeraldLab-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emeraldLab-600 disabled:opacity-60 transition-colors"
                      >
                        {chatStreaming ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <Send className="h-3.5 w-3.5 shrink-0" />
                        )}
                        提问
                      </button>
                    </form>
                  </div>
                </>
              )}

            {/* 6. 可折叠 Agent & MCP 执行链（默认收起，点击展开核验实时 JSON-RPC 载荷） */}
            {displayResult.mcpTrace.length > 0 && (
              <AgentTraceCard
                steps={displayResult.mcpTrace}
                isRunning={isAnalyzing}
              />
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
        <SharePosterModal
          result={displayResult}
          onClose={() => setPosterOpen(false)}
        />
      )}
    </section>
  );
}
