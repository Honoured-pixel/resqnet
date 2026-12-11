import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { IncidentDto, SkillDto } from '@resqnet/shared-types';
import { CreateSosIncidentInput } from '@resqnet/validation';

export type MobileDraftSyncStatus =
  | 'DRAFT'
  | 'PENDING_SYNC'
  | 'SYNCING'
  | 'SYNC_FAILED';

export interface MobileOfflineSosDraft {
  idempotencyKey: string;
  payload: CreateSosIncidentInput;
  photoUri?: string | null;
  syncStatus: MobileDraftSyncStatus;
  savedAt: string;
  lastError: string | null;
  attempts: number;
}

interface MobileOfflineState {
  drafts: MobileOfflineSosDraft[];
  cachedIncidents: IncidentDto[];
  cachedSkills: SkillDto[];
  lastCacheSyncedAt: string | null;
  upsertDraft: (
    payload: CreateSosIncidentInput,
    syncStatus: MobileDraftSyncStatus,
    options?: { photoUri?: string | null; lastError?: string | null },
  ) => void;
  markSyncing: (idempotencyKey: string) => void;
  markSyncFailed: (idempotencyKey: string, errorMessage: string) => void;
  removeDraft: (idempotencyKey: string) => void;
  setCachedIncidents: (incidents: IncidentDto[]) => void;
  setCachedSkills: (skills: SkillDto[]) => void;
}

export const useMobileOfflineStore = create<MobileOfflineState>()(
  persist(
    (set) => ({
      drafts: [],
      cachedIncidents: [],
      cachedSkills: [],
      lastCacheSyncedAt: null,
      upsertDraft: (payload, syncStatus, options) =>
        set((state) => {
          const idx = state.drafts.findIndex(
            (d) => d.idempotencyKey === payload.idempotencyKey,
          );
          const entry: MobileOfflineSosDraft = {
            idempotencyKey: payload.idempotencyKey,
            payload,
            photoUri: options?.photoUri ?? (idx >= 0 ? state.drafts[idx]?.photoUri : null),
            syncStatus,
            savedAt: new Date().toISOString(),
            lastError: options?.lastError ?? null,
            attempts: idx >= 0 ? (state.drafts[idx]?.attempts ?? 0) : 0,
          };
          if (idx >= 0) {
            const next = [...state.drafts];
            next[idx] = entry;
            return { drafts: next };
          }
          return { drafts: [entry, ...state.drafts] };
        }),
      markSyncing: (idempotencyKey) =>
        set((state) => ({
          drafts: state.drafts.map((d) =>
            d.idempotencyKey === idempotencyKey
              ? { ...d, syncStatus: 'SYNCING', attempts: d.attempts + 1 }
              : d,
          ),
        })),
      markSyncFailed: (idempotencyKey, errorMessage) =>
        set((state) => ({
          drafts: state.drafts.map((d) =>
            d.idempotencyKey === idempotencyKey
              ? { ...d, syncStatus: 'SYNC_FAILED', lastError: errorMessage }
              : d,
          ),
        })),
      removeDraft: (idempotencyKey) =>
        set((state) => ({
          drafts: state.drafts.filter((d) => d.idempotencyKey !== idempotencyKey),
        })),
      setCachedIncidents: (cachedIncidents) =>
        set({
          cachedIncidents,
          lastCacheSyncedAt: new Date().toISOString(),
        }),
      setCachedSkills: (cachedSkills) => set({ cachedSkills }),
    }),
    {
      name: 'resqnet_mobile_offline_v1',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
