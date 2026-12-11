import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { IncidentDto } from '@resqnet/shared-types';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { useOfflineSosStore } from '@/stores/offline-sos.store';

export function useSosSync() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const drafts = useOfflineSosStore((s) => s.drafts);
  const { markSyncing, markSyncFailed, removeDraft } = useOfflineSosStore();
  const syncingRef = useRef(false);

  const syncPendingDrafts = useCallback(async () => {
    if (!user || syncingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const pending = useOfflineSosStore
      .getState()
      .drafts.filter(
        (d) => d.syncStatus === 'PENDING_SYNC' || d.syncStatus === 'SYNC_FAILED',
      );

    if (pending.length === 0) return;

    syncingRef.current = true;
    try {
      for (const draft of pending) {
        markSyncing(draft.idempotencyKey);
        try {
          await apiRequest<IncidentDto>('/incidents', {
            method: 'POST',
            body: JSON.stringify(draft.payload),
          });
          removeDraft(draft.idempotencyKey);
          void queryClient.invalidateQueries({ queryKey: ['incidents'] });
        } catch (err) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : 'Network unavailable; will retry automatically.';
          markSyncFailed(draft.idempotencyKey, msg);
        }
      }
    } finally {
      syncingRef.current = false;
    }
  }, [markSyncFailed, markSyncing, queryClient, removeDraft, user]);

  useEffect(() => {
    void syncPendingDrafts();
  }, [syncPendingDrafts, drafts.length]);

  useEffect(() => {
    const onOnline = () => {
      void syncPendingDrafts();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [syncPendingDrafts]);

  return { syncPendingDrafts };
}
