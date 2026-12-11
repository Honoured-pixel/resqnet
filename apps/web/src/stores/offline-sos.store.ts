import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CreateSosIncidentInput } from '@resqnet/validation';

export type OfflineDraftSyncStatus =
  | 'DRAFT'
  | 'PENDING_SYNC'
  | 'SYNCING'
  | 'SYNC_FAILED';

export interface OfflineSosDraft {
  idempotencyKey: string;
  payload: CreateSosIncidentInput;
  syncStatus: OfflineDraftSyncStatus;
  savedAt: string;
  lastError: string | null;
  attempts: number;
}

interface OfflineSosState {
  drafts: OfflineSosDraft[];
  upsertDraft: (
    payload: CreateSosIncidentInput,
    syncStatus: OfflineDraftSyncStatus,
    lastError?: string | null,
  ) => void;
  markSyncing: (idempotencyKey: string) => void;
  markSyncFailed: (idempotencyKey: string, errorMessage: string) => void;
  removeDraft: (idempotencyKey: string) => void;
}

export const useOfflineSosStore = create<OfflineSosState>()(
  persist(
    (set) => ({
      drafts: [],
      upsertDraft: (payload, syncStatus, lastError = null) =>
        set((state) => {
          const existingIdx = state.drafts.findIndex(
            (d) => d.idempotencyKey === payload.idempotencyKey,
          );
          const nextEntry: OfflineSosDraft = {
            idempotencyKey: payload.idempotencyKey,
            payload,
            syncStatus,
            savedAt: new Date().toISOString(),
            lastError,
            attempts: existingIdx >= 0 ? (state.drafts[existingIdx]?.attempts ?? 0) : 0,
          };
          if (existingIdx >= 0) {
            const copy = [...state.drafts];
            copy[existingIdx] = nextEntry;
            return { drafts: copy };
          }
          return { drafts: [nextEntry, ...state.drafts] };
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
    }),
    {
      name: 'resqnet_sos_drafts_v1',
    },
  ),
);
