'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUp,
  CalendarPlus,
  Camera,
  Check,
  ChevronDown,
  Cloud,
  Flame,
  HardDrive,
  History,
  ImagePlus,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Pill,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Utensils,
  X,
} from 'lucide-react';
import { AuthModal } from '@/components/auth/AuthModal';
import { KagamiSeal, MediKagamiMark } from '@/components/brand/MediKagamiMark';
import { RichText } from '@/components/ui/RichText';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import {
  analyzeCustomTextInput,
  runDeterministicAnalysis,
} from '@/lib/deterministic-engine';
import { compressDataUrl, compressImageFile } from '@/lib/image-utils';
import {
  getLocalDateKey,
  mealAnalysisToNutritionFacts,
  round1,
  scaleMealAnalysis,
} from '@/lib/meal-engine';
import { consumeSseResponse } from '@/lib/sse-client';
import {
  buildMedicationIcs,
  cn,
  formatBytes,
  getRiskMeta,
  triggerFileDownload,
} from '@/lib/utils';
import {
  useMediLensStore,
  type CachedChatMessage,
} from '@/store/useMediLensStore';
import type {
  AiRuntimeMode,
  AnalysisResult,
  ExtractedAnalyzePayload,
  FamilyProfile,
  LocalHistoryRecord,
  McpTraceStep,
  MealAnalysis,
  MealSlot,
  NutritionFacts,
  PresetSample,
  QualityRejection,
  RagReference,
  ScanMode,
  UserQuotaInfo,
} from '@/types/medilens';
import { AgentTraceCard } from './AgentTraceCard';
import { CameraScannerModal } from './CameraScannerModal';
import { ConflictGraph } from './ConflictGraph';
import { DailyCalorieTrackerCard } from './DailyCalorieTrackerCard';
import { FamilyDrawer } from './FamilyDrawer';
import {
  HorizontalModeSlider,
  MobileGeminiModeSwitcher,
  WORKBENCH_MODES,
} from './HorizontalModeSlider';
import { IngredientWall } from './IngredientWall';
import { MealBreakdownCard } from './MealBreakdownCard';
import { NutritionGaugeChart } from './NutritionGaugeChart';
import { PrivacyRedactionModal } from './PrivacyRedactionModal';
import { SharePosterModal } from './SharePosterModal';
import { SamplePackagingVisual } from './SpecimenGallery';
import { VerdictHeroCard } from './VerdictHeroCard';

type InputOrigin =
  | { type: 'sample'; sample: PresetSample }
  | {
      type: 'custom';
      rawText: string;
      mode: ScanMode;
    }
  | {
      type: 'image';
      mode: ScanMode;
      imagePreviewDataUrl: string;
      userHint: string;
      compressionStats?: AnalysisResult['compressionStats'];
      extracted?: ExtractedAnalyzePayload;
      extractedMode?: ScanMode;
    }
  | {
      type: 'history';
      recordId: string;
      snapshot: AnalysisResult;
      summaryOnly?: boolean;
    };

function buildOriginKey(origin: InputOrigin): string {
  if (origin.type === 'sample') return `sample:${origin.sample.id}`;
  if (origin.type === 'custom') return `custom:${origin.mode}:${origin.rawText.trim()}`;
  if (origin.type === 'history') return `history:${origin.recordId}`;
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
    profile.name,
    profile.age,
    profile.conditions.slice().sort().join(','),
    profile.allergens.slice().sort().join(','),
    meds,
    `${profile.dailyLimits.sugarGrams}/${profile.dailyLimits.sodiumMg}/${profile.dailyLimits.fatGrams}/${profile.dailyLimits.energyKj}`,
  ].join('|');
}

function buildExtractedPayloadFromResult(
  result: AnalysisResult
): ExtractedAnalyzePayload | null {
  if (result.qualityRejection?.rejected || result.emergencyIntercept?.triggered) {
    return null;
  }

  const rawItems =
    result.extractedRawItems && result.extractedRawItems.length > 0
      ? result.extractedRawItems
      : result.ingredients
          .map((item) => item.name.trim())
          .filter((name) => name.length > 0);

  const drugItems =
    result.drugItems && result.drugItems.length > 0 ? result.drugItems : undefined;

  const extractedItems =
    rawItems.length > 0
      ? rawItems
      : drugItems
      ? Array.from(
          new Set(
            drugItems.flatMap((drug) =>
              drug.activeIngredients.length > 0
                ? drug.activeIngredients
                : [drug.brandName]
            )
          )
        )
      : result.mealAnalysis && result.mealAnalysis.items.length > 0
      ? result.mealAnalysis.items.map((dish) => dish.name)
      : [];

  if (
    extractedItems.length === 0 &&
    !drugItems &&
    !result.mealAnalysis &&
    !result.nutrition
  ) {
    return null;
  }

  return {
    itemTitle: result.itemTitle,
    itemSubtitle: result.itemSubtitle,
    extractedItems,
    drugItems,
    nutrition: result.nutrition,
    mealAnalysis: result.mealAnalysis,
  };
}

function enrichServerResultWithOrigin(
  result: AnalysisResult,
  origin: InputOrigin
): AnalysisResult {
  const imagePreviewDataUrl =
    result.imagePreviewDataUrl ??
    (origin.type === 'image'
      ? origin.imagePreviewDataUrl
      : origin.type === 'history'
      ? origin.snapshot.imagePreviewDataUrl
      : undefined);

  const compressionStats =
    result.compressionStats ??
    (origin.type === 'image'
      ? origin.compressionStats
      : origin.type === 'history'
      ? origin.snapshot.compressionStats
      : undefined);

  const extractedRawItems =
    result.extractedRawItems && result.extractedRawItems.length > 0
      ? result.extractedRawItems
      : origin.type === 'sample'
      ? origin.sample.extractedItems
      : origin.type === 'image' && origin.extracted?.extractedItems.length
      ? origin.extracted.extractedItems
      : origin.type === 'history' && origin.snapshot.extractedRawItems?.length
      ? origin.snapshot.extractedRawItems
      : result.ingredients
          .map((item) => item.name.trim())
          .filter((name) => name.length > 0);

  const drugItems =
    result.drugItems && result.drugItems.length > 0
      ? result.drugItems
      : origin.type === 'sample'
      ? origin.sample.drugItems
      : origin.type === 'image'
      ? origin.extracted?.drugItems
      : origin.type === 'history'
      ? origin.snapshot.drugItems
      : undefined;

  const nutrition =
    result.nutrition ??
    (origin.type === 'image'
      ? origin.extracted?.nutrition
      : origin.type === 'history'
      ? origin.snapshot.nutrition
      : undefined);

  const mealAnalysis =
    result.mealAnalysis ??
    (origin.type === 'image'
      ? origin.extracted?.mealAnalysis
      : origin.type === 'history'
      ? origin.snapshot.mealAnalysis
      : undefined);

  return {
    ...result,
    extractedRawItems: extractedRawItems.length > 0 ? extractedRawItems : undefined,
    drugItems,
    nutrition,
    mealAnalysis,
    imagePreviewDataUrl,
    compressionStats,
  };
}

interface WorkbenchShellProps {
  availableLocalSamples?: string[];
}

export function WorkbenchShell({
  availableLocalSamples = [],
}: WorkbenchShellProps) {
  const {
    initialized,
    authChecked,
    user,
    quota,
    openAuthModal,
    logout,
    setQuota,
    profiles,
    activeProfileId,
    activeMode,
    history,
    mealLogs,
    hydrate,
    setActiveProfileId,
    setActiveMode,
    recordHistory,
    addMealLog,
    removeMealLog,
    chatCache,
    setCachedReport,
    deleteCachedReport,
    setCachedChat,
  } = useMediLensStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const reportScrollRef = useRef<HTMLDivElement | null>(null);
  const prevUserIdRef = useRef<string | null>(null);

  // 工作台壳层交互状态
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false); // 红框 3：默认折叠起来的记录区（含上传记录与内置示例两个分类）
  const [recordCategory, setRecordCategory] = useState<'uploads' | 'samples'>(
    'uploads'
  );
  const [viewStage, setViewStage] = useState<'welcome' | 'report'>('welcome');
  const [bottomComposerMode, setBottomComposerMode] = useState<'followup' | 'analyze'>(
    'followup'
  );

  // 弹窗与抽屉状态
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [selectedCitation, setSelectedCitation] = useState<RagReference | null>(null);

  const [currentOrigin, setCurrentOrigin] = useState<InputOrigin>({
    type: 'sample',
    sample: PRESET_SAMPLES[0],
  });

  const [customInput, setCustomInput] = useState('');
  const [portionMultiplier, setPortionMultiplier] = useState(1);
  const [pendingUpload, setPendingUpload] = useState<{
    dataUrl: string;
    originalBytes: number;
    compressedBytes: number;
  } | null>(null);
  const [redactionOpen, setRedactionOpen] = useState(false);

  // 后端流式分析增量状态（不阻塞 <50ms 确定性秒切）
  const [streamCacheKey, setStreamCacheKey] = useState('');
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

  // 多轮流式追问状态
  const [followUpInput, setFollowUpInput] = useState('');
  const [chatStreaming, setChatStreaming] = useState(false);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // 退出登录或切换账号时清空上一用户的实拍图与报告内存态，杜绝跨账号隐私残留
  useEffect(() => {
    const prevId = prevUserIdRef.current;
    const nextId = user?.id ?? null;
    prevUserIdRef.current = nextId;
    if (prevId && prevId !== nextId) {
      analyzeAbortRef.current?.abort();
      chatAbortRef.current?.abort();
      setStreamCacheKey('');
      setIsAnalyzing(false);
      setIsStreamingAi(false);
      setChatStreaming(false);
      setServerResult(null);
      setStreamedInsight('');
      setLiveSteps([]);
      setStreamBanner(null);
      setQualityRejection(null);
      setPendingUpload(null);
      setRedactionOpen(false);
      setCurrentOrigin((prev) =>
        prev.type === 'sample'
          ? prev
          : { type: 'sample', sample: PRESET_SAMPLES[0] }
      );
      setViewStage('welcome');
    }
  }, [user?.id]);

  // 移动端抽屉按 Escape 关闭
  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen]);

  // 支持从首页带参跳转指定示例或模式（例如 /workbench?sample=sample-cold-meds 或 /workbench?mode=meal）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sampleId = params.get('sample');
    if (sampleId) {
      const matched = PRESET_SAMPLES.find((s) => s.id === sampleId);
      if (matched) {
        setActiveMode(matched.mode);
        setCurrentOrigin({ type: 'sample', sample: matched });
        if (matched.defaultFocusProfileId) {
          setActiveProfileId(matched.defaultFocusProfileId);
        }
        setViewStage('report');
        return;
      }
    }
    const modeParam = params.get('mode');
    if (modeParam === 'food' || modeParam === 'meal' || modeParam === 'drug') {
      setActiveMode(modeParam);
      const matchedSample = PRESET_SAMPLES.find((s) => s.mode === modeParam);
      if (matchedSample) {
        setCurrentOrigin({ type: 'sample', sample: matchedSample });
      }
    }
  }, [setActiveMode, setActiveProfileId]);

  const localSampleSet = useMemo(
    () => new Set(availableLocalSamples),
    [availableLocalSamples]
  );

  const orderedSamples = useMemo(
    () => [
      ...PRESET_SAMPLES.filter((s) => s.mode === activeMode),
      ...PRESET_SAMPLES.filter((s) => s.mode !== activeMode),
    ],
    [activeMode]
  );

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  const activeModeMeta = useMemo(
    () => WORKBENCH_MODES.find((m) => m.id === activeMode) ?? WORKBENCH_MODES[0],
    [activeMode]
  );

  const originKey = useMemo(() => buildOriginKey(currentOrigin), [currentOrigin]);
  useEffect(() => {
    setPortionMultiplier(1);
  }, [originKey]);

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

  const attachExtractedToImageOrigin = useCallback(
    (targetOriginKey: string, result: AnalysisResult) => {
      const extracted = buildExtractedPayloadFromResult(result);
      if (!extracted) return;
      setCurrentOrigin((prev) => {
        if (prev.type !== 'image') return prev;
        if (buildOriginKey(prev) !== targetOriginKey) return prev;
        return {
          ...prev,
          extracted,
          extractedMode: result.mode,
        };
      });
    },
    []
  );

  // <50ms 瞬时确定性计算底座
  const instantDeterministicResult: AnalysisResult = useMemo(() => {
    if (currentOrigin.type === 'sample') {
      const s = currentOrigin.sample;
      const computed = runDeterministicAnalysis({
        mode: s.mode,
        itemTitle: s.title,
        itemSubtitle: s.subtitle,
        extractedItems: s.extractedItems,
        drugItems: s.drugItems,
        nutrition: s.nutrition,
        mealAnalysis: s.mealAnalysis,
        profile: activeProfile,
      });
      return {
        ...computed,
        extractedRawItems: computed.extractedRawItems ?? s.extractedItems,
        drugItems: computed.drugItems ?? s.drugItems,
      };
    }
    if (currentOrigin.type === 'custom') {
      return analyzeCustomTextInput(
        currentOrigin.rawText,
        currentOrigin.mode,
        activeProfile
      );
    }
    if (currentOrigin.type === 'history') {
      const snap = currentOrigin.snapshot;
      const extractedPayload = buildExtractedPayloadFromResult(snap);
      if (
        currentOrigin.summaryOnly ||
        snap.profileId === activeProfile.id ||
        !extractedPayload
      ) {
        return snap;
      }
      const computed = runDeterministicAnalysis({
        mode: snap.mode,
        itemTitle: extractedPayload.itemTitle,
        itemSubtitle: extractedPayload.itemSubtitle ?? snap.itemSubtitle,
        extractedItems: extractedPayload.extractedItems,
        drugItems: extractedPayload.drugItems,
        nutrition: extractedPayload.nutrition,
        mealAnalysis: extractedPayload.mealAnalysis,
        profile: activeProfile,
        imagePreviewDataUrl: snap.imagePreviewDataUrl,
        compressionStats: snap.compressionStats,
      });
      return {
        ...computed,
        extractedRawItems:
          computed.extractedRawItems ?? extractedPayload.extractedItems,
        drugItems: computed.drugItems ?? extractedPayload.drugItems,
      };
    }
    if (currentOrigin.extracted) {
      const ext = currentOrigin.extracted;
      const computed = runDeterministicAnalysis({
        mode: currentOrigin.extractedMode ?? currentOrigin.mode,
        itemTitle: ext.itemTitle,
        itemSubtitle:
          ext.itemSubtitle ?? '实拍结构化提取结果 · 已缓存本地可秒切人群',
        extractedItems: ext.extractedItems,
        drugItems: ext.drugItems,
        nutrition: ext.nutrition,
        mealAnalysis: ext.mealAnalysis,
        profile: activeProfile,
        imagePreviewDataUrl: currentOrigin.imagePreviewDataUrl,
        compressionStats: currentOrigin.compressionStats,
      });
      return {
        ...computed,
        extractedRawItems: computed.extractedRawItems ?? ext.extractedItems,
        drugItems: computed.drugItems ?? ext.drugItems,
      };
    }
    const isMealUpload = currentOrigin.mode === 'meal';
    return {
      id: `img-pending-${activeProfile.id}`,
      timestamp: Date.now(),
      mode: currentOrigin.mode,
      itemTitle: isMealUpload
        ? '正在识别您上传的食物/餐盘图片…'
        : '正在识别您上传的包装/药盒图片…',
      itemSubtitle: isMealUpload
        ? '本地已压缩 · 正在拆解菜品份量、估算热量与三大营养素'
        : '本地已压缩脱敏 · 正在执行视觉结构化提取与清晰度门控',
      profileId: activeProfile.id,
      profileSnapshotName: activeProfile.name,
      overallRisk: 'CAUTION',
      riskScore: 60,
      verdictTitle: isMealUpload
        ? '视觉营养师正在拆解菜品与估算热量…'
        : '视觉多模态引擎正在解析成分…',
      verdictSummary: isMealUpload
        ? '系统正在识别画面中的每道食物、估算重量与烹调用油，并结合当前人群每日目标生成专属饮食建议。'
        : '系统正在核验图片清晰度并提取配料表 / 药品活性成分，完成后自动联动常备药箱与国标 RAG。',
      ingredients: [],
      conflicts: [],
      aiRecommendations: [
        isMealUpload
          ? '正在拆解餐食热量与营养成分，请稍候数秒…'
          : '正在提取配料与活性成分，请稍候数秒…',
      ],
      saferAlternatives: ['核验完成后将为您展示针对性建议'],
      mcpTrace: [],
      ragReferences: [],
      deterministicOverrideApplied: false,
      canExportSchedule: false,
      imagePreviewDataUrl: currentOrigin.imagePreviewDataUrl,
      compressionStats: currentOrigin.compressionStats,
    };
  }, [currentOrigin, activeProfile]);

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

      const requestOriginKey = buildOriginKey(origin);
      setStreamCacheKey(cacheKey);

      if (origin.type === 'history') {
        const snap = origin.snapshot;
        if (origin.summaryOnly) {
          setIsAnalyzing(false);
          setIsStreamingAi(false);
          setIsFromCache(Boolean(snap.aiInsight));
          setStreamBanner(
            forceRefresh
              ? '跨设备云端摘要不包含原图与完整配料，请重新拍照或输入配料进行检测。'
              : '该条记录来自跨设备云端摘要同步（原图仅存拍摄设备本地），如需重测请重新拍照或输入配料。'
          );
          setQualityRejection(null);
          setServerResult(snap);
          setLiveSteps(snap.mcpTrace || []);
          setStreamedInsight(snap.aiInsight || '');
          return;
        }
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
          if (snap.profileId === profileSnapshot.id) {
            setIsAnalyzing(false);
            setIsStreamingAi(false);
            setIsFromCache(Boolean(snap.aiInsight));
            setStreamBanner(null);
            setQualityRejection(null);
            setServerResult(snap);
            setLiveSteps(snap.mcpTrace || []);
            setStreamedInsight(snap.aiInsight || '');
            return;
          }
        }
      }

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
          if (origin.type === 'image' && !origin.extracted) {
            attachExtractedToImageOrigin(requestOriginKey, cached.result);
          }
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
        let requestBody: Record<string, unknown>;
        if (origin.type === 'sample') {
          requestBody = {
            inputType: 'sample',
            mode: origin.sample.mode,
            sampleId: origin.sample.id,
            profile: profileSnapshot,
          };
        } else if (origin.type === 'custom') {
          requestBody = {
            inputType: 'text',
            mode: origin.mode,
            rawText: origin.rawText,
            profile: profileSnapshot,
          };
        } else if (origin.type === 'history') {
          const extractedData = buildExtractedPayloadFromResult(origin.snapshot);
          if (extractedData) {
            requestBody = {
              inputType: 'extracted',
              mode: origin.snapshot.mode,
              profile: profileSnapshot,
              extractedData,
            };
          } else {
            requestBody = {
              inputType: 'text',
              mode: origin.snapshot.mode,
              rawText:
                origin.snapshot.ingredients.map((i) => i.name).join('、') ||
                origin.snapshot.itemTitle,
              profile: profileSnapshot,
            };
          }
        } else if (origin.extracted) {
          requestBody = {
            inputType: 'extracted',
            mode: origin.extractedMode ?? origin.mode,
            profile: profileSnapshot,
            extractedData: origin.extracted,
          };
        } else {
          requestBody = {
            inputType: 'image',
            mode: origin.mode,
            rawText: origin.userHint || undefined,
            imageDataUrl: origin.imagePreviewDataUrl,
            profile: profileSnapshot,
          };
        }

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
              const enriched = enrichServerResultWithOrigin(payload.result, origin);
              setServerResult(enriched);
              if (origin.type === 'image' && !origin.extracted) {
                attachExtractedToImageOrigin(requestOriginKey, enriched);
              }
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
              const merged = enrichServerResultWithOrigin(payload.result, origin);
              setServerResult(merged);
              if (origin.type === 'image' && !origin.extracted) {
                attachExtractedToImageOrigin(requestOriginKey, merged);
              }
              if (merged.mcpTrace?.length) {
                setLiveSteps(merged.mcpTrace);
              }
              if (merged.aiInsight) {
                setStreamedInsight(merged.aiInsight);
              }

              if (!merged.emergencyIntercept?.triggered) {
                setCachedReport(cacheKey, {
                  result: merged,
                  steps: merged.mcpTrace || [],
                  cachedAt: Date.now(),
                });
              }

              const isPhotoOrigin =
                origin.type === 'image' ||
                (origin.type === 'history' && Boolean(origin.snapshot.imagePreviewDataUrl));
              void recordHistory({
                id: merged.id,
                createdAt: merged.timestamp,
                mode: merged.mode,
                itemTitle: isPhotoOrigin
                  ? merged.itemTitle.startsWith('实拍检测：')
                    ? merged.itemTitle
                    : `实拍检测：${merged.itemTitle}`
                  : merged.itemTitle,
                profileId: merged.profileId,
                profileName: merged.profileSnapshotName,
                overallRisk: merged.overallRisk,
                thumbnailDataUrl: merged.imagePreviewDataUrl,
                sampleId: origin.type === 'sample' ? origin.sample.id : undefined,
                rawText: origin.type === 'custom' ? origin.rawText : undefined,
                cacheKey,
                reportSnapshot: merged,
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
    [
      attachExtractedToImageOrigin,
      openAuthModal,
      recordHistory,
      setCachedReport,
      setQuota,
      user,
    ]
  );

  // 通过独立 ref 同步最新 origin/profile，使图像提取完成后回填 extracted 不会触发下方分析 effect 重复请求或中断流式输出
  const currentOriginRef = useRef<InputOrigin>(currentOrigin);
  const activeProfileRef = useRef<FamilyProfile>(activeProfile);

  useEffect(() => {
    currentOriginRef.current = currentOrigin;
    activeProfileRef.current = activeProfile;
  }, [currentOrigin, activeProfile]);

  // 仅在报告视图激活时执行后端流式分析，欢迎首页零多余请求
  useEffect(() => {
    if (viewStage !== 'report') return;
    if (!initialized || !authChecked) return;

    const latestOrigin = currentOriginRef.current;
    const latestProfile = activeProfileRef.current;

    if (latestOrigin.type === 'image' && !user) return;
    if (latestOrigin.type === 'custom' && !user) return;
    if (
      latestOrigin.type === 'history' &&
      !user &&
      !latestOrigin.summaryOnly &&
      latestOrigin.snapshot.profileId !== latestProfile.id
    ) {
      setStreamCacheKey(analysisCacheKey);
      setServerResult(null);
      setStreamedInsight('');
      setLiveSteps([]);
      setIsFromCache(false);
      return;
    }
    void runServerAnalysis(latestOrigin, latestProfile, analysisCacheKey, false);

    return () => {
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
      }
    };
  }, [
    viewStage,
    initialized,
    authChecked,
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

  const streamMatchesCurrent = streamCacheKey === analysisCacheKey;
  const activeQualityRejection = streamMatchesCurrent ? qualityRejection : null;
  const activeLiveSteps = useMemo(
    () => (streamMatchesCurrent ? liveSteps : []),
    [streamMatchesCurrent, liveSteps]
  );
  const activeStreamedInsight = streamMatchesCurrent ? streamedInsight : '';
  const activeIsStreamingAi = streamMatchesCurrent ? isStreamingAi : false;
  const activeIsFromCache = streamMatchesCurrent ? isFromCache : false;
  const activeIsAnalyzing = streamMatchesCurrent ? isAnalyzing : false;
  const activeStreamBanner = streamMatchesCurrent ? streamBanner : null;

  const unscaledDisplayResult: AnalysisResult = useMemo(() => {
    if (activeQualityRejection) {
      return {
        ...instantDeterministicResult,
        qualityRejection: activeQualityRejection,
        mcpTrace:
          activeLiveSteps.length > 0
            ? activeLiveSteps
            : instantDeterministicResult.mcpTrace,
      };
    }

    const serverMatchesCurrent =
      Boolean(serverResult) &&
      streamMatchesCurrent &&
      serverResult?.profileId === activeProfile.id;

    const base =
      serverMatchesCurrent && serverResult
        ? serverResult
        : instantDeterministicResult;

    return {
      ...base,
      aiInsight: activeStreamedInsight || base.aiInsight,
      mcpTrace: activeLiveSteps.length > 0 ? activeLiveSteps : base.mcpTrace,
    };
  }, [
    activeQualityRejection,
    serverResult,
    streamMatchesCurrent,
    activeProfile.id,
    instantDeterministicResult,
    activeStreamedInsight,
    activeLiveSteps,
  ]);

  const displayResult: AnalysisResult = useMemo(() => {
    if (
      portionMultiplier === 1 ||
      unscaledDisplayResult.qualityRejection?.rejected ||
      unscaledDisplayResult.emergencyIntercept?.triggered ||
      (!unscaledDisplayResult.mealAnalysis && !unscaledDisplayResult.nutrition)
    ) {
      return unscaledDisplayResult;
    }

    let scaledMeal: MealAnalysis | undefined;
    let scaledNutrition: NutritionFacts | undefined;

    if (unscaledDisplayResult.mealAnalysis) {
      scaledMeal = scaleMealAnalysis(
        unscaledDisplayResult.mealAnalysis,
        portionMultiplier
      );
      scaledNutrition = {
        ...mealAnalysisToNutritionFacts(scaledMeal),
        servingLabel: `${portionMultiplier}× 份量估算（约 ${scaledMeal.totalCaloriesKcal} kcal）`,
      };
    } else if (unscaledDisplayResult.nutrition) {
      const baseNut = unscaledDisplayResult.nutrition;
      scaledNutrition = {
        servingLabel: `${baseNut.servingLabel}（${portionMultiplier}× 份量）`,
        energyKj: Math.max(0, Math.round(baseNut.energyKj * portionMultiplier)),
        proteinG: round1(Math.max(0, baseNut.proteinG * portionMultiplier)),
        fatG: round1(Math.max(0, baseNut.fatG * portionMultiplier)),
        carbG: round1(Math.max(0, baseNut.carbG * portionMultiplier)),
        sugarG: round1(Math.max(0, baseNut.sugarG * portionMultiplier)),
        sodiumMg: Math.max(0, Math.round(baseNut.sodiumMg * portionMultiplier)),
      };
    }

    const extractedItems =
      unscaledDisplayResult.extractedRawItems &&
      unscaledDisplayResult.extractedRawItems.length > 0
        ? unscaledDisplayResult.extractedRawItems
        : unscaledDisplayResult.ingredients
            .map((item) => item.name.trim())
            .filter((name) => name.length > 0);

    const recalculated = runDeterministicAnalysis({
      mode: unscaledDisplayResult.mode,
      itemTitle: unscaledDisplayResult.itemTitle,
      itemSubtitle: unscaledDisplayResult.itemSubtitle,
      extractedItems,
      drugItems: unscaledDisplayResult.drugItems,
      nutrition: scaledNutrition,
      mealAnalysis: scaledMeal,
      profile: activeProfile,
      imagePreviewDataUrl: unscaledDisplayResult.imagePreviewDataUrl,
      compressionStats: unscaledDisplayResult.compressionStats,
    });

    return {
      ...unscaledDisplayResult,
      overallRisk: recalculated.overallRisk,
      riskScore: recalculated.riskScore,
      verdictTitle: recalculated.verdictTitle,
      verdictSummary: recalculated.verdictSummary,
      deterministicOverrideApplied:
        recalculated.deterministicOverrideApplied ||
        recalculated.overallRisk === 'HIGH' ||
        recalculated.overallRisk === 'FATAL',
      nrvMetrics: recalculated.nrvMetrics,
      nutrition: recalculated.nutrition,
      mealAnalysis: recalculated.mealAnalysis,
      aiRecommendations: recalculated.aiRecommendations,
      saferAlternatives: recalculated.saferAlternatives,
    };
  }, [unscaledDisplayResult, portionMultiplier, activeProfile]);

  // MealBreakdownCard 内部会对 result.mealAnalysis 应用一次 portionMultiplier 缩放，传入 1× 基准 mealAnalysis 避免二次重复缩放
  const mealBreakdownResult: AnalysisResult = useMemo(
    () =>
      portionMultiplier === 1
        ? displayResult
        : {
            ...displayResult,
            mealAnalysis: unscaledDisplayResult.mealAnalysis,
          },
    [displayResult, unscaledDisplayResult.mealAnalysis, portionMultiplier]
  );

  const handleSwitchMode = (nextMode: ScanMode) => {
    setActiveMode(nextMode);
    if (
      currentOrigin.type === 'sample' &&
      currentOrigin.sample.mode !== nextMode
    ) {
      const matched = PRESET_SAMPLES.find((s) => s.mode === nextMode);
      if (matched) {
        setCurrentOrigin({ type: 'sample', sample: matched });
      }
    }
  };

  const handleNewSession = () => {
    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
    }
    setViewStage('welcome');
    setCustomInput('');
    setMobileSidebarOpen(false);
  };

  const handleLogMealCheckIn = async (payload: {
    mealSlot: MealSlot;
    scaledMeal: MealAnalysis;
    portionMultiplier: number;
  }) => {
    const { mealSlot, scaledMeal, portionMultiplier: mult } = payload;
    await addMealLog({
      id: `meal-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      dateKey: getLocalDateKey(),
      profileId: activeProfile.id,
      profileName: activeProfile.name,
      mealSlot,
      title: scaledMeal.mealTitle || displayResult.itemTitle,
      caloriesKcal: scaledMeal.totalCaloriesKcal,
      energyKj: scaledMeal.totalEnergyKj,
      proteinG: scaledMeal.totalProteinG,
      fatG: scaledMeal.totalFatG,
      carbG: scaledMeal.totalCarbG,
      sugarG: scaledMeal.totalSugarG,
      sodiumMg: scaledMeal.totalSodiumMg,
      fiberG: scaledMeal.totalFiberG,
      portionMultiplier: mult,
      items: scaledMeal.items,
      overallRisk: displayResult.overallRisk,
      thumbnailDataUrl: displayResult.imagePreviewDataUrl,
      createdAt: Date.now(),
      source: user ? 'cloud' : 'local',
    });
  };

  const requireLoginForFeature = (reason: string): boolean => {
    if (user) return true;
    openAuthModal(reason);
    return false;
  };

  const handleSelectSample = (sample: PresetSample) => {
    setActiveMode(sample.mode);
    setCurrentOrigin({ type: 'sample', sample });
    setViewStage('report');
    setBottomComposerMode('followup');
    setMobileSidebarOpen(false);
    reportScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectHistoryItem = (item: LocalHistoryRecord) => {
    const matchedProfile =
      (item.profileId && profiles.find((p) => p.id === item.profileId)) ||
      profiles.find((p) => p.name === item.profileName);

    setViewStage('report');
    setBottomComposerMode('followup');
    setMobileSidebarOpen(false);
    reportScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

    if (item.sampleId) {
      const matchedSample = PRESET_SAMPLES.find((s) => s.id === item.sampleId);
      if (matchedSample) {
        if (matchedProfile) setActiveProfileId(matchedProfile.id);
        setActiveMode(matchedSample.mode);
        setCurrentOrigin({ type: 'sample', sample: matchedSample });
        return;
      }
    }

    const storeState = useMediLensStore.getState();
    const cleanedTitle = item.itemTitle.replace(/^实拍检测：/, '').trim();
    const cachedByKey = item.cacheKey
      ? storeState.reportCache[item.cacheKey]?.result
      : undefined;
    const cachedByScan =
      !item.reportSnapshot && !cachedByKey
        ? Object.values(storeState.reportCache)
            .sort((a, b) => b.cachedAt - a.cachedAt)
            .find(
              (entry) =>
                entry.result.id === item.id ||
                (entry.result.profileSnapshotName === item.profileName &&
                  (entry.result.itemTitle === cleanedTitle ||
                    entry.result.itemTitle === item.itemTitle))
            )?.result
        : undefined;

    const fallbackCache = cachedByKey || cachedByScan;
    const restoredSnapshot = item.reportSnapshot || fallbackCache;
    if (restoredSnapshot) {
      const hydratedExtractedRawItems =
        restoredSnapshot.extractedRawItems &&
        restoredSnapshot.extractedRawItems.length > 0
          ? restoredSnapshot.extractedRawItems
          : fallbackCache?.extractedRawItems &&
            fallbackCache.extractedRawItems.length > 0
          ? fallbackCache.extractedRawItems
          : restoredSnapshot.ingredients
              .map((ing) => ing.name.trim())
              .filter((name) => name.length > 0);

      const hydratedSnapshot: AnalysisResult = {
        ...restoredSnapshot,
        extractedRawItems:
          hydratedExtractedRawItems.length > 0
            ? hydratedExtractedRawItems
            : undefined,
        drugItems: restoredSnapshot.drugItems ?? fallbackCache?.drugItems,
        nutrition: restoredSnapshot.nutrition ?? fallbackCache?.nutrition,
        mealAnalysis: restoredSnapshot.mealAnalysis ?? fallbackCache?.mealAnalysis,
        imagePreviewDataUrl:
          restoredSnapshot.imagePreviewDataUrl ||
          fallbackCache?.imagePreviewDataUrl ||
          item.thumbnailDataUrl,
        compressionStats:
          restoredSnapshot.compressionStats ?? fallbackCache?.compressionStats,
      };
      if (matchedProfile) setActiveProfileId(matchedProfile.id);
      setActiveMode(hydratedSnapshot.mode);
      setCurrentOrigin({
        type: 'history',
        recordId: item.id,
        snapshot: hydratedSnapshot,
      });
      return;
    }

    if (item.rawText) {
      if (matchedProfile) setActiveProfileId(matchedProfile.id);
      setActiveMode(item.mode);
      setCurrentOrigin({
        type: 'custom',
        rawText: item.rawText,
        mode: item.mode,
      });
      return;
    }

    if (matchedProfile) setActiveProfileId(matchedProfile.id);
    setActiveMode(item.mode);
    const summarySnapshot: AnalysisResult = {
      id: item.id,
      timestamp: item.createdAt,
      mode: item.mode,
      itemTitle: cleanedTitle || item.itemTitle,
      itemSubtitle: '云端同步历史摘要（完整配料与实拍原图仅留存于原拍摄设备本机）',
      profileId: matchedProfile?.id || activeProfile.id,
      profileSnapshotName: item.profileName,
      overallRisk: item.overallRisk,
      riskScore:
        item.overallRisk === 'FATAL'
          ? 8
          : item.overallRisk === 'HIGH'
          ? 26
          : item.overallRisk === 'CAUTION'
          ? 64
          : 95,
      verdictTitle: item.summary || item.itemTitle,
      verdictSummary:
        '该记录来自账号云端摘要同步。出于“实拍原图不出端”的隐私保护设计，完整配料表与原始照片仅保存在当时检测设备的浏览器本地。',
      ingredients: [],
      conflicts: [],
      aiRecommendations: [
        '如需查看详细配料拆解或切换其他人群重算，可在原设备打开或在左侧重新拍照/输入配料名称。',
      ],
      saferAlternatives: [],
      mcpTrace: [],
      ragReferences: [],
      deterministicOverrideApplied:
        item.overallRisk === 'FATAL' || item.overallRisk === 'HIGH',
      canExportSchedule: false,
      imagePreviewDataUrl: item.thumbnailDataUrl,
    };
    setCurrentOrigin({
      type: 'history',
      recordId: item.id,
      snapshot: summarySnapshot,
      summaryOnly: true,
    });
  };

  const handleCustomSubmit = (
    e?: React.FormEvent,
    presetText?: string,
    forceMode?: ScanMode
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
    setViewStage('report');
    setBottomComposerMode('followup');
    setCustomInput('');
    setMobileSidebarOpen(false);
    reportScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTriggerUpload = () => {
    if (
      !requireLoginForFeature(
        activeMode === 'meal'
          ? '登录后即可上传餐盘/食物照片，调用视觉大模型估算每道菜热量与营养明细（支持评委演示号一键登录）。'
          : '登录后即可解锁上传食品包装与药盒图片的视觉多模态识图（原图仅留本机，支持涂抹隐私）。'
      )
    ) {
      return;
    }
    fileInputRef.current?.click();
  };

  const handleTriggerCamera = () => {
    if (
      !requireLoginForFeature(
        activeMode === 'meal'
          ? '登录后即可开启摄像头拍食物算热量，并生成专属营养建议与今日打卡（支持评委演示号 1 秒一键登录）。'
          : '登录后即可开启实时摄像头拍照识图与清晰度门控检测（支持评委演示号 1 秒一键登录）。'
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
    setViewStage('report');
    setBottomComposerMode('followup');
    setRecordsOpen(false);
    setMobileSidebarOpen(false);
    reportScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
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
            mealSummary: displayResult.mealAnalysis
              ? `估算总热量 ${displayResult.mealAnalysis.totalCaloriesKcal} kcal（蛋白 ${displayResult.mealAnalysis.totalProteinG}g、碳水 ${displayResult.mealAnalysis.totalCarbG}g、脂肪 ${displayResult.mealAnalysis.totalFatG}g、钠 ${displayResult.mealAnalysis.totalSodiumMg}mg），包含：${displayResult.mealAnalysis.items
                  .map((i) => `${i.name}(${i.portionLabel},${i.caloriesKcal}kcal)`)
                  .join('、')}`
              : undefined,
            conflicts: displayResult.conflicts.map(
              (c) => `[${c.severity}] ${c.headline}：${c.actionAdvice}`
            ),
            recommendations: displayResult.aiRecommendations,
            saferAlternatives: displayResult.saferAlternatives,
          },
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
        placeholder: '输入本餐菜品，如：红烧肉120g、白米饭、清炒西兰花…',
        suggestions: [
          {
            label: '拆解「红烧肉盖饭配例汤」整餐热量与高血压控钠红线',
            Icon: Flame,
            action: () => braised && handleSelectSample(braised),
          },
          {
            label: '评估「轻食鸡胸肉荞麦碗」蛋白质与膳食纤维配比',
            Icon: Utensils,
            action: () => fitness && handleSelectSample(fitness),
          },
          {
            label: '快速估算：煎蛋 2 个、全麦吐司 2 片、无糖拿铁',
            Icon: Sparkles,
            action: () =>
              handleCustomSubmit(
                undefined,
                '煎蛋2个、全麦吐司2片、拿铁',
                'meal'
              ),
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
        placeholder: '输入药名或活性成分，如：布洛芬缓释胶囊、999 感冒灵…',
        suggestions: [
          {
            label: '多药叠加扫雷：999 感冒灵颗粒 × 泰诺酚麻美敏片',
            Icon: Pill,
            action: () => coldMeds && handleSelectSample(coldMeds),
          },
          {
            label: '双硫仑硬锁核验：头孢克肟分散片 × 传统藿香正气水',
            Icon: ShieldAlert,
            action: () => cefixime && handleSelectSample(cefixime),
          },
          {
            label: '按当前常备药箱自检：布洛芬缓释胶囊',
            Icon: Sparkles,
            action: () =>
              handleCustomSubmit(undefined, '布洛芬缓释胶囊', 'drug'),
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
      placeholder: '输入配料表或添加剂名称，如：脱氢乙酸钠、西柚汁、安赛蜜…',
      suggestions: [
        {
          label: '食药跨界核验：「鲜榨红西柚气泡饮」与慢病老人在服氨氯地平冲突',
          Icon: ShieldAlert,
          action: () => grapefruit && handleSelectSample(grapefruit),
        },
        {
          label: '新国标禁添检查：「法式夹心蛋黄派（旧标）」脱氢乙酸钠与过敏原',
          Icon: Utensils,
          action: () => yolkPie && handleSelectSample(yolkPie),
        },
        {
          label: '快速自检配料：脱氢乙酸钠、果葡糖浆、安赛蜜',
          Icon: Sparkles,
          action: () =>
            handleCustomSubmit(
              undefined,
              '脱氢乙酸钠、果葡糖浆、安赛蜜',
              'food'
            ),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMode, user]);

  // 左侧栏主体内容（桌面端显示模式滑块 + 当前图片 + 记录；移动端模式切换外移至底部 Gemini 样式，且展开记录时自动隐藏当前图片）
  const renderSidebarBody = (isMobile: boolean) => (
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
            onClick={handleNewSession}
            title="新建核验"
            aria-label="新建核验"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
          >
            <SquarePen className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => {
              if (isMobile) {
                setMobileSidebarOpen(false);
              } else {
                setSidebarOpen(false);
              }
            }}
            title="收起侧边栏"
            aria-label="收起侧边栏"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
          >
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* 【红框 1】桌面端横向拖动的三功能模式选择滑块（移动端改由底部 Gemini 风格切换条承载） */}
      {!isMobile && (
        <div className="shrink-0 px-3 pt-3 pb-3 border-b border-[var(--border-hairline)]">
          <HorizontalModeSlider value={activeMode} onChange={handleSwitchMode} />
        </div>
      )}

      {/* 【红框 2】单张当前图片展示槽（移动端展开上传记录后自动隐藏，避免遮挡记录列表） */}
      {(!isMobile || !recordsOpen) && (
        <div className="shrink-0 px-3 py-3 border-b border-[var(--border-hairline)] space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11.5px] font-semibold text-[var(--ink-primary)]">
              当前图片
            </span>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleTriggerUpload}
                title={activeMode === 'meal' ? '上传餐盘照片' : '上传包装或药盒照片'}
                className="inline-flex items-center gap-1 h-6 px-2 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors duration-150"
              >
                <ImagePlus className="h-3 w-3 shrink-0" strokeWidth={1.85} />
                <span>上传</span>
              </button>
              <button
                type="button"
                onClick={handleTriggerCamera}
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
              onClick={() => {
                setViewStage('report');
                setMobileSidebarOpen(false);
              }}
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
          ) : currentOrigin.type === 'sample' ? (
            <button
              type="button"
              onClick={() => handleSelectSample(currentOrigin.sample)}
              className="group w-full text-left rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] overflow-hidden hover:border-[#0B1210] transition-colors duration-150"
            >
              <div className="relative w-full">
                <SamplePackagingVisual
                  sample={currentOrigin.sample}
                  hasLocalFile={localSampleSet.has(currentOrigin.sample.edgeOneFile)}
                  compact
                />
                <span className="absolute top-1.5 left-1.5 z-10 rounded-[3px] bg-[#0B1210]/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#F6F5F0]">
                  内置示例
                </span>
              </div>
              <div className="px-2.5 py-2 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] font-semibold text-[var(--ink-primary)] truncate group-hover:text-emeraldLab-700 transition-colors duration-150">
                    {currentOrigin.sample.title}
                  </p>
                  <span className="text-[10px] text-[var(--ink-secondary)] shrink-0">
                    {currentOrigin.sample.tag}
                  </span>
                </div>
                <p className="text-[10.5px] text-[var(--ink-secondary)] truncate">
                  {currentOrigin.sample.subtitle}
                </p>
              </div>
            </button>
          ) : (
            <div className="rounded-[6px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)]/70 px-3 py-5 text-center space-y-2">
              <p className="text-[12px] font-semibold text-[var(--ink-primary)] truncate">
                {displayResult.itemTitle}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                当前为文本核验记录，暂无关联图片
              </p>
              <button
                type="button"
                onClick={handleTriggerUpload}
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
              onClick={() => {
                setRecordsOpen(true);
                setRecordCategory('samples');
              }}
              className="font-medium text-emeraldLab-700 hover:underline underline-offset-2"
            >
              切换示例
            </button>
          </div>
        </div>
      )}

      {/* 【红框 3】默认折叠起来的记录区（内含「上传记录」与「内置示例」两个独立分类） */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--bg-canvas)]/35">
        <button
          type="button"
          aria-expanded={recordsOpen}
          onClick={() => setRecordsOpen((prev) => !prev)}
          className="shrink-0 w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 hover:bg-[var(--bg-canvas)] transition-colors duration-150"
        >
          <div className="flex items-center gap-2 min-w-0">
            <History
              className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0"
              strokeWidth={1.85}
            />
            <span className="text-[12.5px] font-semibold text-[var(--ink-primary)] truncate">
              上传记录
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
                aria-label="摘要云端同步"
              />
            ) : (
              <HardDrive className="h-3 w-3" aria-label="仅存本机" />
            )}
            <ChevronDown
              className={cn(
                'h-4 w-4 transition-transform duration-200',
                recordsOpen && 'rotate-180'
              )}
              strokeWidth={1.8}
            />
          </div>
        </button>

        {recordsOpen && (
          <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-surface)] overflow-hidden">
            {/* 记录内部分类：上传记录 / 内置示例 */}
            <div
              role="tablist"
              aria-label="记录分类切换"
              className="shrink-0 grid grid-cols-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/65"
            >
              <button
                type="button"
                role="tab"
                aria-selected={recordCategory === 'uploads'}
                onClick={() => setRecordCategory('uploads')}
                className={cn(
                  'relative py-2 px-2 text-[11.5px] font-semibold transition-colors duration-150 flex items-center justify-center gap-1.5',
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
                type="button"
                role="tab"
                aria-selected={recordCategory === 'samples'}
                onClick={() => setRecordCategory('samples')}
                className={cn(
                  'relative py-2 px-2 text-[11.5px] font-semibold transition-colors duration-150 flex items-center justify-center gap-1.5 border-l border-[var(--border-hairline)]',
                  recordCategory === 'samples'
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
            <div className="flex-1 min-h-0 overflow-y-auto overlay-scroll">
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
                        ((currentOrigin.type === 'history' &&
                          currentOrigin.recordId === item.id) ||
                          (currentOrigin.type === 'sample' &&
                            Boolean(item.sampleId) &&
                            currentOrigin.sample.id === item.sampleId &&
                            activeProfile.name === item.profileName));

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectHistoryItem(item)}
                          className={cn(
                            'group w-full text-left flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-[11.5px] transition-colors duration-150',
                            isActiveHistory
                              ? 'bg-[var(--bg-canvas)] border-l-2 border-l-[#0B1210]'
                              : 'hover:bg-[var(--bg-canvas)]/70'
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
                    const isSelected =
                      currentOrigin.type === 'sample' &&
                      currentOrigin.sample.id === sample.id;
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
                        onClick={() => handleSelectSample(sample)}
                        className={cn(
                          'group w-full text-left flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-[11.5px] transition-colors duration-150',
                          isSelected
                            ? 'bg-[var(--bg-canvas)] border-l-2 border-l-[#0B1210]'
                            : 'hover:bg-[var(--bg-canvas)]/70'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 shrink-0">
                            <SamplePackagingVisual
                              sample={sample}
                              hasLocalFile={localSampleSet.has(sample.edgeOneFile)}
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
            onClick={() => openAuthModal()}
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
              onClick={() => void logout()}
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

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-[var(--bg-canvas)]">
      {/* 隐藏文件上传控件（侧边栏与主输入栏共用） */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* 桌面端可折叠左侧边栏 */}
      <aside
        aria-label="工作台侧边导航栏"
        className={cn(
          'hidden lg:block h-full shrink-0 border-r border-[var(--border-hairline)] transition-[width,opacity] duration-200 ease-out overflow-hidden',
          sidebarOpen ? 'w-[288px] opacity-100' : 'w-0 opacity-0 border-r-0'
        )}
      >
        <div className="w-[288px] h-full">{renderSidebarBody(false)}</div>
      </aside>

      {/* 移动端滑出侧边栏抽屉 */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-[65] flex lg:hidden bg-[#0B1210]/55 backdrop-blur-[2px]"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <aside
            aria-label="工作台侧边导航栏"
            onClick={(e) => e.stopPropagation()}
            className="w-[min(86vw,308px)] h-full shadow-specimen"
          >
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}

      {/* 右侧主画布 */}
      <div className="relative flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-[var(--bg-canvas)]">
        {/* 主区顶栏：与左侧品牌栏同高 h-14 齐平，底线无缝对齐 */}
        <header className="h-14 shrink-0 px-3 sm:px-5 flex items-center justify-between gap-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-sm z-20">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {/* 移动端始终显示、桌面端仅折叠时显示侧边栏展开按钮 */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="展开工作台侧边栏"
              className="lg:hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors duration-150"
            >
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.8} />
            </button>

            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="展开侧边栏"
                aria-label="展开侧边栏"
                className="hidden lg:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors duration-150"
              >
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.8} />
              </button>
            )}

            {/* 人群视角胶囊秒切条（<50ms 即时重算） */}
            <div
              role="tablist"
              aria-label="适用人群健康视角切换"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 min-w-0"
            >
              {profiles.map((profile) => {
                const isActive = profile.id === activeProfile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveProfileId(profile.id)}
                    className={cn(
                      'relative overflow-hidden inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[12px] font-medium whitespace-nowrap shrink-0 transition-[background-color,color,border-color,transform] duration-150 enabled:active:scale-[0.96]',
                      isActive
                        ? 'bg-[#0B1210] text-[#F6F5F0] border-[#0B1210]'
                        : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    )}
                  >
                    <span>{profile.name}</span>
                    <span
                      className={cn(
                        'font-mono text-[10.5px] tabular-num',
                        isActive ? 'text-[#FBBF24]' : 'text-[var(--ink-secondary)]'
                      )}
                    >
                      {profile.age}岁
                    </span>
                    {profile.medications.length > 0 && (
                      <span
                        className={cn(
                          'hidden sm:inline-flex items-center gap-0.5 font-mono text-[10px] tabular-num',
                          isActive ? 'text-[#FB923C]' : 'text-risk-caution'
                        )}
                      >
                        <Pill className="h-2.5 w-2.5" />
                        {profile.medications.length}
                      </span>
                    )}
                    {isActive && (
                      <motion.span
                        layoutId="workbenchActiveMemberRail"
                        transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-2 bottom-0 h-[2px] bg-prism-bar-dark"
                      />
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full border border-dashed border-[var(--border-strong)] bg-transparent text-[12px] font-medium text-[var(--ink-secondary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 hover:bg-[var(--bg-surface)] whitespace-nowrap shrink-0 transition-colors duration-150"
              >
                <SlidersHorizontal className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                <span className="hidden sm:inline">管理药箱</span>
              </button>
            </div>
          </div>

          {/* 右上操作胶囊（呼应参考图右上角胶囊 + 快捷新建图标） */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-[border-color,transform] duration-150 whitespace-nowrap active:scale-[0.96]"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              <span className="hidden sm:inline">返回首页</span>
            </Link>

            {viewStage === 'report' && (
              <button
                type="button"
                onClick={handleNewSession}
                title="返回居中新建核验页"
                aria-label="返回居中新建核验页"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <SquarePen className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </header>

        {/* 状态 A：桌面端居中悬浮画布 / 移动端 Gemini 风格底部对话画布 */}
        {viewStage === 'welcome' ? (
          <>
            {/* 移动端欢迎态：上方居中问候与快捷入口，下方固定 Gemini 模式切换 + 对话框 */}
            <div className="flex lg:hidden flex-1 min-h-0 flex-col overflow-hidden bg-prism-ambient-workbench">
              <div className="flex-1 min-h-0 overflow-y-auto overlay-scroll px-4 sm:px-6 pt-4 pb-3 flex flex-col">
                <div className="my-auto w-full max-w-[540px] mx-auto flex flex-col items-center py-3">
                  {/* 当前守护成员上下文提示 */}
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="mb-4 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl sm:rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 backdrop-blur-sm px-3.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:border-emeraldLab-600 transition-colors duration-150"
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
                      onClick={handleTriggerUpload}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" strokeWidth={1.85} />
                      <span>
                        {activeMode === 'meal' ? '上传餐盘照片' : '上传包装 / 药盒'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleTriggerCamera}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-prismOrange-600 transition-colors duration-150 enabled:active:scale-[0.96]"
                    >
                      <Camera className="h-3.5 w-3.5 text-prismOrange-600 shrink-0" strokeWidth={1.85} />
                      <span>实时拍照识图</span>
                    </button>

                    {activeMode === 'meal' && (
                      <button
                        type="button"
                        onClick={() => {
                          const mealSample = PRESET_SAMPLES.find((s) => s.mode === 'meal');
                          if (mealSample) {
                            handleSelectSample(mealSample);
                          } else {
                            setViewStage('report');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
                      >
                        <Flame className="h-3.5 w-3.5 text-prismOrange-600 shrink-0" strokeWidth={1.85} />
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
                          className="group w-full flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-[13.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]/85 hover:text-[var(--ink-primary)] transition-colors duration-150"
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
                      <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-[20px] sm:rounded-full bg-[#0B1210] text-[#F6F5F0] px-3.5 py-2 sm:pl-3.5 sm:pr-1.5 sm:py-1 border border-[rgba(246,245,240,0.14)]">
                        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-center">
                          <Lock className="h-3 w-3 text-[#FBBF24] shrink-0" />
                          <span>
                            左侧 {PRESET_SAMPLES.length} 组标本免登录秒测；登录后解锁实拍识图与追问
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => openAuthModal()}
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
              <div className="shrink-0 px-3.5 sm:px-6 pt-2 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent">
                <div className="mx-auto w-full max-w-[660px] flex flex-col items-center gap-2.5">
                  <MobileGeminiModeSwitcher
                    value={activeMode}
                    onChange={handleSwitchMode}
                    layoutId="mobileWelcomeModePill"
                  />

                  <form
                    onSubmit={(e) => handleCustomSubmit(e)}
                    className="w-full"
                  >
                    <div className="relative flex items-center gap-1.5 rounded-[28px] bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2.5 py-1.5 shadow-[0_12px_36px_-14px_rgba(11,18,16,0.18)] focus-within:border-emeraldLab-600 focus-within:ring-2 focus-within:ring-emeraldLab-600/75 transition-[border-color,box-shadow] duration-150">
                      <button
                        type="button"
                        onClick={handleTriggerUpload}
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

                      <label htmlFor="welcome-workbench-input-mobile" className="sr-only">
                        输入配料表、菜名或药品名称
                      </label>
                      <input
                        id="welcome-workbench-input-mobile"
                        name="customInput"
                        type="text"
                        value={customInput}
                        onChange={(e) => setCustomInput(e.target.value)}
                        placeholder={welcomeCopy.placeholder}
                        className="flex-1 min-w-0 bg-transparent py-2 text-base sm:text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]/80 focus:outline-none"
                      />

                      <button
                        type="button"
                        onClick={handleTriggerCamera}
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
                          <ArrowUp className="h-4 w-4 text-[#FBBF24]" strokeWidth={2.2} />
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
                  onClick={() => setDrawerOpen(true)}
                  className="mb-4 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 backdrop-blur-sm px-3.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:border-emeraldLab-600 transition-colors duration-150"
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
                  onSubmit={(e) => handleCustomSubmit(e)}
                  className="w-full max-w-[660px]"
                >
                  <div className="relative flex items-center gap-2 rounded-[28px] bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3 py-2 shadow-[0_12px_36px_-14px_rgba(11,18,16,0.16)] focus-within:border-emeraldLab-600 focus-within:ring-2 focus-within:ring-emeraldLab-600/75 transition-[border-color,box-shadow] duration-150">
                    <button
                      type="button"
                      onClick={handleTriggerUpload}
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

                    <label htmlFor="welcome-workbench-input-desktop" className="sr-only">
                      输入配料表、菜名或药品名称
                    </label>
                    <input
                      id="welcome-workbench-input-desktop"
                      name="customInput"
                      type="text"
                      value={customInput}
                      onChange={(e) => setCustomInput(e.target.value)}
                      placeholder={welcomeCopy.placeholder}
                      className="flex-1 min-w-0 bg-transparent py-2 text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]/80 focus:outline-none"
                    />

                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] shrink-0">
                      <activeModeMeta.Icon className="h-3 w-3 text-emeraldLab-700" />
                      <span>{activeModeMeta.label}</span>
                    </span>

                    <button
                      type="button"
                      onClick={handleTriggerCamera}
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
                        <ArrowUp className="h-4 w-4 text-[#FBBF24]" strokeWidth={2.2} />
                      )}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
                      />
                    </button>
                  </div>
                </form>

                {/* 胶囊下方快捷操作按钮组（对标参考图胶囊下方轻量双胶囊） */}
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleTriggerUpload}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-emeraldLab-700" strokeWidth={1.85} />
                    <span>
                      {activeMode === 'meal' ? '上传餐盘照片' : '上传包装 / 药盒'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTriggerCamera}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-prismOrange-600 transition-colors duration-150 enabled:active:scale-[0.96]"
                  >
                    <Camera className="h-3.5 w-3.5 text-prismOrange-600" strokeWidth={1.85} />
                    <span>实时拍照识图</span>
                  </button>

                  {activeMode === 'meal' && (
                    <button
                      type="button"
                      onClick={() => {
                        const mealSample = PRESET_SAMPLES.find((s) => s.mode === 'meal');
                        if (mealSample) {
                          handleSelectSample(mealSample);
                        } else {
                          setViewStage('report');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12.5px] font-medium text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(11,18,16,0.04)] hover:border-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
                    >
                      <Flame className="h-3.5 w-3.5 text-prismOrange-600" strokeWidth={1.85} />
                      <span>打开今日热量账本</span>
                    </button>
                  )}
                </div>

                {/* 三条简洁快捷示例行（对标参考图输入框下方三条推荐） */}
                <div className="mt-7 w-full max-w-[540px] space-y-1">
                  {welcomeCopy.suggestions.map((sug) => {
                    const SugIcon = sug.Icon;
                    return (
                      <button
                        key={sug.label}
                        type="button"
                        onClick={sug.action}
                        className="group w-full flex items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-left text-[13.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]/85 hover:text-[var(--ink-primary)] transition-colors duration-150"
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
                  <div className="inline-flex flex-wrap items-center justify-center gap-2.5 rounded-full bg-[#0B1210] text-[#F6F5F0] pl-3.5 pr-1.5 py-1 border border-[rgba(246,245,240,0.14)]">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px]">
                      <Lock className="h-3 w-3 text-[#FBBF24]" />
                      <span>
                        左侧 {PRESET_SAMPLES.length} 组标本免登录秒测；登录后解锁实拍识图与追问
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => openAuthModal()}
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
        ) : (
          /* 状态 B：沉浸式检测报告流 + 底部悬浮胶囊输入栏 */
          <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            <div
              ref={reportScrollRef}
              className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 pt-4 pb-6 lg:pb-36"
            >
              <div className="mx-auto max-w-[880px] space-y-5">
                {/* 当前成员红线快览条 */}
                <div className="rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ink-secondary)]">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {activeProfile.name}红线
                    </span>
                    <span>
                      糖上限{' '}
                      <strong className="font-mono tabular-num text-[var(--ink-primary)]">
                        {activeProfile.dailyLimits.sugarGrams}g
                      </strong>
                    </span>
                    <span>
                      钠上限{' '}
                      <strong className="font-mono tabular-num text-[var(--ink-primary)]">
                        {activeProfile.dailyLimits.sodiumMg}mg
                      </strong>
                    </span>
                    {activeProfile.medications.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#854D0E] font-medium">
                        <Pill className="h-3 w-3 text-risk-caution shrink-0" />
                        <span>
                          在服：
                          {activeProfile.medications
                            .map((m) => m.brandName.split('（')[0])
                            .join('、')}
                        </span>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="text-[12px] font-medium text-emeraldLab-700 hover:underline underline-offset-2 shrink-0"
                  >
                    调整档案与药箱
                  </button>
                </div>

                {activeStreamBanner && (
                  <div
                    role="status"
                    className="rounded-[4px] bg-risk-cautionBg border-l-2 border-risk-caution px-4 py-2.5 text-[13px] text-[#854D0E]"
                  >
                    {activeStreamBanner}
                  </div>
                )}

                {/* 餐食热量模式：今日饮食热量账本 */}
                {(activeMode === 'meal' || displayResult.mode === 'meal') && (
                  <DailyCalorieTrackerCard
                    profile={activeProfile}
                    mealLogs={mealLogs}
                    isLoggedIn={Boolean(user)}
                    onDeleteLog={removeMealLog}
                  />
                )}

                {/* 选中预置标本时的实拍档案抬头条 */}
                {currentOrigin.type === 'sample' && !displayResult.imagePreviewDataUrl && (
                  <div className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-full sm:w-40 shrink-0">
                      <SamplePackagingVisual
                        sample={currentOrigin.sample}
                        hasLocalFile={localSampleSet.has(currentOrigin.sample.edgeOneFile)}
                        compact
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-num text-[var(--ink-secondary)]">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {currentOrigin.sample.packagingMeta.brandMark}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-3 w-px bg-[var(--border-hairline)]"
                        />
                        <span>规格：{currentOrigin.sample.packagingMeta.netWeight}</span>
                        <span
                          aria-hidden="true"
                          className="h-3 w-px bg-[var(--border-hairline)]"
                        />
                        <span>{currentOrigin.sample.packagingMeta.barcode}</span>
                      </div>
                      <p className="font-serif text-[16px] font-bold text-[var(--ink-primary)] leading-[1.3]">
                        {currentOrigin.sample.title}
                      </p>
                      <p className="text-[12px] text-[var(--ink-secondary)] leading-[1.5]">
                        关键成分特征：{currentOrigin.sample.packagingMeta.highlightLine}
                      </p>
                    </div>
                  </div>
                )}

                {/* 本地实拍图缩略预览 */}
                {displayResult.imagePreviewDataUrl && (
                  <div className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 flex items-center gap-3.5">
                    <img
                      src={displayResult.imagePreviewDataUrl}
                      alt="已上传图片预览"
                      className="h-14 w-14 rounded-[3px] object-cover outline outline-1 -outline-offset-1 outline-black/10 shrink-0"
                    />
                    <div className="min-w-0 text-[13px] space-y-0.5">
                      <p className="font-semibold text-[var(--ink-primary)]">
                        已载入实拍原图（原图仅留存本机，不落盘云端）
                      </p>
                      {displayResult.compressionStats && (
                        <p className="font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                          {displayResult.compressionStats.redacted
                            ? '已完成局部隐私涂抹 | '
                            : ''}
                          压缩体积{' '}
                          {formatBytes(displayResult.compressionStats.compressedBytes)}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* 1. 核心安全裁决书 */}
                <VerdictHeroCard
                  result={displayResult}
                  isStreamingAi={activeIsStreamingAi}
                  isFromCache={activeIsFromCache}
                  onRefreshAi={user ? handleForceRefreshAi : undefined}
                  onOpenPoster={() => setPosterOpen(true)}
                  onRetakeCamera={handleTriggerCamera}
                  onReuploadImage={handleTriggerUpload}
                />

                {/* 非拒答且非急症拦截时展示完整临床图谱 */}
                {!displayResult.qualityRejection?.rejected &&
                  !displayResult.emergencyIntercept?.triggered && (
                    <>
                      {displayResult.mealAnalysis &&
                        unscaledDisplayResult.mealAnalysis && (
                          <MealBreakdownCard
                            result={mealBreakdownResult}
                            profile={activeProfile}
                            portionMultiplier={portionMultiplier}
                            onChangePortionMultiplier={setPortionMultiplier}
                            onLogMeal={handleLogMealCheckIn}
                          />
                        )}

                      <ConflictGraph
                        conflicts={displayResult.conflicts}
                        onSelectCitation={(ref) => setSelectedCitation(ref)}
                      />

                      <NutritionGaugeChart result={displayResult} />

                      <IngredientWall
                        ingredients={displayResult.ingredients}
                        selectedCitation={selectedCitation}
                        onSelectCitation={setSelectedCitation}
                      />

                      {/* 多轮追问对话流（有追问记录时清晰呈现在报告下方） */}
                      {followUpMessages.length > 0 && (
                        <section className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden">
                          <div className="px-5 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
                            <h3 className="font-serif text-[15px] font-bold text-[var(--ink-primary)]">
                              与鏡音的追问记录
                            </h3>
                            <button
                              type="button"
                              onClick={() => setCachedChat(chatScopeKey, [])}
                              className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-secondary)] hover:text-risk-danger transition-colors duration-150"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>清空追问</span>
                            </button>
                          </div>

                          <div className="divide-y divide-[var(--border-hairline)]">
                            {followUpMessages.map((msg) => (
                              <div
                                key={msg.id}
                                className={cn(
                                  'px-5 py-3.5 text-[13px] leading-[1.6] whitespace-pre-wrap',
                                  msg.role === 'user'
                                    ? 'bg-[var(--bg-canvas)]/70 text-[var(--ink-primary)]'
                                    : msg.emergency
                                    ? 'bg-risk-dangerBg border-l-2 border-l-risk-danger text-[#991B1B] font-semibold'
                                    : 'bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                                )}
                              >
                                <p className="text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                                  {msg.role === 'user' ? '我的提问' : '鏡音核验回复'}
                                </p>
                                {msg.role === 'assistant' ? (
                                  msg.text ? (
                                    <RichText
                                      text={msg.text}
                                      className={
                                        msg.emergency ? 'text-[#991B1B]' : undefined
                                      }
                                    />
                                  ) : (
                                    <p className="text-[var(--ink-secondary)]">
                                      {msg.streaming
                                        ? '鏡音正在结合当前报告与国标库整理回复…'
                                        : ''}
                                    </p>
                                  )
                                ) : (
                                  <p>{msg.text}</p>
                                )}

                                {msg.citations && msg.citations.length > 0 && (
                                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                                    {msg.citations.map((c) => (
                                      <span
                                        key={c.code}
                                        className="rounded-[2px] bg-emeraldLab-50 border border-emeraldLab-600/25 px-1.5 py-0.5 font-mono text-[10px] text-emeraldLab-900"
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
                                          profileName:
                                            displayResult.profileSnapshotName,
                                          note: displayResult.verdictTitle,
                                        });
                                      triggerFileDownload(
                                        icsText,
                                        msg.ics?.filename ||
                                          `medikagami-${displayResult.profileSnapshotName}-提醒.ics`,
                                        'text/calendar;charset=utf-8'
                                      );
                                    }}
                                    className="mt-3 inline-flex items-center gap-1.5 h-8 px-3 rounded-[4px] bg-emeraldLab-700 text-[12px] font-medium text-white hover:bg-emeraldLab-600 transition-colors duration-150 enabled:active:scale-[0.96]"
                                  >
                                    <CalendarPlus className="h-3.5 w-3.5" />
                                    <span>下载 MCP 生成的手机提醒日历 (.ics)</span>
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                    </>
                  )}

                {/* Agent & MCP 确定性执行链 */}
                {displayResult.mcpTrace.length > 0 && (
                  <AgentTraceCard
                    steps={displayResult.mcpTrace}
                    isRunning={activeIsAnalyzing}
                  />
                )}
              </div>
            </div>

            {/* 报告态底部胶囊输入栏（移动端实底固定防重叠 + Gemini 模式切换；桌面端悬浮渐隐） */}
            <div className="shrink-0 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:bottom-0 z-20 border-t border-[var(--border-hairline)] lg:border-t-0 bg-[var(--bg-canvas)]/95 backdrop-blur-md lg:bg-transparent lg:backdrop-blur-none lg:bg-gradient-to-t lg:from-[var(--bg-canvas)] lg:via-[var(--bg-canvas)]/95 lg:to-transparent px-3.5 sm:px-6 pt-2.5 lg:pt-6 pb-[max(0.875rem,env(safe-area-inset-bottom))] lg:pb-4">
              <div className="lg:pointer-events-auto mx-auto max-w-[740px]">
                <div className="lg:hidden mb-2 flex justify-center">
                  <MobileGeminiModeSwitcher
                    value={activeMode}
                    onChange={handleSwitchMode}
                    layoutId="mobileReportModePill"
                  />
                </div>
                <form
                  onSubmit={(e) => {
                    if (bottomComposerMode === 'followup') {
                      void handleFollowUp(e);
                    } else {
                      handleCustomSubmit(e);
                    }
                  }}
                  className="flex items-center gap-2 rounded-[26px] bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2.5 py-1.5 shadow-[0_10px_32px_-12px_rgba(11,18,16,0.18)] focus-within:border-emeraldLab-600 focus-within:ring-2 focus-within:ring-emeraldLab-600/75 transition-[border-color,box-shadow] duration-150"
                >
                  <button
                    type="button"
                    onClick={handleTriggerUpload}
                    title="上传新包装/餐盘/药盒图片"
                    aria-label="上传新图片"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                  </button>

                  {/* 移动端单按钮模式切换 */}
                  <button
                    type="button"
                    onClick={() =>
                      setBottomComposerMode((m) =>
                        m === 'followup' ? 'analyze' : 'followup'
                      )
                    }
                    className="sm:hidden inline-flex items-center h-7 px-2 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--ink-primary)] shrink-0"
                  >
                    {bottomComposerMode === 'followup' ? '追问' : '新核验'}
                  </button>

                  {/* 追问当前报告 / 新核验 轻量切换 */}
                  <div className="hidden sm:inline-flex items-center rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-0.5 shrink-0 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setBottomComposerMode('followup')}
                      className={cn(
                        'px-2.5 py-1 rounded-full font-medium transition-colors duration-150',
                        bottomComposerMode === 'followup'
                          ? 'bg-[#0B1210] text-[#F6F5F0]'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      )}
                    >
                      追问鏡音
                    </button>
                    <button
                      type="button"
                      onClick={() => setBottomComposerMode('analyze')}
                      className={cn(
                        'px-2.5 py-1 rounded-full font-medium transition-colors duration-150',
                        bottomComposerMode === 'analyze'
                          ? 'bg-[#0B1210] text-[#F6F5F0]'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      )}
                    >
                      新核验
                    </button>
                  </div>

                  <label htmlFor="report-bottom-composer" className="sr-only">
                    {bottomComposerMode === 'followup'
                      ? '向鏡音追问当前报告'
                      : '输入新配料、菜品或药名核验'}
                  </label>
                  <input
                    id="report-bottom-composer"
                    type="text"
                    value={
                      bottomComposerMode === 'followup' ? followUpInput : customInput
                    }
                    onChange={(e) =>
                      bottomComposerMode === 'followup'
                        ? setFollowUpInput(e.target.value)
                        : setCustomInput(e.target.value)
                    }
                    placeholder={
                      bottomComposerMode === 'followup'
                        ? displayResult.mode === 'meal'
                          ? `追问鏡音：“${activeProfile.name}主食减半少多少大卡？”`
                          : `追问鏡音：“${activeProfile.name}隔两小时后能吃吗？”或“生成服药日历”`
                        : welcomeCopy.placeholder
                    }
                    className="flex-1 min-w-0 bg-transparent py-1.5 text-base sm:text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]/80 focus:outline-none"
                  />

                  <button
                    type="button"
                    onClick={handleTriggerCamera}
                    title="摄像头实时拍照"
                    aria-label="摄像头实时拍照"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 enabled:active:scale-[0.96]"
                  >
                    <Camera className="h-4 w-4" strokeWidth={1.85} />
                  </button>

                  <button
                    type="submit"
                    disabled={
                      bottomComposerMode === 'followup' ? chatStreaming : isAnalyzing
                    }
                    aria-label={
                      bottomComposerMode === 'followup' ? '发送追问' : '开始新核验'
                    }
                    className="relative overflow-hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0B1210] text-[#F6F5F0] hover:bg-[#101C18] disabled:opacity-45 transition-[background-color,transform] duration-150 enabled:active:scale-[0.94]"
                  >
                    {(
                      bottomComposerMode === 'followup' ? chatStreaming : isAnalyzing
                    ) ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowUp className="h-4 w-4 text-[#FBBF24]" strokeWidth={2.2} />
                    )}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
                    />
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 抽屉与弹窗 */}
      <AuthModal />
      <FamilyDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />

      {cameraOpen && (
        <CameraScannerModal
          mode={activeMode}
          onClose={() => setCameraOpen(false)}
          onCapture={(dataUrl) => void handleCameraCapture(dataUrl)}
        />
      )}

      {redactionOpen && pendingUpload && (
        <PrivacyRedactionModal
          imageUrl={pendingUpload.dataUrl}
          onAbort={() => {
            setRedactionOpen(false);
            setPendingUpload(null);
          }}
          onSkipRedaction={() => finalizeUploadedImage(pendingUpload.dataUrl, false)}
          onConfirm={(redactedUrl, wasRedacted) =>
            finalizeUploadedImage(redactedUrl, wasRedacted)
          }
        />
      )}

      {posterOpen && (
        <SharePosterModal
          result={displayResult}
          portionMultiplier={portionMultiplier}
          onClose={() => setPosterOpen(false)}
        />
      )}
    </div>
  );
}
