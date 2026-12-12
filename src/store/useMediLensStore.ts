'use client';

import { create } from 'zustand';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import {
  deleteProfileFromDb,
  deleteReportCacheFromDb,
  ensureSeedProfiles,
  loadChatCacheFromDb,
  loadHistoryFromDb,
  loadReportCacheFromDb,
  saveChatCacheToDb,
  saveHistoryToDb,
  saveProfileToDb,
  saveReportCacheToDb,
} from '@/lib/db';
import type {
  ActiveMedication,
  AnalysisResult,
  AuthUser,
  ByokConfig,
  FamilyProfile,
  LocalHistoryRecord,
  McpTraceStep,
  ScanMode,
  UserQuotaInfo,
} from '@/types/medilens';

export interface CachedChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  streaming?: boolean;
  emergency?: boolean;
  citations?: Array<{ code: string; title: string }>;
  ics?: {
    filename: string;
    icsContent: string;
  } | null;
}

export interface CachedReportEntry {
  result: AnalysisResult;
  steps: McpTraceStep[];
  cachedAt: number;
}

interface AuthPayload {
  user: AuthUser;
  quota: UserQuotaInfo;
  profiles?: FamilyProfile[] | null;
  history?: LocalHistoryRecord[] | null;
}

interface MediLensState {
  initialized: boolean;
  authChecked: boolean;
  elderlyMode: boolean;

  // Auth & Quota
  user: AuthUser | null;
  quota: UserQuotaInfo | null;
  demoLoginEnabled: boolean;
  aiConfigured: boolean;
  authModalOpen: boolean;
  authModalReason: string;

  // Domain state
  profiles: FamilyProfile[];
  activeProfileId: string;
  activeMode: ScanMode;
  history: LocalHistoryRecord[];

  // BYOK (仅存浏览器当前会话内存，不落盘)
  byokBaseUrl: string;
  byokApiKey: string;
  byokVisionModel: string;
  byokChatModel: string;

  // 会话级分析结果与多轮对话缓存（按 样本/输入 + 家庭成员画像指纹 键控，切换卡片回来零重复调用 AI）
  reportCache: Record<string, CachedReportEntry>;
  chatCache: Record<string, CachedChatMessage[]>;

  hydrate: () => Promise<void>;
  refreshAuth: () => Promise<void>;
  applyAuthSuccess: (payload: AuthPayload) => void;
  setQuota: (quota: UserQuotaInfo | null) => void;
  logout: () => Promise<void>;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;

  toggleElderlyMode: () => void;
  setActiveProfileId: (id: string) => void;
  setActiveMode: (mode: ScanMode) => void;
  upsertProfile: (profile: FamilyProfile) => Promise<void>;
  removeProfile: (id: string) => Promise<void>;
  addMedicationToProfile: (profileId: string, med: ActiveMedication) => Promise<void>;
  removeMedicationFromProfile: (profileId: string, medId: string) => Promise<void>;
  recordHistory: (record: LocalHistoryRecord) => Promise<void>;
  setByokConfig: (config: Partial<ByokConfig>) => void;
  setCachedReport: (key: string, entry: CachedReportEntry) => void;
  deleteCachedReport: (key: string) => void;
  setCachedChat: (key: string, messages: CachedChatMessage[]) => void;
}

let hydratePromise: Promise<void> | null = null;

export const useMediLensStore = create<MediLensState>((set, get) => ({
  initialized: false,
  authChecked: false,
  elderlyMode: false,

  user: null,
  quota: null,
  demoLoginEnabled: true,
  aiConfigured: false,
  authModalOpen: false,
  authModalReason: '',

  profiles: DEFAULT_FAMILY_PROFILES,
  activeProfileId: DEFAULT_FAMILY_PROFILES[1].id, // 默认聚焦「慢病爷爷」第一时间展现食药联动杀手锏
  activeMode: 'food',
  history: [],

  byokBaseUrl: '',
  byokApiKey: '',
  byokVisionModel: '',
  byokChatModel: '',

  reportCache: {},
  chatCache: {},

  hydrate: async () => {
    if (get().initialized) return;
    if (hydratePromise) return hydratePromise;

    hydratePromise = (async () => {
      const [localProfiles, localHistory, persistedReports, persistedChats] =
        await Promise.all([
          ensureSeedProfiles(),
          loadHistoryFromDb(),
          loadReportCacheFromDb(),
          loadChatCacheFromDb(),
        ]);

      set({
        initialized: true,
        profiles: localProfiles.length > 0 ? localProfiles : DEFAULT_FAMILY_PROFILES,
        history: localHistory,
        reportCache: persistedReports,
        chatCache: persistedChats,
      });

      await get().refreshAuth();
    })();

    return hydratePromise;
  },

  refreshAuth: async () => {
    try {
      const res = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        set({ authChecked: true });
        return;
      }
      const data = (await res.json()) as {
        authenticated: boolean;
        user: AuthUser | null;
        quota: UserQuotaInfo | null;
        profiles: FamilyProfile[] | null;
        history: LocalHistoryRecord[] | null;
        demoLoginEnabled: boolean;
        aiConfigured: boolean;
      };

      if (data.authenticated && data.user) {
        const cloudProfiles =
          data.profiles && data.profiles.length > 0
            ? data.profiles
            : get().profiles;
        const currentActiveExists = cloudProfiles.some(
          (p) => p.id === get().activeProfileId
        );

        // 合并云端摘要记录与本机缩略图（隐私原则：原图缩略图只留本机）
        const localMap = new Map(get().history.map((h) => [h.id, h]));
        const mergedHistory: LocalHistoryRecord[] = (data.history || []).map(
          (item) => ({
            ...item,
            thumbnailDataUrl: localMap.get(item.id)?.thumbnailDataUrl,
            source: 'cloud',
          })
        );

        set({
          authChecked: true,
          user: data.user,
          quota: data.quota,
          profiles: cloudProfiles,
          activeProfileId: currentActiveExists
            ? get().activeProfileId
            : cloudProfiles[0].id,
          history: mergedHistory.length > 0 ? mergedHistory : get().history,
          demoLoginEnabled: data.demoLoginEnabled,
          aiConfigured: data.aiConfigured,
        });
      } else {
        set({
          authChecked: true,
          user: null,
          quota: null,
          demoLoginEnabled: data.demoLoginEnabled,
          aiConfigured: data.aiConfigured,
        });
      }
    } catch {
      set({ authChecked: true });
    }
  },

  applyAuthSuccess: (payload) => {
    const nextProfiles =
      payload.profiles && payload.profiles.length > 0
        ? payload.profiles
        : get().profiles;
    const activeExists = nextProfiles.some((p) => p.id === get().activeProfileId);

    set({
      authChecked: true,
      user: payload.user,
      quota: payload.quota,
      profiles: nextProfiles,
      activeProfileId: activeExists ? get().activeProfileId : nextProfiles[0].id,
      history:
        payload.history && payload.history.length > 0
          ? payload.history
          : get().history,
      authModalOpen: false,
      authModalReason: '',
    });
  },

  setQuota: (quota) => set({ quota }),

  logout: async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // ignore network error
    }
    const [localProfiles, localHistory] = await Promise.all([
      ensureSeedProfiles(),
      loadHistoryFromDb(),
    ]);
    set({
      user: null,
      quota: null,
      profiles: localProfiles.length > 0 ? localProfiles : DEFAULT_FAMILY_PROFILES,
      activeProfileId: (localProfiles[1] ?? localProfiles[0] ?? DEFAULT_FAMILY_PROFILES[0]).id,
      history: localHistory,
    });
  },

  openAuthModal: (reason = '') =>
    set({ authModalOpen: true, authModalReason: reason }),

  closeAuthModal: () => set({ authModalOpen: false, authModalReason: '' }),

  toggleElderlyMode: () => {
    const next = !get().elderlyMode;
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-elderly', next ? 'true' : 'false');
    }
    set({ elderlyMode: next });
  },

  setActiveProfileId: (id) => set({ activeProfileId: id }),

  setActiveMode: (mode) => set({ activeMode: mode }),

  upsertProfile: async (profile) => {
    await saveProfileToDb(profile);
    const current = get().profiles;
    const exists = current.some((p) => p.id === profile.id);
    const next = exists
      ? current.map((p) => (p.id === profile.id ? profile : p))
      : [...current, profile];
    set({ profiles: next });

    if (get().user) {
      try {
        const res = await fetch('/api/profiles', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(profile),
        });
        if (res.ok) {
          const data = (await res.json()) as { profiles?: FamilyProfile[] };
          if (data.profiles && data.profiles.length > 0) {
            set({ profiles: data.profiles });
          }
        }
      } catch {
        // 离线时已保存在本地 IndexedDB
      }
    }
  },

  removeProfile: async (id) => {
    const current = get().profiles;
    if (current.length <= 1) return;
    await deleteProfileFromDb(id);
    const next = current.filter((p) => p.id !== id);
    const nextActive =
      get().activeProfileId === id ? next[0].id : get().activeProfileId;
    set({ profiles: next, activeProfileId: nextActive });

    if (get().user) {
      try {
        const res = await fetch(`/api/profiles/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
        });
        if (res.ok) {
          const data = (await res.json()) as { profiles?: FamilyProfile[] };
          if (data.profiles && data.profiles.length > 0) {
            const existsActive = data.profiles.some(
              (p) => p.id === get().activeProfileId
            );
            set({
              profiles: data.profiles,
              activeProfileId: existsActive
                ? get().activeProfileId
                : data.profiles[0].id,
            });
          }
        }
      } catch {
        // ignore
      }
    }
  },

  addMedicationToProfile: async (profileId, med) => {
    const target = get().profiles.find((p) => p.id === profileId);
    if (!target) return;
    const updated: FamilyProfile = {
      ...target,
      medications: [...target.medications, med],
    };
    await get().upsertProfile(updated);
  },

  removeMedicationFromProfile: async (profileId, medId) => {
    const target = get().profiles.find((p) => p.id === profileId);
    if (!target) return;
    const updated: FamilyProfile = {
      ...target,
      medications: target.medications.filter((m) => m.id !== medId),
    };
    await get().upsertProfile(updated);
  },

  recordHistory: async (record) => {
    await saveHistoryToDb(record);
    const next = [record, ...get().history.filter((h) => h.id !== record.id)].slice(
      0,
      15
    );
    set({ history: next });

    // 云端仅同步文本摘要，绝不上传 thumbnailDataUrl
    if (get().user) {
      try {
        await fetch('/api/history', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: record.id,
            mode: record.mode,
            itemTitle: record.itemTitle,
            profileName: record.profileName,
            overallRisk: record.overallRisk,
            sampleId: record.sampleId,
            summary: record.summary,
            createdAt: record.createdAt,
          }),
        });
      } catch {
        // ignore
      }
    }
  },

  setByokConfig: (config) =>
    set((state) => ({
      byokBaseUrl: config.baseUrl ?? state.byokBaseUrl,
      byokApiKey: config.apiKey ?? state.byokApiKey,
      byokVisionModel: config.visionModel ?? state.byokVisionModel,
      byokChatModel: config.chatModel ?? state.byokChatModel,
    })),

  setCachedReport: (key, entry) => {
    void saveReportCacheToDb(key, entry);
    set((state) => {
      const next = { ...state.reportCache, [key]: entry };
      const keys = Object.keys(next);
      if (keys.length > 40) {
        const oldestKey = keys.sort(
          (a, b) => next[a].cachedAt - next[b].cachedAt
        )[0];
        if (oldestKey) delete next[oldestKey];
      }
      return { reportCache: next };
    });
  },

  deleteCachedReport: (key) => {
    void deleteReportCacheFromDb(key);
    set((state) => {
      const next = { ...state.reportCache };
      delete next[key];
      return { reportCache: next };
    });
  },

  setCachedChat: (key, messages) => {
    // 流式输出完成后再写入 IndexedDB，避免逐字刷盘
    const isStillStreaming = messages.some((m) => m.streaming);
    if (!isStillStreaming) {
      void saveChatCacheToDb(key, messages);
    }
    set((state) => ({
      chatCache: {
        ...state.chatCache,
        [key]: messages,
      },
    }));
  },
}));
