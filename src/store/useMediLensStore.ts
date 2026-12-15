'use client';

import { create } from 'zustand';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import {
  GUEST_OWNER_ID,
  deleteMealLogFromDb,
  deleteProfileFromDb,
  deleteReportCacheFromDb,
  ensureSeedProfiles,
  loadChatCacheFromDb,
  loadHistoryFromDb,
  loadMealLogsFromDb,
  loadReportCacheFromDb,
  replaceProfilesInDb,
  saveChatCacheToDb,
  saveHistoryToDb,
  saveMealLogToDb,
  saveProfileToDb,
  saveReportCacheToDb,
} from '@/lib/db';
import type {
  ActiveMedication,
  AnalysisResult,
  AuthUser,
  DailyMealLogEntry,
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

  // Auth & Quota
  user: AuthUser | null;
  quota: UserQuotaInfo | null;
  demoLoginEnabled: boolean;
  aiConfigured: boolean;
  authModalOpen: boolean;
  authModalReason: string;
  syncNotice: string | null;

  // Domain state
  profiles: FamilyProfile[];
  activeProfileId: string;
  activeMode: ScanMode;
  history: LocalHistoryRecord[];
  mealLogs: DailyMealLogEntry[];

  // 会话级分析结果与多轮对话缓存（按当前账号 ownerId 分区隔离，切换/退出账号绝不串号）
  reportCache: Record<string, CachedReportEntry>;
  chatCache: Record<string, CachedChatMessage[]>;

  hydrate: () => Promise<void>;
  refreshAuth: () => Promise<void>;
  applyAuthSuccess: (payload: AuthPayload) => void;
  setQuota: (quota: UserQuotaInfo | null) => void;
  logout: () => Promise<void>;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  clearSyncNotice: () => void;

  setActiveProfileId: (id: string) => void;
  setActiveMode: (mode: ScanMode) => void;
  upsertProfile: (profile: FamilyProfile) => Promise<void>;
  removeProfile: (id: string) => Promise<void>;
  addMedicationToProfile: (profileId: string, med: ActiveMedication) => Promise<void>;
  removeMedicationFromProfile: (profileId: string, medId: string) => Promise<void>;
  recordHistory: (
    record: LocalHistoryRecord,
    options?: { skipCloudSync?: boolean }
  ) => Promise<void>;
  syncMealLogs: () => Promise<void>;
  addMealLog: (entry: DailyMealLogEntry) => Promise<void>;
  removeMealLog: (id: string) => Promise<void>;
  setCachedReport: (key: string, entry: CachedReportEntry) => void;
  deleteCachedReport: (key: string) => void;
  setCachedChat: (key: string, messages: CachedChatMessage[]) => void;
}

let hydratePromise: Promise<void> | null = null;

const CLOUD_SYNC_FAILED_NOTICE =
  '云端同步暂时失败，更改已保存在本机，请稍后重试或检查登录状态。';

function resolveOwnerId(user: AuthUser | null): string {
  return user?.id || GUEST_OWNER_ID;
}

function mergeCloudAndScopedLocalHistory(
  cloudHistory: LocalHistoryRecord[] | null | undefined,
  scopedLocalHistory: LocalHistoryRecord[]
): LocalHistoryRecord[] {
  const localMap = new Map(scopedLocalHistory.map((h) => [h.id, h]));
  const cloudIds = new Set<string>();
  const merged: LocalHistoryRecord[] = (cloudHistory || []).map((item) => {
    cloudIds.add(item.id);
    const local = localMap.get(item.id);
    return {
      ...item,
      profileId: local?.profileId,
      thumbnailDataUrl: local?.thumbnailDataUrl,
      rawText: local?.rawText,
      cacheKey: local?.cacheKey,
      reportSnapshot: local?.reportSnapshot,
      source: 'cloud',
    };
  });
  for (const local of scopedLocalHistory) {
    if (!cloudIds.has(local.id)) {
      merged.push(local);
    }
  }
  merged.sort((a, b) => b.createdAt - a.createdAt);
  return merged.slice(0, 20);
}

async function loadScopedLocalBundle(ownerId: string) {
  const [profiles, history, mealLogs, reportCache, chatCache] = await Promise.all([
    ensureSeedProfiles(ownerId),
    loadHistoryFromDb(ownerId),
    loadMealLogsFromDb(ownerId),
    loadReportCacheFromDb(ownerId),
    loadChatCacheFromDb(ownerId),
  ]);
  return { profiles, history, mealLogs, reportCache, chatCache };
}

export const useMediLensStore = create<MediLensState>((set, get) => ({
  initialized: false,
  authChecked: false,

  user: null,
  quota: null,
  demoLoginEnabled: true,
  aiConfigured: false,
  authModalOpen: false,
  authModalReason: '',
  syncNotice: null,

  profiles: DEFAULT_FAMILY_PROFILES,
  activeProfileId: DEFAULT_FAMILY_PROFILES[1].id, // 默认聚焦「老人」慢病档案，第一时间展现食药联动能力
  activeMode: 'food',
  history: [],
  mealLogs: [],

  reportCache: {},
  chatCache: {},

  hydrate: async () => {
    if (get().initialized) return;
    if (hydratePromise) return hydratePromise;

    hydratePromise = (async () => {
      const guestBundle = await loadScopedLocalBundle(GUEST_OWNER_ID);

      set({
        initialized: true,
        profiles:
          guestBundle.profiles.length > 0
            ? guestBundle.profiles
            : DEFAULT_FAMILY_PROFILES,
        history: guestBundle.history,
        mealLogs: guestBundle.mealLogs,
        reportCache: guestBundle.reportCache,
        chatCache: guestBundle.chatCache,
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
        const ownerId = data.user.id;
        const userBundle = await loadScopedLocalBundle(ownerId);
        const cloudProfiles =
          data.profiles && data.profiles.length > 0
            ? data.profiles
            : userBundle.profiles;
        if (data.profiles && data.profiles.length > 0) {
          void replaceProfilesInDb(ownerId, data.profiles);
        }

        const currentActiveExists = cloudProfiles.some(
          (p) => p.id === get().activeProfileId
        );
        const mergedHistory = mergeCloudAndScopedLocalHistory(
          data.history,
          userBundle.history
        );

        set({
          authChecked: true,
          user: data.user,
          quota: data.quota,
          profiles: cloudProfiles,
          activeProfileId: currentActiveExists
            ? get().activeProfileId
            : (cloudProfiles[1] ?? cloudProfiles[0] ?? DEFAULT_FAMILY_PROFILES[0]).id,
          history: mergedHistory,
          mealLogs: userBundle.mealLogs,
          reportCache: userBundle.reportCache,
          chatCache: userBundle.chatCache,
          demoLoginEnabled: data.demoLoginEnabled,
          aiConfigured: data.aiConfigured,
        });
        void get().syncMealLogs();
      } else {
        const wasLoggedIn = Boolean(get().user);
        if (wasLoggedIn) {
          const guestBundle = await loadScopedLocalBundle(GUEST_OWNER_ID);
          set({
            authChecked: true,
            user: null,
            quota: null,
            profiles:
              guestBundle.profiles.length > 0
                ? guestBundle.profiles
                : DEFAULT_FAMILY_PROFILES,
            activeProfileId: (
              guestBundle.profiles[1] ??
              guestBundle.profiles[0] ??
              DEFAULT_FAMILY_PROFILES[0]
            ).id,
            history: guestBundle.history,
            mealLogs: guestBundle.mealLogs,
            reportCache: guestBundle.reportCache,
            chatCache: guestBundle.chatCache,
            syncNotice: null,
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
      }
    } catch {
      set({ authChecked: true });
    }
  },

  applyAuthSuccess: (payload) => {
    const ownerId = payload.user.id;
    const immediateProfiles =
      payload.profiles && payload.profiles.length > 0
        ? payload.profiles
        : DEFAULT_FAMILY_PROFILES;
    const activeExists = immediateProfiles.some(
      (p) => p.id === get().activeProfileId
    );

    // 立即隔离并清空上一账号/访客的内存态缓存，再异步加载当前账号专属本地分区
    set({
      authChecked: true,
      user: payload.user,
      quota: payload.quota,
      profiles: immediateProfiles,
      activeProfileId: activeExists
        ? get().activeProfileId
        : (immediateProfiles[1] ?? immediateProfiles[0]).id,
      history: (payload.history || []).slice(0, 20),
      mealLogs: [],
      reportCache: {},
      chatCache: {},
      authModalOpen: false,
      authModalReason: '',
      syncNotice: null,
    });

    if (payload.profiles && payload.profiles.length > 0) {
      void replaceProfilesInDb(ownerId, payload.profiles);
    }

    void (async () => {
      const userBundle = await loadScopedLocalBundle(ownerId);
      // 防止异步期间用户已退出或切换至其他账号
      if (get().user?.id !== ownerId) return;

      const resolvedProfiles =
        payload.profiles && payload.profiles.length > 0
          ? payload.profiles
          : userBundle.profiles;
      const mergedHistory = mergeCloudAndScopedLocalHistory(
        payload.history,
        userBundle.history
      );
      const stillActive = resolvedProfiles.some(
        (p) => p.id === get().activeProfileId
      );

      set({
        profiles: resolvedProfiles,
        activeProfileId: stillActive
          ? get().activeProfileId
          : (resolvedProfiles[1] ?? resolvedProfiles[0]).id,
        history: mergedHistory,
        mealLogs: userBundle.mealLogs,
        reportCache: userBundle.reportCache,
        chatCache: userBundle.chatCache,
      });

      await get().syncMealLogs();
    })();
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
    const guestBundle = await loadScopedLocalBundle(GUEST_OWNER_ID);
    set({
      user: null,
      quota: null,
      profiles:
        guestBundle.profiles.length > 0
          ? guestBundle.profiles
          : DEFAULT_FAMILY_PROFILES,
      activeProfileId: (
        guestBundle.profiles[1] ??
        guestBundle.profiles[0] ??
        DEFAULT_FAMILY_PROFILES[0]
      ).id,
      history: guestBundle.history,
      mealLogs: guestBundle.mealLogs,
      reportCache: guestBundle.reportCache,
      chatCache: guestBundle.chatCache,
      syncNotice: null,
    });
  },

  openAuthModal: (reason = '') =>
    set({ authModalOpen: true, authModalReason: reason }),

  closeAuthModal: () => set({ authModalOpen: false, authModalReason: '' }),

  clearSyncNotice: () => set({ syncNotice: null }),

  setActiveProfileId: (id) => set({ activeProfileId: id }),

  setActiveMode: (mode) => set({ activeMode: mode }),

  upsertProfile: async (profile) => {
    const ownerId = resolveOwnerId(get().user);
    await saveProfileToDb(profile, ownerId);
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
        if (resolveOwnerId(get().user) !== ownerId) return;
        if (res.ok) {
          const data = (await res.json()) as { profiles?: FamilyProfile[] };
          if (resolveOwnerId(get().user) !== ownerId) return;
          if (data.profiles && data.profiles.length > 0) {
            void replaceProfilesInDb(ownerId, data.profiles);
            set({ profiles: data.profiles, syncNotice: null });
          } else {
            set({ syncNotice: null });
          }
        } else {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      } catch {
        // 离线时已保存在当前账号专属本地 IndexedDB
        if (resolveOwnerId(get().user) === ownerId) {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      }
    }
  },

  removeProfile: async (id) => {
    const current = get().profiles;
    if (current.length <= 1) return;
    const ownerId = resolveOwnerId(get().user);
    await deleteProfileFromDb(id, ownerId);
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
        if (resolveOwnerId(get().user) !== ownerId) return;
        if (res.ok) {
          const data = (await res.json()) as { profiles?: FamilyProfile[] };
          if (resolveOwnerId(get().user) !== ownerId) return;
          if (data.profiles && data.profiles.length > 0) {
            void replaceProfilesInDb(ownerId, data.profiles);
            const existsActive = data.profiles.some(
              (p) => p.id === get().activeProfileId
            );
            set({
              profiles: data.profiles,
              activeProfileId: existsActive
                ? get().activeProfileId
                : data.profiles[0].id,
              syncNotice: null,
            });
          } else {
            set({ syncNotice: null });
          }
        } else {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      } catch {
        if (resolveOwnerId(get().user) === ownerId) {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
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

  recordHistory: async (record, options) => {
    const ownerId = resolveOwnerId(get().user);
    await saveHistoryToDb(record, ownerId);
    const next = [record, ...get().history.filter((h) => h.id !== record.id)].slice(
      0,
      20
    );
    set({ history: next });

    // 云端仅同步文本摘要，绝不上传 thumbnailDataUrl；若后端 /api/analyze 已落库则跳过重复写入
    if (get().user && !options?.skipCloudSync) {
      try {
        const res = await fetch('/api/history', {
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
        if (resolveOwnerId(get().user) !== ownerId) return;
        if (res.ok) {
          set({ syncNotice: null });
        } else {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      } catch {
        if (resolveOwnerId(get().user) === ownerId) {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      }
    }
  },

  syncMealLogs: async () => {
    const user = get().user;
    if (!user) return;
    const ownerId = user.id;
    try {
      const res = await fetch('/api/meal-logs', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (get().user?.id !== ownerId) return;
      if (!res.ok) {
        set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        return;
      }
      const data = (await res.json()) as { mealLogs?: DailyMealLogEntry[] };
      // 防止并发退出/切号导致写入错误账号状态
      if (get().user?.id !== ownerId) return;
      if (!data.mealLogs) {
        set({ syncNotice: null });
        return;
      }

      const scopedLocalLogs = await loadMealLogsFromDb(ownerId);
      if (get().user?.id !== ownerId) return;

      const localMap = new Map(scopedLocalLogs.map((l) => [l.id, l]));
      const cloudIds = new Set<string>();
      const merged: DailyMealLogEntry[] = data.mealLogs.map((cloud) => {
        cloudIds.add(cloud.id);
        const local = localMap.get(cloud.id);
        return {
          ...cloud,
          thumbnailDataUrl: local?.thumbnailDataUrl,
          source: 'cloud',
        };
      });
      for (const local of scopedLocalLogs) {
        if (!cloudIds.has(local.id)) {
          merged.push(local);
        }
      }
      merged.sort((a, b) => b.createdAt - a.createdAt);
      set({ mealLogs: merged.slice(0, 120), syncNotice: null });
    } catch {
      if (get().user?.id === ownerId) {
        set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
      }
    }
  },

  addMealLog: async (entry) => {
    const ownerId = resolveOwnerId(get().user);
    await saveMealLogToDb(entry, ownerId);
    const next = [entry, ...get().mealLogs.filter((l) => l.id !== entry.id)]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 120);
    set({ mealLogs: next });

    if (get().user) {
      try {
        const res = await fetch('/api/meal-logs', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: entry.id,
            dateKey: entry.dateKey,
            profileId: entry.profileId,
            profileName: entry.profileName,
            mealSlot: entry.mealSlot,
            title: entry.title,
            caloriesKcal: entry.caloriesKcal,
            energyKj: entry.energyKj,
            proteinG: entry.proteinG,
            fatG: entry.fatG,
            carbG: entry.carbG,
            sugarG: entry.sugarG,
            sodiumMg: entry.sodiumMg,
            fiberG: entry.fiberG,
            portionMultiplier: entry.portionMultiplier,
            items: entry.items,
            overallRisk: entry.overallRisk,
            createdAt: entry.createdAt,
          }),
        });
        if (resolveOwnerId(get().user) !== ownerId) return;
        if (res.ok) {
          set({ syncNotice: null });
        } else {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      } catch {
        // 离线时已保存在当前账号专属本地 IndexedDB
        if (resolveOwnerId(get().user) === ownerId) {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      }
    }
  },

  removeMealLog: async (id) => {
    const ownerId = resolveOwnerId(get().user);
    await deleteMealLogFromDb(id, ownerId);
    set((state) => ({
      mealLogs: state.mealLogs.filter((l) => l.id !== id),
    }));

    if (get().user) {
      try {
        const res = await fetch(`/api/meal-logs/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
        });
        if (resolveOwnerId(get().user) !== ownerId) return;
        if (res.ok) {
          set({ syncNotice: null });
        } else {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      } catch {
        if (resolveOwnerId(get().user) === ownerId) {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      }
    }
  },

  setCachedReport: (key, entry) => {
    const ownerId = resolveOwnerId(get().user);
    void saveReportCacheToDb(key, entry, ownerId);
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
    const ownerId = resolveOwnerId(get().user);
    void deleteReportCacheFromDb(key, ownerId);
    set((state) => {
      const next = { ...state.reportCache };
      delete next[key];
      return { reportCache: next };
    });
  },

  setCachedChat: (key, messages) => {
    const ownerId = resolveOwnerId(get().user);
    // 流式输出完成后再写入当前账号专属 IndexedDB 分区，避免逐字刷盘
    const isStillStreaming = messages.some((m) => m.streaming);
    if (!isStillStreaming) {
      void saveChatCacheToDb(key, messages, ownerId);
    }
    set((state) => ({
      chatCache: {
        ...state.chatCache,
        [key]: messages,
      },
    }));
  },
}));
