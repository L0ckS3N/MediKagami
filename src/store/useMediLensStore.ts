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
import {
  MAX_PROFILE_MEDICATIONS,
  MAX_PROFILES_PER_ACCOUNT,
  sanitizeProfileForSync,
} from '@/lib/workbench-helpers';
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

export interface OwnerWriteGuard {
  expectedOwnerId?: string;
  expectedAuthEpoch?: number;
}

interface MediLensState {
  initialized: boolean;
  authChecked: boolean;
  /** 单调递增认证代次，隔离慢网 refreshAuth 竞态与跨账号异步回写 */
  authEpoch: number;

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
  setQuota: (quota: UserQuotaInfo | null, guard?: OwnerWriteGuard) => void;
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
    options?: {
      skipCloudSync?: boolean;
      expectedOwnerId?: string;
      expectedAuthEpoch?: number;
    }
  ) => Promise<void>;
  syncMealLogs: () => Promise<void>;
  addMealLog: (entry: DailyMealLogEntry) => Promise<void>;
  removeMealLog: (id: string) => Promise<void>;
  setCachedReport: (
    key: string,
    entry: CachedReportEntry,
    guard?: OwnerWriteGuard
  ) => void;
  deleteCachedReport: (key: string, guard?: OwnerWriteGuard) => void;
  setCachedChat: (
    key: string,
    messages: CachedChatMessage[],
    guard?: OwnerWriteGuard
  ) => void;
}

let hydratePromise: Promise<void> | null = null;
let profileMutationSeq = 0;
let profileSyncQueue: Promise<void> = Promise.resolve();

const authBoundaryListeners = new Set<
  (info: { prevOwnerId: string; nextOwnerId: string; nextEpoch: number }) => void
>();

/**
 * 订阅认证身份切换边界（在 logout / applyAuthSuccess / refreshAuth 切号瞬间同步触发，
 * 供工作台在 React 渲染前立即中止在途分析/追问流，杜绝跨账号隐私串号）。
 */
export function subscribeAuthBoundaryChange(
  listener: (info: {
    prevOwnerId: string;
    nextOwnerId: string;
    nextEpoch: number;
  }) => void
): () => void {
  authBoundaryListeners.add(listener);
  return () => {
    authBoundaryListeners.delete(listener);
  };
}

function notifyAuthBoundaryChange(
  prevOwnerId: string,
  nextOwnerId: string,
  nextEpoch: number
) {
  for (const listener of authBoundaryListeners) {
    try {
      listener({ prevOwnerId, nextOwnerId, nextEpoch });
    } catch {
      // ignore listener errors
    }
  }
}

const CLOUD_SYNC_FAILED_NOTICE =
  '云端同步暂时失败，更改已保存在本机，请稍后重试或检查登录状态。';

function resolveOwnerId(user: AuthUser | null): string {
  return user?.id || GUEST_OWNER_ID;
}

function matchesOwnerWriteGuard(
  state: Pick<MediLensState, 'user' | 'authEpoch'>,
  guard?: OwnerWriteGuard
): boolean {
  if (!guard) return true;
  if (
    guard.expectedAuthEpoch !== undefined &&
    state.authEpoch !== guard.expectedAuthEpoch
  ) {
    return false;
  }
  if (
    guard.expectedOwnerId !== undefined &&
    resolveOwnerId(state.user) !== guard.expectedOwnerId
  ) {
    return false;
  }
  return true;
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
  authEpoch: 0,

  user: null,
  quota: null,
  demoLoginEnabled: false,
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
      const startEpoch = get().authEpoch;
      const guestBundle = await loadScopedLocalBundle(GUEST_OWNER_ID);

      // 若水合加载本地库期间用户已主动完成登录，切勿用访客数据覆盖已登录账号内存态
      if (get().authEpoch === startEpoch && !get().user) {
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
      } else {
        set({ initialized: true });
      }

      if (get().authEpoch === startEpoch) {
        await get().refreshAuth();
      }
    })();

    return hydratePromise;
  },

  refreshAuth: async () => {
    const startEpoch = get().authEpoch;
    try {
      const res = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      // 若弱网下请求在途期间用户已完成登录/退出/切号，立即丢弃过期响应，绝不踢出刚登录用户
      if (get().authEpoch !== startEpoch) return;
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
      if (get().authEpoch !== startEpoch) return;

      if (data.authenticated && data.user) {
        const prevOwnerId = resolveOwnerId(get().user);
        const ownerId = data.user.id;
        const userBundle = await loadScopedLocalBundle(ownerId);
        if (get().authEpoch !== startEpoch) return;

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

        const nextEpoch = prevOwnerId !== ownerId ? startEpoch + 1 : startEpoch;
        if (prevOwnerId !== ownerId) {
          notifyAuthBoundaryChange(prevOwnerId, ownerId, nextEpoch);
        }

        set({
          authChecked: true,
          authEpoch: nextEpoch,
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
        const prevOwnerId = resolveOwnerId(get().user);
        const wasLoggedIn = Boolean(get().user);
        if (wasLoggedIn) {
          const nextEpoch = startEpoch + 1;
          notifyAuthBoundaryChange(prevOwnerId, GUEST_OWNER_ID, nextEpoch);
          const guestBundle = await loadScopedLocalBundle(GUEST_OWNER_ID);
          if (get().authEpoch !== startEpoch) return;
          set({
            authChecked: true,
            authEpoch: nextEpoch,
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
      if (get().authEpoch === startEpoch) {
        set({ authChecked: true });
      }
    }
  },

  applyAuthSuccess: (payload) => {
    const prevOwnerId = resolveOwnerId(get().user);
    const ownerId = payload.user.id;
    const nextEpoch = get().authEpoch + 1;

    // 先同步递增 authEpoch 并广播认证边界切换，立即中止工作台一切在途 SSE 流
    notifyAuthBoundaryChange(prevOwnerId, ownerId, nextEpoch);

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
      authEpoch: nextEpoch,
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
      if (get().authEpoch !== nextEpoch || get().user?.id !== ownerId) return;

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

  setQuota: (quota, guard) => {
    if (!matchesOwnerWriteGuard(get(), guard)) return;
    set({ quota });
  },

  logout: async () => {
    const prevOwnerId = resolveOwnerId(get().user);
    const nextEpoch = get().authEpoch + 1;

    // 立即同步推进代次、广播中止在途流并清空上一登录用户内存隐私态
    notifyAuthBoundaryChange(prevOwnerId, GUEST_OWNER_ID, nextEpoch);
    set({
      authEpoch: nextEpoch,
      user: null,
      quota: null,
      profiles: DEFAULT_FAMILY_PROFILES,
      activeProfileId: DEFAULT_FAMILY_PROFILES[1].id,
      history: [],
      mealLogs: [],
      reportCache: {},
      chatCache: {},
      syncNotice: null,
    });

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // ignore network error
    }

    if (get().authEpoch !== nextEpoch) return;
    const guestBundle = await loadScopedLocalBundle(GUEST_OWNER_ID);
    if (get().authEpoch !== nextEpoch) return;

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

  upsertProfile: async (rawProfile) => {
    const startEpoch = get().authEpoch;
    const ownerId = resolveOwnerId(get().user);
    const current = get().profiles;
    const sanitized = sanitizeProfileForSync(rawProfile);
    const exists = current.some((p) => p.id === sanitized.id);
    if (!exists && current.length >= MAX_PROFILES_PER_ACCOUNT) {
      set({
        syncNotice: `最多支持保存 ${MAX_PROFILES_PER_ACCOUNT} 个健康档案，请先删除闲置档案后再新建。`,
      });
      return;
    }

    const seq = ++profileMutationSeq;
    const next = exists
      ? current.map((p) => (p.id === sanitized.id ? sanitized : p))
      : [...current, sanitized];
    set({ profiles: next });
    await saveProfileToDb(sanitized, ownerId);

    if (get().user && get().authEpoch === startEpoch) {
      const task = profileSyncQueue.then(async () => {
        if (
          get().authEpoch !== startEpoch ||
          resolveOwnerId(get().user) !== ownerId
        ) {
          return;
        }
        try {
          const res = await fetch('/api/profiles', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(sanitized),
          });
          if (
            get().authEpoch !== startEpoch ||
            resolveOwnerId(get().user) !== ownerId
          ) {
            return;
          }
          if (res.ok) {
            const data = (await res.json()) as { profiles?: FamilyProfile[] };
            if (
              get().authEpoch !== startEpoch ||
              resolveOwnerId(get().user) !== ownerId
            ) {
              return;
            }
            // 仅最后一次编辑的响应允许回写 store，彻底杜绝并发快速点击时旧响应覆写新状态
            if (seq === profileMutationSeq) {
              if (data.profiles && data.profiles.length > 0) {
                void replaceProfilesInDb(ownerId, data.profiles);
                set({ profiles: data.profiles, syncNotice: null });
              } else {
                set({ syncNotice: null });
              }
            }
          } else if (seq === profileMutationSeq) {
            set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
          }
        } catch {
          // 离线时已保存在当前账号专属本地 IndexedDB
          if (
            seq === profileMutationSeq &&
            get().authEpoch === startEpoch &&
            resolveOwnerId(get().user) === ownerId
          ) {
            set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
          }
        }
      });
      profileSyncQueue = task.catch(() => {});
      await task;
    }
  },

  removeProfile: async (id) => {
    const current = get().profiles;
    if (current.length <= 1) return;
    const startEpoch = get().authEpoch;
    const ownerId = resolveOwnerId(get().user);
    const seq = ++profileMutationSeq;

    const next = current.filter((p) => p.id !== id);
    const nextActive =
      get().activeProfileId === id ? next[0].id : get().activeProfileId;
    set({ profiles: next, activeProfileId: nextActive });
    await deleteProfileFromDb(id, ownerId);

    if (get().user && get().authEpoch === startEpoch) {
      const task = profileSyncQueue.then(async () => {
        if (
          get().authEpoch !== startEpoch ||
          resolveOwnerId(get().user) !== ownerId
        ) {
          return;
        }
        try {
          const res = await fetch(`/api/profiles/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            credentials: 'same-origin',
          });
          if (
            get().authEpoch !== startEpoch ||
            resolveOwnerId(get().user) !== ownerId
          ) {
            return;
          }
          if (res.ok) {
            const data = (await res.json()) as { profiles?: FamilyProfile[] };
            if (
              get().authEpoch !== startEpoch ||
              resolveOwnerId(get().user) !== ownerId
            ) {
              return;
            }
            if (seq === profileMutationSeq) {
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
            }
          } else if (seq === profileMutationSeq) {
            set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
          }
        } catch {
          if (
            seq === profileMutationSeq &&
            get().authEpoch === startEpoch &&
            resolveOwnerId(get().user) === ownerId
          ) {
            set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
          }
        }
      });
      profileSyncQueue = task.catch(() => {});
      await task;
    }
  },

  addMedicationToProfile: async (profileId, med) => {
    const target = get().profiles.find((p) => p.id === profileId);
    if (!target) return;
    if (target.medications.length >= MAX_PROFILE_MEDICATIONS) return;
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
    if (
      !matchesOwnerWriteGuard(get(), {
        expectedOwnerId: options?.expectedOwnerId,
        expectedAuthEpoch: options?.expectedAuthEpoch,
      })
    ) {
      return;
    }
    const startEpoch = get().authEpoch;
    const ownerId = resolveOwnerId(get().user);
    await saveHistoryToDb(record, ownerId);
    if (get().authEpoch !== startEpoch || resolveOwnerId(get().user) !== ownerId) {
      return;
    }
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
        if (
          get().authEpoch !== startEpoch ||
          resolveOwnerId(get().user) !== ownerId
        ) {
          return;
        }
        if (res.ok) {
          set({ syncNotice: null });
        } else {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      } catch {
        if (
          get().authEpoch === startEpoch &&
          resolveOwnerId(get().user) === ownerId
        ) {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      }
    }
  },

  syncMealLogs: async () => {
    const user = get().user;
    if (!user) return;
    const startEpoch = get().authEpoch;
    const ownerId = user.id;
    try {
      const res = await fetch('/api/meal-logs', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (get().authEpoch !== startEpoch || get().user?.id !== ownerId) return;
      if (!res.ok) {
        set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        return;
      }
      const data = (await res.json()) as { mealLogs?: DailyMealLogEntry[] };
      // 防止并发退出/切号导致写入错误账号状态
      if (get().authEpoch !== startEpoch || get().user?.id !== ownerId) return;
      if (!data.mealLogs) {
        set({ syncNotice: null });
        return;
      }

      const scopedLocalLogs = await loadMealLogsFromDb(ownerId);
      if (get().authEpoch !== startEpoch || get().user?.id !== ownerId) return;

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
          if (local.source === 'cloud') {
            // 曾同步到云端但现已不在云端返回的记录，说明已在其他设备删除，同步清理本地防止复活
            void deleteMealLogFromDb(local.id, ownerId);
          } else {
            // 仅保留离线尚未上传的本地记录
            merged.push(local);
          }
        }
      }
      merged.sort((a, b) => b.createdAt - a.createdAt);
      set({ mealLogs: merged.slice(0, 120), syncNotice: null });
    } catch {
      if (get().authEpoch === startEpoch && get().user?.id === ownerId) {
        set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
      }
    }
  },

  addMealLog: async (entry) => {
    const startEpoch = get().authEpoch;
    const ownerId = resolveOwnerId(get().user);
    await saveMealLogToDb(entry, ownerId);
    if (get().authEpoch !== startEpoch || resolveOwnerId(get().user) !== ownerId) {
      return;
    }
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
        if (
          get().authEpoch !== startEpoch ||
          resolveOwnerId(get().user) !== ownerId
        ) {
          return;
        }
        if (res.ok) {
          const syncedEntry: DailyMealLogEntry = { ...entry, source: 'cloud' };
          void saveMealLogToDb(syncedEntry, ownerId);
          set((state) => ({
            mealLogs: state.mealLogs.map((l) =>
              l.id === entry.id ? syncedEntry : l
            ),
            syncNotice: null,
          }));
        } else {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      } catch {
        // 离线时已保存在当前账号专属本地 IndexedDB
        if (
          get().authEpoch === startEpoch &&
          resolveOwnerId(get().user) === ownerId
        ) {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      }
    }
  },

  removeMealLog: async (id) => {
    const startEpoch = get().authEpoch;
    const ownerId = resolveOwnerId(get().user);
    await deleteMealLogFromDb(id, ownerId);
    if (get().authEpoch !== startEpoch || resolveOwnerId(get().user) !== ownerId) {
      return;
    }
    set((state) => ({
      mealLogs: state.mealLogs.filter((l) => l.id !== id),
    }));

    if (get().user) {
      try {
        const res = await fetch(`/api/meal-logs/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
        });
        if (
          get().authEpoch !== startEpoch ||
          resolveOwnerId(get().user) !== ownerId
        ) {
          return;
        }
        if (res.ok) {
          set({ syncNotice: null });
        } else {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      } catch {
        if (
          get().authEpoch === startEpoch &&
          resolveOwnerId(get().user) === ownerId
        ) {
          set({ syncNotice: CLOUD_SYNC_FAILED_NOTICE });
        }
      }
    }
  },

  setCachedReport: (key, entry, guard) => {
    if (!matchesOwnerWriteGuard(get(), guard)) return;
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

  deleteCachedReport: (key, guard) => {
    if (!matchesOwnerWriteGuard(get(), guard)) return;
    const ownerId = resolveOwnerId(get().user);
    void deleteReportCacheFromDb(key, ownerId);
    set((state) => {
      const next = { ...state.reportCache };
      delete next[key];
      return { reportCache: next };
    });
  },

  setCachedChat: (key, messages, guard) => {
    if (!matchesOwnerWriteGuard(get(), guard)) return;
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
