'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  CalendarPlus,
  Camera,
  Loader2,
  PanelLeftOpen,
  Pill,
  Plus,
  SlidersHorizontal,
  SquarePen,
  X,
} from 'lucide-react';
import { AuthModal } from '@/components/auth/AuthModal';
import { RichText } from '@/components/ui/RichText';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';
import {
  analyzeCustomTextInput,
  runDeterministicAnalysis,
} from '@/lib/deterministic-engine';
import { GUEST_OWNER_ID } from '@/lib/db';
import { compressDataUrl, compressImageFile } from '@/lib/image-utils';
import {
  getLocalDateKey,
  mealAnalysisToNutritionFacts,
  round1,
  scaleMealAnalysis,
} from '@/lib/meal-engine';
import {
  scoreQueryWithBrowserVector,
  triggerBrowserVectorWarmup,
} from '@/lib/browser/local-vector-rag';
import { consumeSseResponse } from '@/lib/sse-client';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus';
import {
  buildMedicationIcs,
  cn,
  formatBytes,
  triggerFileDownload,
} from '@/lib/utils';
import {
  buildSanitizedChatRequestPayload,
  buildStableUploadRecordId,
  estimateDataUrlBytes,
  MAX_CHAT_QUESTION_LENGTH,
} from '@/lib/workbench-helpers';
import {
  subscribeAuthBoundaryChange,
  useMediLensStore,
  type CachedChatMessage,
  type OwnerWriteGuard,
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
import { CitationEvidenceModal } from './CitationEvidenceModal';
import { ConflictGraph } from './ConflictGraph';
import { DailyCalorieTrackerCard } from './DailyCalorieTrackerCard';
import { FamilyDrawer } from './FamilyDrawer';
import { MobileGeminiModeSwitcher } from './HorizontalModeSlider';
import { IngredientWall } from './IngredientWall';
import { LocalVectorPrompt } from './LocalVectorPrompt';
import { MealBreakdownCard } from './MealBreakdownCard';
import { NutritionGaugeChart } from './NutritionGaugeChart';
import { PrivacyRedactionModal } from './PrivacyRedactionModal';
import { SharePosterModal } from './SharePosterModal';
import { SamplePackagingVisual } from './SpecimenGallery';
import { VerdictHeroCard } from './VerdictHeroCard';
import {
  WorkbenchSidebar,
  type SidebarRecordCategory,
} from './WorkbenchSidebar';
import {
  WorkbenchWelcome,
  getModeInputPlaceholder,
} from './WorkbenchWelcome';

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
    syncNotice,
    clearSyncNotice,
    setCachedReport,
    deleteCachedReport,
    setCachedChat,
  } = useMediLensStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const reportScrollRef = useRef<HTMLDivElement | null>(null);
  const prevUserIdRef = useRef<string | null>(null);
  const desktopAsideRef = useRef<HTMLElement | null>(null);
  const mobileSidebarRef = useRef<HTMLElement | null>(null);
  const profileTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingUrlProfileRef = useRef<string | null>(null);
  const urlHydratedRef = useRef(false);
  const reportComposerInputRef = useRef<HTMLInputElement | null>(null);

  // 工作台壳层交互状态
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [pendingUrlProfileId, setPendingUrlProfileId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false); // 默认折叠起来的记录区（含上传记录与内置示例两个分类）
  const [recordCategory, setRecordCategory] =
    useState<SidebarRecordCategory>('uploads');
  const [viewStage, setViewStage] = useState<'welcome' | 'report'>('welcome');
  const [bottomComposerMode, setBottomComposerMode] = useState<'followup' | 'analyze'>(
    'followup'
  );

  // 弹窗与抽屉状态
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [selectedCitation, setSelectedCitation] = useState<RagReference | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [confirmClearChat, setConfirmClearChat] = useState(false);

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
  const [imageAnalysisError, setImageAnalysisError] = useState<string | null>(null);
  const [liveSteps, setLiveSteps] = useState<McpTraceStep[]>([]);
  const [serverResult, setServerResult] = useState<AnalysisResult | null>(null);
  const [streamedInsight, setStreamedInsight] = useState('');
  const [qualityRejection, setQualityRejection] = useState<QualityRejection | null>(
    null
  );

  // 多轮流式追问状态（按 chatScopeKey 局部隔离，切换报告/人群绝不误锁其他会话）
  const [followUpInput, setFollowUpInput] = useState('');
  const [chatStreamingScopeKey, setChatStreamingScopeKey] = useState<string | null>(
    null
  );
  const chatStreamingScopeRef = useRef<string | null>(null);
  chatStreamingScopeRef.current = chatStreamingScopeKey;

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // 订阅认证边界同步信号：退出登录或切号瞬间在 React 渲染前立即中止在途分析/追问流
  useEffect(() => {
    return subscribeAuthBoundaryChange(() => {
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
        analyzeAbortRef.current = null;
      }
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
      }
      setIsAnalyzing(false);
      setIsStreamingAi(false);
      setChatStreamingScopeKey(null);
      setImageAnalysisError(null);
    });
  }, []);

  // 组件卸载时中止全部在途流
  useEffect(() => {
    return () => {
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
        analyzeAbortRef.current = null;
      }
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
      }
    };
  }, []);

  // 退出登录或切换账号时清空上一用户的实拍图、输入框、弹窗与报告内存态，杜绝跨账号隐私残留
  useEffect(() => {
    const prevId = prevUserIdRef.current;
    const nextId = user?.id ?? null;
    prevUserIdRef.current = nextId;
    if (prevId && prevId !== nextId) {
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
        analyzeAbortRef.current = null;
      }
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
      }
      setStreamCacheKey('');
      setIsAnalyzing(false);
      setIsStreamingAi(false);
      setChatStreamingScopeKey(null);
      setServerResult(null);
      setStreamedInsight('');
      setLiveSteps([]);
      setStreamBanner(null);
      setImageAnalysisError(null);
      setQualityRejection(null);
      setPendingUpload(null);
      setRedactionOpen(false);
      setCustomInput('');
      setFollowUpInput('');
      setCameraOpen(false);
      setPosterOpen(false);
      setSelectedCitation(null);
      setMobileSidebarOpen(false);
      setDrawerOpen(false);
      setUploadError(null);
      setComposerError(null);
      setConfirmClearChat(false);
      setPortionMultiplier(1);
      setCurrentOrigin((prev) =>
        prev.type === 'sample'
          ? prev
          : { type: 'sample', sample: PRESET_SAMPLES[0] }
      );
      setViewStage('welcome');
    }
  }, [user?.id]);

  // 屏幕宽度跨越桌面断点 (≥1024px) 时自动收起移动端抽屉，避免平板旋屏后焦点陷阱卡死键盘 Tab
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(min-width: 1024px)');
    const handleViewportChange = (e: MediaQueryListEvent | MediaQueryList) => {
      if (e.matches) {
        setMobileSidebarOpen(false);
      }
    };
    handleViewportChange(mql);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleViewportChange);
      return () => mql.removeEventListener('change', handleViewportChange);
    }
    mql.addListener(handleViewportChange);
    return () => mql.removeListener(handleViewportChange);
  }, []);

  const handleCloseMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
  }, []);

  useDialogFocusTrap({
    open: mobileSidebarOpen,
    containerRef: mobileSidebarRef,
    onClose: handleCloseMobileSidebar,
  });

  // 桌面侧边栏折叠时同步 DOM inert 属性，避免键盘 Tab 落入视觉隐藏区域
  useEffect(() => {
    if (desktopAsideRef.current) {
      desktopAsideRef.current.inert = !sidebarOpen;
    }
  }, [sidebarOpen]);

  // 支持从首页带参跳转指定示例、模式或适用人群（例如 /workbench?sample=sample-cold-meds&profile=profile-self 或 /workbench?mode=meal）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const profileParam = params.get('profile')?.trim() || null;

      let appliedExplicitProfile = false;
      if (profileParam) {
        const knownProfiles = [
          ...useMediLensStore.getState().profiles,
          ...DEFAULT_FAMILY_PROFILES,
        ];
        if (knownProfiles.some((p) => p.id === profileParam)) {
          setActiveProfileId(profileParam);
          appliedExplicitProfile = true;
        } else {
          pendingUrlProfileRef.current = profileParam;
          setPendingUrlProfileId(profileParam);
        }
      }

      const sampleId = params.get('sample');
      if (sampleId) {
        const matched = PRESET_SAMPLES.find((s) => s.id === sampleId);
        if (matched) {
          setActiveMode(matched.mode);
          setCurrentOrigin({ type: 'sample', sample: matched });
          if (!appliedExplicitProfile && matched.defaultFocusProfileId) {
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
    } finally {
      urlHydratedRef.current = true;
      setUrlHydrated(true);
    }
  }, [setActiveMode, setActiveProfileId]);

  // 将工作台当前状态（示例/模式 + 适用人群）实时同步到 URL 查询参数，支持刷新复现与分享直达；
  // 若 URL 携带待水合的自定义 ?profile=，等待档案与鉴权水合完成前暂不覆盖 URL，防止冷启动退回默认人群
  useEffect(() => {
    if (typeof window === 'undefined' || !urlHydratedRef.current || !urlHydrated) {
      return;
    }
    if (pendingUrlProfileId && (!initialized || !authChecked)) {
      return;
    }
    const nextParams = new URLSearchParams();
    if (viewStage === 'report' && currentOrigin.type === 'sample') {
      nextParams.set('sample', currentOrigin.sample.id);
      nextParams.set('profile', activeProfileId);
    } else {
      nextParams.set('mode', activeMode);
      nextParams.set('profile', activeProfileId);
    }
    const nextSearch = `?${nextParams.toString()}`;
    if (window.location.search !== nextSearch) {
      window.history.replaceState(null, '', `${window.location.pathname}${nextSearch}`);
    }
  }, [
    urlHydrated,
    pendingUrlProfileId,
    initialized,
    authChecked,
    viewStage,
    currentOrigin,
    activeMode,
    activeProfileId,
  ]);

  // 输入内容、模式或视图切换时自动清除空提交校验提示
  useEffect(() => {
    setComposerError(null);
  }, [customInput, followUpInput, activeMode, bottomComposerMode, viewStage]);

  // 若 URL 指定了自定义档案 ID，在本地/云端档案水合后自动应用；若全部水合完毕仍不存在则释放等待态
  useEffect(() => {
    const pendingId = pendingUrlProfileRef.current;
    if (!pendingId) return;
    if (profiles.some((p) => p.id === pendingId)) {
      setActiveProfileId(pendingId);
      pendingUrlProfileRef.current = null;
      setPendingUrlProfileId(null);
    } else if (initialized && authChecked) {
      pendingUrlProfileRef.current = null;
      setPendingUrlProfileId(null);
    }
  }, [profiles, initialized, authChecked, setActiveProfileId]);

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

  useEffect(() => {
    setConfirmClearChat(false);
  }, [chatScopeKey, followUpMessages.length]);

  const updateFollowUpMessages = useCallback(
    (
      scopeKey: string,
      updater: (prev: CachedChatMessage[]) => CachedChatMessage[],
      guard?: OwnerWriteGuard
    ) => {
      const store = useMediLensStore.getState();
      if (
        guard?.expectedAuthEpoch !== undefined &&
        store.authEpoch !== guard.expectedAuthEpoch
      ) {
        return;
      }
      if (
        guard?.expectedOwnerId !== undefined &&
        (store.user?.id || GUEST_OWNER_ID) !== guard.expectedOwnerId
      ) {
        return;
      }
      const current = store.chatCache[scopeKey] ?? [];
      setCachedChat(scopeKey, updater(current), guard);
    },
    [setCachedChat]
  );

  // 切换报告或人群会话时，若旧会话仍在流式追问则立即中止并收口 streaming 标志，避免后台孤流或永久禁用持久化
  useEffect(() => {
    const prevScope = chatScopeKey;
    const prevEpoch = useMediLensStore.getState().authEpoch;
    const prevOwnerId = useMediLensStore.getState().user?.id || GUEST_OWNER_ID;
    return () => {
      if (chatStreamingScopeRef.current === prevScope && chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
        setChatStreamingScopeKey(null);
        updateFollowUpMessages(
          prevScope,
          (prev) =>
            prev.some((m) => m.streaming)
              ? prev.map((m) =>
                  m.streaming
                    ? {
                        ...m,
                        text:
                          m.text ||
                          '已切换检测视图，本次追问回复已停止。',
                        streaming: false,
                      }
                    : m
                )
              : prev,
          { expectedOwnerId: prevOwnerId, expectedAuthEpoch: prevEpoch }
        );
      }
    };
  }, [chatScopeKey, updateFollowUpMessages]);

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
        analyzeAbortRef.current = null;
      }

      const startStore = useMediLensStore.getState();
      const expectedOwnerId = startStore.user?.id || GUEST_OWNER_ID;
      const expectedAuthEpoch = startStore.authEpoch;
      const writeGuard: OwnerWriteGuard = {
        expectedOwnerId,
        expectedAuthEpoch,
      };
      const isAuthChanged = () => {
        const cur = useMediLensStore.getState();
        return (
          cur.authEpoch !== expectedAuthEpoch ||
          (cur.user?.id || GUEST_OWNER_ID) !== expectedOwnerId
        );
      };

      const requestOriginKey = buildOriginKey(origin);
      setStreamCacheKey(cacheKey);
      setImageAnalysisError(null);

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
      const isRequestStale = () =>
        controller.signal.aborted ||
        analyzeAbortRef.current !== controller ||
        isAuthChanged();
      const isInitialImageUpload = origin.type === 'image' && !origin.extracted;

      setIsAnalyzing(true);
      setIsStreamingAi(false);
      setIsFromCache(false);
      setStreamBanner(null);
      setImageAnalysisError(null);
      setLiveSteps([]);
      setServerResult(null);
      setStreamedInsight('');
      setQualityRejection(null);

      try {
        // 端侧 WASM 向量检索（已就绪时本地编码 query 并匹配离线预生成向量，未就绪则 0ms 跳过不阻塞）
        const vectorQueryText =
          origin.type === 'sample'
            ? `${origin.sample.title} ${origin.sample.extractedItems.slice(0, 6).join(' ')}`
            : origin.type === 'custom'
            ? origin.rawText
            : origin.type === 'history'
            ? `${origin.snapshot.itemTitle} ${origin.snapshot.ingredients.slice(0, 6).map((i) => i.name).join(' ')}`
            : origin.extracted
            ? `${origin.extracted.itemTitle} ${origin.extracted.extractedItems.slice(0, 6).join(' ')}`
            : '';
        const autoTriggerLoad: 'download' | 'if-cached' =
          origin.type === 'custom' || origin.type === 'image'
            ? 'download'
            : 'if-cached';
        const clientVecRes = vectorQueryText.trim()
          ? await scoreQueryWithBrowserVector(vectorQueryText, {
              timeoutMs: 700,
              onlyIfReady: true,
              autoTriggerLoad,
            })
          : null;
        // 首次拍图上传尚未提取配料文本时，主动按需触发后台模型预热
        if (!vectorQueryText.trim() && autoTriggerLoad === 'download') {
          triggerBrowserVectorWarmup('download');
        }
        if (isRequestStale()) return;

        const clientVectorHints =
          clientVecRes && clientVecRes.hints.length > 0
            ? clientVecRes.hints
            : undefined;

        const stableRecordId =
          origin.type === 'custom'
            ? buildStableUploadRecordId({
                kind: 'custom',
                mode: origin.mode,
                rawText: origin.rawText,
              })
            : origin.type === 'image'
            ? buildStableUploadRecordId({
                kind: 'image',
                mode: origin.mode,
                imageDataUrl: origin.imagePreviewDataUrl,
              })
            : origin.type === 'history'
            ? origin.recordId
            : undefined;

        let requestBody: Record<string, unknown>;
        if (origin.type === 'sample') {
          requestBody = {
            inputType: 'sample',
            mode: origin.sample.mode,
            sampleId: origin.sample.id,
            profile: profileSnapshot,
            ...(clientVectorHints ? { clientVectorHints } : {}),
          };
        } else if (origin.type === 'custom') {
          requestBody = {
            inputType: 'text',
            mode: origin.mode,
            recordId: stableRecordId,
            rawText: origin.rawText,
            profile: profileSnapshot,
            ...(clientVectorHints ? { clientVectorHints } : {}),
          };
        } else if (origin.type === 'history') {
          const extractedData = buildExtractedPayloadFromResult(origin.snapshot);
          if (extractedData) {
            requestBody = {
              inputType: 'extracted',
              mode: origin.snapshot.mode,
              recordId: stableRecordId,
              profile: profileSnapshot,
              extractedData,
              ...(clientVectorHints ? { clientVectorHints } : {}),
            };
          } else {
            requestBody = {
              inputType: 'text',
              mode: origin.snapshot.mode,
              recordId: stableRecordId,
              rawText:
                origin.snapshot.ingredients.map((i) => i.name).join('、') ||
                origin.snapshot.itemTitle,
              profile: profileSnapshot,
              ...(clientVectorHints ? { clientVectorHints } : {}),
            };
          }
        } else if (origin.extracted) {
          requestBody = {
            inputType: 'extracted',
            mode: origin.extractedMode ?? origin.mode,
            recordId: stableRecordId,
            profile: profileSnapshot,
            extractedData: origin.extracted,
            ...(clientVectorHints ? { clientVectorHints } : {}),
          };
        } else {
          requestBody = {
            inputType: 'image',
            mode: origin.mode,
            recordId: stableRecordId,
            rawText: origin.userHint || undefined,
            imageDataUrl: origin.imagePreviewDataUrl,
            profile: profileSnapshot,
            ...(clientVectorHints ? { clientVectorHints } : {}),
          };
        }

        const res = await fetch('/api/analyze', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });

        if (isRequestStale()) return;

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          if (isRequestStale()) return;
          if (res.status === 401 || errJson.code === 'AUTH_REQUIRED') {
            if (isInitialImageUpload) {
              setImageAnalysisError(
                '当前登录会话已失效，请完成登录后点击“重新识别此图”继续解析。'
              );
            }
            openAuthModal(
              errJson.error ||
                '登录后即可解锁真实拍照识图与自定义 AI 深度检测（支持评委演示号一键体验）。'
            );
            return;
          }
          const errMsg =
            errJson.error ||
            (isInitialImageUpload
              ? '图片视觉识别服务暂时繁忙，请稍候点击“重新识别此图”重试。'
              : '服务端暂时繁忙，已使用本地确定性规则兜底展示');
          if (isInitialImageUpload) {
            setImageAnalysisError(errMsg);
          } else {
            setStreamBanner(errMsg);
          }
          return;
        }

        let accumulatedInsight = '';
        let receivedStructuredResult = false;
        let receivedErrorEvent = false;

        await consumeSseResponse(res, ({ event, data }) => {
          if (isRequestStale()) return;

          if (event === 'step') {
            const payload = data as { step?: McpTraceStep };
            if (payload.step) {
              setLiveSteps((prev) => [...prev, payload.step!]);
            }
          } else if (event === 'quality_reject') {
            receivedStructuredResult = true;
            const payload = data as {
              rejection: QualityRejection;
              trace?: McpTraceStep[];
            };
            setQualityRejection(payload.rejection);
            if (payload.trace) setLiveSteps(payload.trace);
            setIsStreamingAi(false);
          } else if (event === 'deterministic') {
            receivedStructuredResult = true;
            const payload = data as { result?: AnalysisResult };
            if (payload.result) {
              const enriched = enrichServerResultWithOrigin(payload.result, origin);
              setServerResult(enriched);
              setImageAnalysisError(null);
              if (origin.type === 'image' && !origin.extracted) {
                attachExtractedToImageOrigin(requestOriginKey, enriched);
              }
              if (expectedOwnerId !== GUEST_OWNER_ID) {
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
            receivedStructuredResult = true;
            const payload = data as {
              result?: AnalysisResult;
              recordId?: string;
              runtimeMode?: AiRuntimeMode;
              runtimeNotice?: string;
              quota?: UserQuotaInfo | null;
            };
            setIsStreamingAi(false);
            if (payload.quota) {
              setQuota(payload.quota, writeGuard);
            }
            if (payload.result) {
              const merged = enrichServerResultWithOrigin(payload.result, origin);
              setServerResult(merged);
              setImageAnalysisError(null);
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
                setCachedReport(
                  cacheKey,
                  {
                    result: merged,
                    steps: merged.mcpTrace || [],
                    cachedAt: Date.now(),
                  },
                  writeGuard
                );

                if (origin.type === 'image' || origin.type === 'custom') {
                  const resolvedRecordId =
                    payload.recordId || stableRecordId || merged.id;
                  const isPhotoOrigin = origin.type === 'image';
                  void recordHistory(
                    {
                      id: resolvedRecordId,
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
                      rawText: origin.type === 'custom' ? origin.rawText : undefined,
                      cacheKey,
                      reportSnapshot: merged,
                      summary: merged.verdictTitle,
                    },
                    {
                      skipCloudSync: expectedOwnerId !== GUEST_OWNER_ID,
                      expectedOwnerId,
                      expectedAuthEpoch,
                    }
                  );
                }
              }
            }
          } else if (event === 'error') {
            receivedErrorEvent = true;
            const payload = data as { error?: string };
            const errMsg =
              payload.error ||
              (isInitialImageUpload && !receivedStructuredResult
                ? '图片识别流意外中断，请点击“重新识别此图”重试。'
                : '分析流中断，已自动保留确定性核验结果');
            if (isInitialImageUpload && !receivedStructuredResult) {
              setImageAnalysisError(errMsg);
            } else {
              setStreamBanner(errMsg);
            }
            setIsStreamingAi(false);
          }
        });

        if (
          !isRequestStale() &&
          isInitialImageUpload &&
          !receivedStructuredResult &&
          !receivedErrorEvent
        ) {
          setImageAnalysisError(
            '图片识别连接提前中断，尚未获取到成分结果，请点击“重新识别此图”重试。'
          );
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || isRequestStale()) return;
        if (isInitialImageUpload) {
          setImageAnalysisError(
            '网络连接中断，未能完成图片视觉识别，请检查网络后点击“重新识别此图”。'
          );
        } else {
          setStreamBanner('网络波动，已无缝回退为本地国标与药典确定性核验');
        }
      } finally {
        if (analyzeAbortRef.current === controller) {
          analyzeAbortRef.current = null;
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
    ]
  );

  // 通过独立 ref 同步最新 origin/profile，使图像提取完成后回填 extracted 不会触发下方分析 effect 重复请求或中断流式输出
  const currentOriginRef = useRef<InputOrigin>(currentOrigin);
  const activeProfileRef = useRef<FamilyProfile>(activeProfile);

  useEffect(() => {
    currentOriginRef.current = currentOrigin;
    activeProfileRef.current = activeProfile;
  }, [currentOrigin, activeProfile]);

  // 仅在报告视图激活时执行后端流式分析，欢迎首页零多余请求；
  // 若 URL 携带的自定义 ?profile= 仍在等待目标档案生效，则暂缓发请求，避免并发发出一次废弃的默认人群 /api/analyze
  useEffect(() => {
    if (viewStage !== 'report') return;
    if (!initialized || !authChecked) return;
    if (pendingUrlProfileId) return;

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
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
        analyzeAbortRef.current = null;
      }
      setStreamCacheKey(analysisCacheKey);
      setIsAnalyzing(false);
      setIsStreamingAi(false);
      setImageAnalysisError(null);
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
        analyzeAbortRef.current = null;
      }
    };
  }, [
    viewStage,
    initialized,
    authChecked,
    pendingUrlProfileId,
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

  const handleRetryImageAnalysis = useCallback(() => {
    if (!user) {
      openAuthModal('请先登录后重新识别当前图片。');
      return;
    }
    setImageAnalysisError(null);
    void runServerAnalysis(currentOrigin, activeProfile, analysisCacheKey, true);
  }, [activeProfile, analysisCacheKey, currentOrigin, openAuthModal, runServerAnalysis, user]);

  const streamMatchesCurrent = streamCacheKey === analysisCacheKey;
  const activeQualityRejection = streamMatchesCurrent ? qualityRejection : null;
  const activeImageAnalysisError = streamMatchesCurrent ? imageAnalysisError : null;
  const activeLiveSteps = useMemo(
    () => (streamMatchesCurrent ? liveSteps : []),
    [streamMatchesCurrent, liveSteps]
  );
  const activeStreamedInsight = streamMatchesCurrent ? streamedInsight : '';
  const activeIsStreamingAi = streamMatchesCurrent ? isStreamingAi : false;
  const activeIsFromCache = streamMatchesCurrent ? isFromCache : false;
  const activeIsAnalyzing = streamMatchesCurrent ? isAnalyzing : false;
  const activeStreamBanner = streamMatchesCurrent ? streamBanner : null;
  const activeChatStreaming = chatStreamingScopeKey === chatScopeKey;
  const isPendingImageUpload =
    currentOrigin.type === 'image' &&
    !currentOrigin.extracted &&
    activeIsAnalyzing &&
    !activeQualityRejection &&
    !activeImageAnalysisError;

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

    const sortedNrv = (recalculated.nrvMetrics ?? [])
      .slice()
      .sort((a, b) => b.percent - a.percent);
    const topMetric = sortedNrv[0];
    const hasHighNrv = sortedNrv.some(
      (m) => m.status === 'HIGH' || m.status === 'FATAL'
    );
    const syncedMcpTrace = unscaledDisplayResult.mcpTrace.map((step) => {
      if (
        step.toolName === 'calc_nutrition_nrv' ||
        step.id === 'step-mcp-nrv' ||
        step.id === 'trace-nrv'
      ) {
        return {
          ...step,
          status: (hasHighNrv ? 'flagged' : 'done') as McpTraceStep['status'],
          summary: topMetric
            ? `按「${activeProfile.name}」${portionMultiplier}× 校准份量重算完成，最高占比项：${topMetric.label} ${topMetric.percent}%`
            : `按「${activeProfile.name}」${portionMultiplier}× 校准份量完成个性化 NRV% 重算`,
          payloadPreview: {
            jsonrpc: '2.0',
            method: 'tools/call',
            tool: 'calc_nutrition_nrv',
            isError: false,
            portionMultiplier,
            profile: activeProfile.name,
            highestRisk: hasHighNrv
              ? 'HIGH'
              : sortedNrv.some((m) => m.status === 'CAUTION')
              ? 'CAUTION'
              : 'SAFE',
            metricsCount: sortedNrv.length,
            metrics: Object.fromEntries(
              sortedNrv.map((m) => [
                m.label,
                `${m.value}${m.unit} / ${m.limit}${m.unit} (${m.percent}%)`,
              ])
            ),
          },
        };
      }
      if (
        scaledMeal &&
        (step.id === 'step-vision-ok' || step.id === 'step-vision-reused')
      ) {
        return {
          ...step,
          summary: `拆解 ${scaledMeal.items.length} 项食物，按 ${portionMultiplier}× 份量校准后估算总热量约 ${scaledMeal.totalCaloriesKcal} kcal`,
          payloadPreview: {
            ...(step.payloadPreview ?? {}),
            portionMultiplier,
            estimatedKcal: scaledMeal.totalCaloriesKcal,
          },
        };
      }
      if (step.stage === 'verdict') {
        const isElevated =
          recalculated.overallRisk === 'HIGH' ||
          recalculated.overallRisk === 'FATAL';
        return {
          ...step,
          status: (isElevated ? 'flagged' : 'done') as McpTraceStep['status'],
          payloadPreview: step.payloadPreview
            ? {
                ...step.payloadPreview,
                overallRisk: recalculated.overallRisk,
                portionMultiplier,
              }
            : step.payloadPreview,
        };
      }
      return step;
    });

    return {
      ...unscaledDisplayResult,
      aiInsight: undefined,
      overallRisk: recalculated.overallRisk,
      riskScore: recalculated.riskScore,
      verdictTitle: recalculated.verdictTitle,
      verdictSummary: recalculated.verdictSummary,
      deterministicOverrideApplied:
        recalculated.deterministicOverrideApplied ||
        recalculated.overallRisk === 'HIGH' ||
        recalculated.overallRisk === 'FATAL',
      ingredients: recalculated.ingredients,
      conflicts: recalculated.conflicts,
      mcpTrace: syncedMcpTrace,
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
      analyzeAbortRef.current = null;
    }
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    setIsAnalyzing(false);
    setIsStreamingAi(false);
    setChatStreamingScopeKey(null);
    setImageAnalysisError(null);
    setUploadError(null);
    setViewStage('welcome');
    setCustomInput('');
    setMobileSidebarOpen(false);
  };

  const handleLogMealCheckIn = async (payload: {
    mealSlot: MealSlot;
    scaledMeal: MealAnalysis;
    portionMultiplier: number;
  }): Promise<string> => {
    const { mealSlot, scaledMeal, portionMultiplier: mult } = payload;
    const logId = `meal-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    await addMealLog({
      id: logId,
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
    return logId;
  };

  const requireLoginForFeature = useCallback(
    (reason: string): boolean => {
      if (user) return true;
      openAuthModal(reason);
      return false;
    },
    [openAuthModal, user]
  );

  const handleSelectSample = useCallback(
    (sample: PresetSample) => {
      setUploadError(null);
      setActiveMode(sample.mode);
      setCurrentOrigin({ type: 'sample', sample });
      setViewStage('report');
      setBottomComposerMode('followup');
      setMobileSidebarOpen(false);
      reportScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [setActiveMode]
  );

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

  const handleCustomSubmit = useCallback(
    (e?: React.FormEvent, presetText?: string, forceMode?: ScanMode) => {
      if (e) e.preventDefault();
      const text = (presetText ?? customInput).trim();
      const modeToUse = forceMode ?? activeMode;
      if (!text) {
        setComposerError(
          modeToUse === 'meal'
            ? '请先输入餐食菜品名称，或点击上方上传餐盘照片'
            : modeToUse === 'drug'
            ? '请先输入药品名称或活性成分，或点击上方上传药盒照片'
            : '请先输入配料表或添加剂名称，或点击上方上传包装照片'
        );
        if (viewStage === 'report') {
          reportComposerInputRef.current?.focus();
        }
        return;
      }

      setComposerError(null);

      if (
        !requireLoginForFeature(
          '登录后即可解锁自定义配料/药品的完整 AI + MCP 深度检测与云端记录同步（支持评委演示号一键登录）。'
        )
      ) {
        return;
      }

      setUploadError(null);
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
    },
    [activeMode, customInput, requireLoginForFeature, setActiveMode, viewStage]
  );

  const handleTriggerUpload = () => {
    setMobileSidebarOpen(false);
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
    setMobileSidebarOpen(false);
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
    setUploadError(null);
    try {
      const compressed = await compressImageFile(file);
      setPendingUpload({
        dataUrl: compressed.dataUrl,
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
      });
      setRedactionOpen(true);
    } catch {
      setUploadError(
        '图片读取或解码失败，请确认图片格式（JPG/PNG/WebP）完好后重试。'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleCameraCapture = async (rawDataUrl: string) => {
    setCameraOpen(false);
    setUploadError(null);
    try {
      const compressed = await compressDataUrl(rawDataUrl);
      setPendingUpload({
        dataUrl: compressed.dataUrl,
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
      });
      setRedactionOpen(true);
    } catch {
      setUploadError(
        '图片读取或解码失败，请确认图片格式（JPG/PNG/WebP）完好后重试。'
      );
    }
  };

  const finalizeUploadedImage = (
    finalDataUrl: string,
    wasRedacted: boolean,
    compressedBytesOverride?: number
  ) => {
    setRedactionOpen(false);
    const resolvedCompressedBytes =
      compressedBytesOverride ??
      (wasRedacted
        ? estimateDataUrlBytes(finalDataUrl)
        : pendingUpload?.compressedBytes ?? estimateDataUrlBytes(finalDataUrl));
    const stats = pendingUpload
      ? {
          originalBytes: pendingUpload.originalBytes,
          compressedBytes: resolvedCompressedBytes,
          redacted: wasRedacted,
        }
      : undefined;

    const hintSnapshot = customInput.trim();
    setCustomInput('');
    setImageAnalysisError(null);
    setCurrentOrigin({
      type: 'image',
      mode: activeMode,
      imagePreviewDataUrl: finalDataUrl,
      userHint: hintSnapshot,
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
    const targetScopeKey = chatScopeKey;
    if (chatStreamingScopeKey === targetScopeKey) return;
    const q = followUpInput.trim().slice(0, MAX_CHAT_QUESTION_LENGTH);
    if (!q) {
      setComposerError('请先输入想追问的问题，例如“隔两小时能吃吗”');
      reportComposerInputRef.current?.focus();
      return;
    }

    setComposerError(null);

    if (
      !requireLoginForFeature(
        '登录后即可针对当前检测报告发起多轮 AI 深度追问，并自动调用 MCP 生成手机服药提醒日历。'
      )
    ) {
      return;
    }

    const startStore = useMediLensStore.getState();
    const expectedOwnerId = startStore.user?.id || GUEST_OWNER_ID;
    const expectedAuthEpoch = startStore.authEpoch;
    const writeGuard: OwnerWriteGuard = {
      expectedOwnerId,
      expectedAuthEpoch,
    };
    const isAuthStale = () => {
      const cur = useMediLensStore.getState();
      return (
        cur.authEpoch !== expectedAuthEpoch ||
        (cur.user?.id || GUEST_OWNER_ID) !== expectedOwnerId
      );
    };

    setFollowUpInput('');
    const userMsgId = `msg-u-${Date.now()}`;
    const assistantMsgId = `msg-a-${Date.now() + 1}`;
    const prevMessagesSnapshot = [...followUpMessages];

    updateFollowUpMessages(
      targetScopeKey,
      (prev) => [
        ...prev,
        { id: userMsgId, role: 'user', text: q },
        { id: assistantMsgId, role: 'assistant', text: '', streaming: true },
      ],
      writeGuard
    );

    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    const controller = new AbortController();
    chatAbortRef.current = controller;
    setChatStreamingScopeKey(targetScopeKey);

    try {
      const chatVecRes = await scoreQueryWithBrowserVector(
        `${displayResult.itemTitle} ${q}`,
        { timeoutMs: 700, onlyIfReady: true, autoTriggerLoad: 'download' }
      );
      if (controller.signal.aborted || isAuthStale()) return;

      const clientVectorHints =
        chatVecRes && chatVecRes.hints.length > 0 ? chatVecRes.hints : undefined;

      const requestPayload = {
        ...buildSanitizedChatRequestPayload({
          question: q,
          history: prevMessagesSnapshot,
          displayResult,
          activeProfile,
        }),
        ...(clientVectorHints ? { clientVectorHints } : {}),
      };

      const res = await fetch('/api/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(requestPayload),
      });

      if (controller.signal.aborted || isAuthStale()) return;

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        if (controller.signal.aborted || isAuthStale()) return;
        updateFollowUpMessages(
          targetScopeKey,
          (prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    text: errJson.error || '追问请求未能完成，请稍后重试',
                    streaming: false,
                  }
                : m
            ),
          writeGuard
        );
        if (res.status === 401) {
          openAuthModal(errJson.error);
        }
        return;
      }

      let accText = '';
      let toolIcs: { filename: string; icsContent: string } | null = null;
      let receivedTerminalEvent = false;

      await consumeSseResponse(res, ({ event, data }) => {
        if (controller.signal.aborted || isAuthStale()) return;

        if (event === 'emergency') {
          receivedTerminalEvent = true;
          const payload = data as { headline?: string; text?: string };
          updateFollowUpMessages(
            targetScopeKey,
            (prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: `${payload.headline || '请立即拨打 120'}\n${payload.text || ''}`,
                      emergency: true,
                      streaming: false,
                    }
                  : m
              ),
            writeGuard
          );
        } else if (event === 'tool') {
          const payload = data as {
            ics?: { filename: string; icsContent: string };
          };
          if (payload.ics) {
            toolIcs = payload.ics;
            updateFollowUpMessages(
              targetScopeKey,
              (prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, ics: toolIcs } : m
                ),
              writeGuard
            );
          }
        } else if (event === 'delta') {
          const payload = data as { delta?: string };
          if (payload.delta) {
            accText += payload.delta;
            updateFollowUpMessages(
              targetScopeKey,
              (prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, text: accText } : m
                ),
              writeGuard
            );
          }
        } else if (event === 'final') {
          receivedTerminalEvent = true;
          const payload = data as {
            text?: string;
            citations?: Array<{ code: string; title: string }>;
            ics?: { filename: string; icsContent: string } | null;
            quota?: UserQuotaInfo | null;
          };
          if (payload.quota) setQuota(payload.quota, writeGuard);
          updateFollowUpMessages(
            targetScopeKey,
            (prev) =>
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
              ),
            writeGuard
          );
        } else if (event === 'error') {
          receivedTerminalEvent = true;
          const payload = data as { error?: string };
          updateFollowUpMessages(
            targetScopeKey,
            (prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: payload.error || '回答生成失败，请重试',
                      streaming: false,
                    }
                  : m
              ),
            writeGuard
          );
        }
      });

      // SSE 提前 EOF 未收到终结事件时强制落盘收口，杜绝 streaming: true 阻塞后续所有 IndexedDB 持久化
      if (!receivedTerminalEvent && !controller.signal.aborted && !isAuthStale()) {
        updateFollowUpMessages(
          targetScopeKey,
          (prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    text: accText
                      ? `${accText}\n（连接提前中断，以上为已接收内容）`
                      : '回答连接提前中断，请重新发送问题。',
                    ics: toolIcs,
                    streaming: false,
                  }
                : m
            ),
          writeGuard
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || isAuthStale()) return;
      updateFollowUpMessages(
        targetScopeKey,
        (prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, text: '网络连接中断，请稍后重试', streaming: false }
              : m
          ),
        writeGuard
      );
    } finally {
      if (chatAbortRef.current === controller) {
        chatAbortRef.current = null;
        setChatStreamingScopeKey(null);
      }
    }
  };

  const handleProfileTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (profiles.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % profiles.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + profiles.length) % profiles.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = profiles.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      setActiveProfileId(profiles[nextIdx].id);
      profileTabRefs.current[nextIdx]?.focus();
    }
  };

  const handleOpenMealTracker = useCallback(() => {
    const mealSample = PRESET_SAMPLES.find((s) => s.mode === 'meal');
    if (mealSample) {
      handleSelectSample(mealSample);
    } else {
      setViewStage('report');
    }
  }, [handleSelectSample]);

  const currentSample =
    currentOrigin.type === 'sample' ? currentOrigin.sample : null;
  const activeHistoryId =
    currentOrigin.type === 'history' ? currentOrigin.recordId : null;
  const isFollowUpUnavailable = Boolean(
    displayResult.qualityRejection?.rejected ||
      displayResult.emergencyIntercept?.triggered ||
      activeImageAnalysisError ||
      isPendingImageUpload
  );
  const effectiveBottomComposerMode: 'followup' | 'analyze' =
    isFollowUpUnavailable ? 'analyze' : bottomComposerMode;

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
        ref={desktopAsideRef}
        aria-label="工作台侧边导航栏"
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
        className={cn(
          'hidden lg:block h-full shrink-0 border-r border-[var(--border-hairline)] transition-[width,opacity] duration-200 ease-out overflow-hidden',
          sidebarOpen ? 'w-[288px] opacity-100' : 'w-0 opacity-0 border-r-0'
        )}
      >
        <div className="w-[288px] h-full">
          <WorkbenchSidebar
            isMobile={false}
            activeMode={activeMode}
            onSwitchMode={handleSwitchMode}
            onNewSession={handleNewSession}
            onCollapseSidebar={() => setSidebarOpen(false)}
            onTriggerUpload={handleTriggerUpload}
            onTriggerCamera={handleTriggerCamera}
            onOpenReportFromPreview={() => {
              setViewStage('report');
              setMobileSidebarOpen(false);
            }}
            displayResult={displayResult}
            currentSample={currentSample}
            activeHistoryId={activeHistoryId}
            viewStage={viewStage}
            activeProfileName={activeProfile.name}
            localSampleSet={localSampleSet}
            recordsOpen={recordsOpen}
            onToggleRecordsOpen={() => setRecordsOpen((prev) => !prev)}
            onOpenSamplesList={() => {
              setRecordsOpen(true);
              setRecordCategory('samples');
            }}
            recordCategory={recordCategory}
            onChangeRecordCategory={setRecordCategory}
            history={history}
            orderedSamples={orderedSamples}
            onSelectHistoryItem={handleSelectHistoryItem}
            onSelectSample={handleSelectSample}
            user={user}
            quota={quota}
            onOpenAuthModal={() => openAuthModal()}
            onLogout={() => void logout()}
          />
        </div>
      </aside>

      {/* 移动端滑出侧边栏抽屉 */}
      {mobileSidebarOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="工作台侧边导航栏"
          className="fixed inset-0 z-[65] flex lg:hidden bg-[#0B1210]/55 backdrop-blur-[2px]"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <aside
            ref={mobileSidebarRef}
            tabIndex={-1}
            aria-label="工作台侧边导航栏"
            onClick={(e) => e.stopPropagation()}
            className="w-[min(86vw,308px)] h-full shadow-specimen"
          >
            <WorkbenchSidebar
              isMobile
              activeMode={activeMode}
              onSwitchMode={handleSwitchMode}
              onNewSession={handleNewSession}
              onCollapseSidebar={() => setMobileSidebarOpen(false)}
              onTriggerUpload={handleTriggerUpload}
              onTriggerCamera={handleTriggerCamera}
              onOpenReportFromPreview={() => {
                setViewStage('report');
                setMobileSidebarOpen(false);
              }}
              displayResult={displayResult}
              currentSample={currentSample}
              activeHistoryId={activeHistoryId}
              viewStage={viewStage}
              activeProfileName={activeProfile.name}
              localSampleSet={localSampleSet}
              recordsOpen={recordsOpen}
              onToggleRecordsOpen={() => setRecordsOpen((prev) => !prev)}
              onOpenSamplesList={() => {
                setRecordsOpen(true);
                setRecordCategory('samples');
              }}
              recordCategory={recordCategory}
              onChangeRecordCategory={setRecordCategory}
              history={history}
              orderedSamples={orderedSamples}
              onSelectHistoryItem={handleSelectHistoryItem}
              onSelectSample={handleSelectSample}
              user={user}
              quota={quota}
              onOpenAuthModal={() => {
                setMobileSidebarOpen(false);
                openAuthModal();
              }}
              onLogout={() => {
                setMobileSidebarOpen(false);
                void logout();
              }}
            />
          </aside>
        </div>
      )}

      {/* 右侧主画布 */}
      <div className="relative flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-[var(--bg-canvas)]">
        {/* 主区顶栏：与左侧品牌栏同高 h-14 齐平，底线无缝对齐 */}
        <header className="h-14 shrink-0 px-3 sm:px-5 flex items-center justify-between gap-2.5 border-b border-[var(--border-hairline)] bg-alabaster/90 backdrop-blur-sm z-20">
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

            {/* 人群视角胶囊秒切条（<50ms 即时重算）与独立的管理药箱按钮 */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1.5 px-1.5 -mx-1.5 min-w-0">
              <div
                role="tablist"
                aria-label="适用人群健康视角切换"
                className="flex items-center gap-1.5 shrink-0"
              >
                {profiles.map((profile, idx) => {
                  const isActive = profile.id === activeProfile.id;
                  return (
                    <button
                      key={profile.id}
                      ref={(el) => {
                        profileTabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      tabIndex={isActive ? 0 : -1}
                      onKeyDown={(e) => handleProfileTabKeyDown(e, idx)}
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
                            isActive ? 'text-[#FB923C]' : 'text-[#945200]'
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
              </div>

              <button
                type="button"
                aria-label="管理人群档案与常备药箱"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full border border-dashed border-[var(--border-strong)] bg-transparent text-[12px] font-medium text-[var(--ink-secondary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 hover:bg-[var(--bg-surface)] whitespace-nowrap shrink-0 transition-colors duration-150"
              >
                <SlidersHorizontal className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                <span className="hidden sm:inline">管理药箱</span>
              </button>
            </div>
          </div>

          {/* 右上操作胶囊 */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              aria-label="返回首页"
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

        {/* 全局可见的上传解码错误与云端同步告警条（欢迎态与报告态均展示） */}
        {uploadError && (
          <div
            role="alert"
            className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-2 bg-risk-dangerBg border-b border-risk-danger/35 text-[12.5px] text-[#991B1B]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 shrink-0 text-risk-danger" />
              <span className="font-medium leading-[1.45]">{uploadError}</span>
            </div>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="关闭上传错误提示"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-[#991B1B] hover:bg-black/5 transition-colors duration-150"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {syncNotice && (
          <div
            role="status"
            className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-2 bg-risk-cautionBg border-b border-[#945200]/30 text-[12.5px] text-[#6B4510]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#945200]" />
              <span className="font-medium leading-[1.45]">{syncNotice}</span>
            </div>
            <button
              type="button"
              onClick={clearSyncNotice}
              aria-label="关闭云同步提醒"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-[#6B4510] hover:bg-black/5 transition-colors duration-150"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 状态 A：桌面端居中悬浮画布 / 移动端 Gemini 风格底部对话画布 */}
        {viewStage === 'welcome' ? (
          <WorkbenchWelcome
            activeMode={activeMode}
            onSwitchMode={handleSwitchMode}
            activeProfile={activeProfile}
            onOpenFamilyDrawer={() => setDrawerOpen(true)}
            customInput={customInput}
            onChangeCustomInput={setCustomInput}
            onSubmitCustom={handleCustomSubmit}
            onSelectSample={handleSelectSample}
            onOpenMealTracker={handleOpenMealTracker}
            onTriggerUpload={handleTriggerUpload}
            onTriggerCamera={handleTriggerCamera}
            isAnalyzing={false}
            user={user}
            onOpenAuthModal={() => openAuthModal()}
            inputError={composerError}
            onClearInputError={() => setComposerError(null)}
          />
        ) : (
          /* 状态 B：沉浸式检测报告流 + 底部停靠胶囊输入栏 */
          <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            <div
              ref={reportScrollRef}
              className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8"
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
                        hasLocalFile={localSampleSet.has(currentOrigin.sample.assetFile)}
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
                  portionMultiplier={portionMultiplier}
                  isStreamingAi={activeIsStreamingAi}
                  isFromCache={activeIsFromCache}
                  isPendingImageUpload={isPendingImageUpload}
                  imageErrorMessage={activeImageAnalysisError}
                  onRetryImageAnalysis={handleRetryImageAnalysis}
                  onRefreshAi={user ? handleForceRefreshAi : undefined}
                  onOpenPoster={() => setPosterOpen(true)}
                  onRetakeCamera={handleTriggerCamera}
                  onReuploadImage={handleTriggerUpload}
                />

                {/* 非拒答、非急症拦截且非识图待完成/失败态时展示完整临床图谱 */}
                {!displayResult.qualityRejection?.rejected &&
                  !displayResult.emergencyIntercept?.triggered &&
                  !isPendingImageUpload &&
                  !activeImageAnalysisError && (
                    <>
                      {displayResult.mealAnalysis &&
                        unscaledDisplayResult.mealAnalysis && (
                          <MealBreakdownCard
                            result={mealBreakdownResult}
                            profile={activeProfile}
                            originKey={originKey}
                            mealLogs={mealLogs}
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
                        onSelectCitation={setSelectedCitation}
                      />

                      {/* 多轮追问对话流（有追问记录时清晰呈现在报告下方） */}
                      {followUpMessages.length > 0 && (
                        <section className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden">
                          <div className="px-5 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
                            <h3 className="font-serif text-[15px] font-bold text-[var(--ink-primary)]">
                              与鏡音的追问记录
                            </h3>
                            {confirmClearChat ? (
                              <div className="inline-flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (
                                      chatStreamingScopeRef.current === chatScopeKey &&
                                      chatAbortRef.current
                                    ) {
                                      chatAbortRef.current.abort();
                                      chatAbortRef.current = null;
                                      setChatStreamingScopeKey(null);
                                    }
                                    setCachedChat(chatScopeKey, []);
                                    setConfirmClearChat(false);
                                  }}
                                  className="inline-flex items-center h-7 px-2.5 rounded-[3px] bg-risk-danger text-[12px] font-semibold text-white hover:bg-[#B42318] transition-colors duration-150"
                                >
                                  确认清空
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmClearChat(false)}
                                  className="inline-flex items-center h-7 px-2 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmClearChat(true)}
                                className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-secondary)] hover:text-risk-danger transition-colors duration-150"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>清空追问</span>
                              </button>
                            )}
                          </div>

                          <div className="divide-y divide-[var(--border-hairline)]">
                            {followUpMessages.map((msg) => (
                              <div
                                key={msg.id}
                                className={cn(
                                  'px-5 py-3.5 text-[13px] leading-[1.6] whitespace-pre-wrap',
                                  msg.role === 'user'
                                    ? 'bg-alabaster/70 text-[var(--ink-primary)]'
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

            {/* 报告态底部胶囊输入栏（全视口流式停靠底栏，零内容遮挡） */}
            <div className="shrink-0 z-20 border-t border-[var(--border-hairline)] bg-alabaster/95 backdrop-blur-md px-3.5 sm:px-6 pt-2.5 lg:pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] lg:pb-3.5">
              <div className="mx-auto max-w-[740px]">
                <div className="lg:hidden mb-2 flex justify-center">
                  <MobileGeminiModeSwitcher
                    value={activeMode}
                    onChange={handleSwitchMode}
                    layoutId="mobileReportModePill"
                  />
                </div>
                {composerError && (
                  <p
                    id="report-composer-error"
                    role="alert"
                    className="mb-1.5 flex items-center gap-1.5 px-3 text-[12px] font-medium text-[#B42318]"
                  >
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0 text-risk-danger"
                      aria-hidden="true"
                    />
                    <span>{composerError}</span>
                  </p>
                )}
                <form
                  onSubmit={(e) => {
                    if (effectiveBottomComposerMode === 'followup') {
                      void handleFollowUp(e);
                    } else {
                      handleCustomSubmit(e);
                    }
                  }}
                  className={cn(
                    'flex items-center gap-2 rounded-[26px] bg-[var(--bg-surface)] border px-2.5 py-1.5 shadow-[0_10px_32px_-12px_rgba(11,18,16,0.18)] transition-[border-color,box-shadow] duration-150',
                    composerError
                      ? 'border-risk-danger/70 focus-within:border-risk-danger focus-within:ring-2 focus-within:ring-risk-danger/30'
                      : 'border-[var(--border-strong)] focus-within:border-emeraldLab-600 focus-within:ring-2 focus-within:ring-emeraldLab-600/75'
                  )}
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
                    disabled={isFollowUpUnavailable}
                    onClick={() =>
                      setBottomComposerMode((m) =>
                        m === 'followup' ? 'analyze' : 'followup'
                      )
                    }
                    className="sm:hidden inline-flex items-center h-7 px-2 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--ink-primary)] disabled:opacity-50 shrink-0"
                  >
                    {effectiveBottomComposerMode === 'followup' ? '追问' : '新核验'}
                  </button>

                  {/* 追问当前报告 / 新核验 轻量切换 */}
                  <div className="hidden sm:inline-flex items-center rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-0.5 shrink-0 text-[11px]">
                    <button
                      type="button"
                      disabled={isFollowUpUnavailable}
                      aria-pressed={effectiveBottomComposerMode === 'followup'}
                      title={
                        isFollowUpUnavailable
                          ? '当前状态暂不支持追问，请直接输入新配料或重新上传'
                          : '向鏡音追问当前报告'
                      }
                      onClick={() => setBottomComposerMode('followup')}
                      className={cn(
                        'focus-ring-inset focus-visible:z-10 px-2.5 py-1 rounded-full font-medium transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed',
                        effectiveBottomComposerMode === 'followup'
                          ? 'bg-[#0B1210] text-[#F6F5F0] focus-ring-on-dark'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      )}
                    >
                      追问鏡音
                    </button>
                    <button
                      type="button"
                      aria-pressed={effectiveBottomComposerMode === 'analyze'}
                      onClick={() => setBottomComposerMode('analyze')}
                      className={cn(
                        'focus-ring-inset focus-visible:z-10 px-2.5 py-1 rounded-full font-medium transition-colors duration-150',
                        effectiveBottomComposerMode === 'analyze'
                          ? 'bg-[#0B1210] text-[#F6F5F0] focus-ring-on-dark'
                          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      )}
                    >
                      新核验
                    </button>
                  </div>

                  <label htmlFor="report-bottom-composer" className="sr-only">
                    {effectiveBottomComposerMode === 'followup'
                      ? '向鏡音追问当前报告'
                      : '输入新配料、菜品或药名核验'}
                  </label>
                  <input
                    ref={reportComposerInputRef}
                    id="report-bottom-composer"
                    type="text"
                    maxLength={
                      effectiveBottomComposerMode === 'followup'
                        ? MAX_CHAT_QUESTION_LENGTH
                        : 2500
                    }
                    aria-invalid={Boolean(composerError)}
                    aria-describedby={
                      composerError ? 'report-composer-error' : undefined
                    }
                    value={
                      effectiveBottomComposerMode === 'followup'
                        ? followUpInput
                        : customInput
                    }
                    onChange={(e) => {
                      if (composerError) setComposerError(null);
                      if (effectiveBottomComposerMode === 'followup') {
                        setFollowUpInput(e.target.value);
                      } else {
                        setCustomInput(e.target.value);
                      }
                    }}
                    placeholder={
                      effectiveBottomComposerMode === 'followup'
                        ? displayResult.mode === 'meal'
                          ? '追问鏡音：主食减半少多少大卡？'
                          : '追问鏡音：隔两小时能吃吗 / 生成日历'
                        : getModeInputPlaceholder(activeMode)
                    }
                    className="flex-1 min-w-0 bg-transparent py-1.5 text-base sm:text-[14px] text-[var(--ink-primary)] placeholder:text-ink-secondary/80 focus:outline-none"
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
                      effectiveBottomComposerMode === 'followup'
                        ? activeChatStreaming
                        : activeIsAnalyzing
                    }
                    aria-label={
                      effectiveBottomComposerMode === 'followup'
                        ? '发送追问'
                        : '开始新核验'
                    }
                    className="relative overflow-hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0B1210] text-[#F6F5F0] hover:bg-[#101C18] disabled:opacity-45 transition-[background-color,transform] duration-150 enabled:active:scale-[0.94]"
                  >
                    {(effectiveBottomComposerMode === 'followup'
                      ? activeChatStreaming
                      : activeIsAnalyzing) ? (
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
          onConfirm={(redactedUrl, wasRedacted, compressedBytes) =>
            finalizeUploadedImage(redactedUrl, wasRedacted, compressedBytes)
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

      <CitationEvidenceModal
        citation={selectedCitation}
        onClose={() => setSelectedCitation(null)}
      />

      <LocalVectorPrompt />
    </div>
  );
}
