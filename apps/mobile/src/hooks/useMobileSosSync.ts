import { useCallback, useEffect, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import { IncidentDto } from '@resqnet/shared-types';
import { mobileEnv } from '@/lib/env';
import { MobileApiError, mobileApiRequest } from '@/lib/mobile-api';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';
import { useMobileOfflineStore } from '@/stores/mobile-offline.store';

export function useMobileSosSync() {
  const user = useMobileAuthStore((s) => s.user);
  const accessToken = useMobileAuthStore((s) => s.accessToken);
  const drafts = useMobileOfflineStore((s) => s.drafts);
  const { markSyncing, markSyncFailed, removeDraft } = useMobileOfflineStore();
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const syncingRef = useRef(false);

  const syncPendingDrafts = useCallback(async () => {
    if (!user || !accessToken || syncingRef.current) return;

    const net = await NetInfo.fetch();
    const reachable = Boolean(net.isConnected && net.isInternetReachable !== false);
    setIsOnline(reachable);
    if (!reachable) return;

    const queue = useMobileOfflineStore
      .getState()
      .drafts.filter(
        (d) => d.syncStatus === 'PENDING_SYNC' || d.syncStatus === 'SYNC_FAILED',
      );
    if (queue.length === 0) return;

    syncingRef.current = true;
    try {
      for (const draft of queue) {
        markSyncing(draft.idempotencyKey);
        try {
          const created = await mobileApiRequest<IncidentDto>('/incidents', {
            method: 'POST',
            body: JSON.stringify(draft.payload),
          });

          if (draft.photoUri) {
            const form = new FormData();
            form.append('file', {
              uri: draft.photoUri,
              name: 'sos-evidence.jpg',
              type: 'image/jpeg',
            } as unknown as Blob);
            await fetch(`${mobileEnv.apiBaseUrl}/incidents/${created.id}/attachments`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'X-Client-Type': 'mobile',
              },
              body: form,
            }).catch(() => undefined);
          }

          removeDraft(draft.idempotencyKey);
          void queryClient.invalidateQueries({ queryKey: ['mobile', 'incidents'] });
        } catch (err) {
          const message =
            err instanceof MobileApiError
              ? err.message
              : 'Connection interrupted; will retry automatically.';
          markSyncFailed(draft.idempotencyKey, message);
        }
      }
    } finally {
      syncingRef.current = false;
    }
  }, [accessToken, markSyncFailed, markSyncing, queryClient, removeDraft, user]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online) {
        void syncPendingDrafts();
      }
    });
    return () => unsubscribe();
  }, [syncPendingDrafts]);

  useEffect(() => {
    if (isOnline && drafts.some((d) => d.syncStatus === 'PENDING_SYNC')) {
      void syncPendingDrafts();
    }
  }, [drafts, isOnline, syncPendingDrafts]);

  return { isOnline, syncPendingDrafts };
}
