'use client';

import { create } from 'zustand';
import { DEFAULT_FAMILY_PROFILES } from '@/data/knowledge-base';
import {
  deleteProfileFromDb,
  ensureSeedProfiles,
  loadHistoryFromDb,
  saveHistoryToDb,
  saveProfileToDb,
} from '@/lib/db';
import type {
  ActiveMedication,
  FamilyProfile,
  LocalHistoryRecord,
  ScanMode,
} from '@/types/medilens';

interface MediLensState {
  initialized: boolean;
  elderlyMode: boolean;
  profiles: FamilyProfile[];
  activeProfileId: string;
  activeMode: ScanMode;
  history: LocalHistoryRecord[];
  byokBaseUrl: string;
  byokApiKey: string;

  hydrate: () => Promise<void>;
  toggleElderlyMode: () => void;
  setActiveProfileId: (id: string) => void;
  setActiveMode: (mode: ScanMode) => void;
  upsertProfile: (profile: FamilyProfile) => Promise<void>;
  removeProfile: (id: string) => Promise<void>;
  addMedicationToProfile: (profileId: string, med: ActiveMedication) => Promise<void>;
  removeMedicationFromProfile: (profileId: string, medId: string) => Promise<void>;
  recordHistory: (record: LocalHistoryRecord) => Promise<void>;
  setByokConfig: (baseUrl: string, apiKey: string) => void;
}

export const useMediLensStore = create<MediLensState>((set, get) => ({
  initialized: false,
  elderlyMode: false,
  profiles: DEFAULT_FAMILY_PROFILES,
  activeProfileId: DEFAULT_FAMILY_PROFILES[1].id, // 默认聚焦「慢病爷爷」第一时间展现食药联动杀手锏
  activeMode: 'food',
  history: [],
  byokBaseUrl: '',
  byokApiKey: '',

  hydrate: async () => {
    if (get().initialized) return;
    const [profiles, history] = await Promise.all([
      ensureSeedProfiles(),
      loadHistoryFromDb(),
    ]);
    set({
      initialized: true,
      profiles: profiles.length > 0 ? profiles : DEFAULT_FAMILY_PROFILES,
      history,
    });
  },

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
  },

  removeProfile: async (id) => {
    const current = get().profiles;
    if (current.length <= 1) return;
    await deleteProfileFromDb(id);
    const next = current.filter((p) => p.id !== id);
    const nextActive =
      get().activeProfileId === id ? next[0].id : get().activeProfileId;
    set({ profiles: next, activeProfileId: nextActive });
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
      12
    );
    set({ history: next });
  },

  setByokConfig: (baseUrl, apiKey) => set({ byokBaseUrl: baseUrl, byokApiKey: apiKey }),
}));
