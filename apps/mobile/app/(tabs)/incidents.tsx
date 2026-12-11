import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { CloudOff, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react-native';
import { IncidentDto, PaginationMeta } from '@resqnet/shared-types';
import { CATEGORY_LABELS, PRIORITY_META } from '@resqnet/ui';
import { mobileApiRequest } from '@/lib/mobile-api';
import { useMobileSosSync } from '@/hooks/useMobileSosSync';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';
import { useMobileOfflineStore } from '@/stores/mobile-offline.store';

export default function MobileIncidentsScreen() {
  const router = useRouter();
  const user = useMobileAuthStore((s) => s.user);
  const accessToken = useMobileAuthStore((s) => s.accessToken);
  const { drafts, cachedIncidents, setCachedIncidents, removeDraft } =
    useMobileOfflineStore();
  const { isOnline, syncPendingDrafts } = useMobileSosSync();

  const myQuery = useQuery({
    queryKey: ['mobile', 'incidents', 'list', user?.id],
    queryFn: async () => {
      const res = await mobileApiRequest<{
        items: IncidentDto[];
        pagination: PaginationMeta;
      }>('/incidents/my?limit=25');
      setCachedIncidents(res.items);
      return res.items;
    },
    enabled: Boolean(user && accessToken && isOnline),
  });

  const serverIncidents = myQuery.data ?? cachedIncidents;

  return (
    <ScrollView
      className="flex-1 bg-surface-secondary"
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }}
    >
      <View className="flex-row items-center justify-between">
        <View>
          <Text className="text-lg font-bold text-ink-primary">My SOS Reports</Text>
          <Text className="text-xs text-ink-secondary">
            {isOnline ? 'Connected to ResQNet' : 'Offline — showing cached history'}
          </Text>
        </View>
        <Pressable
          onPress={() => router.push(user ? '/sos-new' : '/login')}
          className="flex-row items-center gap-1.5 rounded-xl bg-emergency px-3.5 py-2.5"
        >
          <Plus color="#FFFFFF" size={16} />
          <Text className="text-xs font-bold text-white">New SOS</Text>
        </Pressable>
      </View>

      {/* Local Offline Drafts (Explicitly NOT server-confirmed) */}
      {drafts.length > 0 && (
        <View className="rounded-2xl border border-yellow-300 bg-yellow-50 p-4 gap-3">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <CloudOff color="#A16207" size={16} />
              <Text className="text-xs font-bold text-yellow-900">
                Saved Locally — Not Confirmed by Server
              </Text>
            </View>
            {user && isOnline && (
              <Pressable
                onPress={() => void syncPendingDrafts()}
                className="flex-row items-center gap-1 rounded-lg border border-yellow-400 bg-white px-2.5 py-1"
              >
                <RefreshCw color="#A16207" size={12} />
                <Text className="text-[11px] font-bold text-yellow-900">Retry</Text>
              </Pressable>
            )}
          </View>

          {drafts.map((draft) => (
            <View
              key={draft.idempotencyKey}
              className="flex-row items-center justify-between rounded-xl border border-yellow-200 bg-white p-3"
            >
              <View className="flex-1 pr-2">
                <Text className="text-xs font-bold text-ink-primary">
                  [{draft.syncStatus}] {CATEGORY_LABELS[draft.payload.category]}
                </Text>
                <Text className="text-xs text-ink-secondary" numberOfLines={1}>
                  {draft.payload.description}
                </Text>
                {draft.lastError && (
                  <Text className="mt-0.5 text-[11px] text-priority-critical">
                    {draft.lastError}
                  </Text>
                )}
              </View>
              <Pressable onPress={() => removeDraft(draft.idempotencyKey)}>
                <Trash2 color="#667085" size={16} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {/* Server-Confirmed Incidents */}
      <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-3">
        <View className="flex-row items-center gap-2">
          <ShieldCheck color="#16A34A" size={18} />
          <Text className="text-sm font-bold text-ink-primary">
            Server-Confirmed Incidents
          </Text>
        </View>

        {!user ? (
          <Pressable
            onPress={() => router.push('/login')}
            className="rounded-xl bg-emergency py-3 items-center"
          >
            <Text className="text-xs font-bold text-white">Sign In to View SOS History</Text>
          </Pressable>
        ) : serverIncidents.length === 0 ? (
          <Text className="text-xs text-ink-secondary">
            No confirmed SOS incidents found.
          </Text>
        ) : (
          serverIncidents.map((inc) => (
            <Pressable
              key={inc.id}
              onPress={() => router.push(`/incident/${inc.id}`)}
              className="rounded-xl border border-slate-200 p-3.5 gap-1"
            >
              <View className="flex-row items-center justify-between">
                <Text className="text-xs font-bold text-emergency-dark">
                  {inc.referenceCode}
                </Text>
                <View
                  style={{ backgroundColor: PRIORITY_META[inc.priority].bgHex }}
                  className="rounded-full px-2.5 py-0.5"
                >
                  <Text
                    style={{ color: PRIORITY_META[inc.priority].textHex }}
                    className="text-[10px] font-bold"
                  >
                    {PRIORITY_META[inc.priority].label}
                  </Text>
                </View>
              </View>
              <Text className="text-sm font-semibold text-ink-primary">
                {inc.title ?? CATEGORY_LABELS[inc.category]}
              </Text>
              <Text className="text-[11px] text-ink-secondary">
                Status: {inc.status} • {new Date(inc.createdAt).toLocaleString()}
              </Text>
            </Pressable>
          ))
        )}
      </View>
    </ScrollView>
  );
}
