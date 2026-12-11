import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, MapPin } from 'lucide-react-native';
import { IncidentDto, IncidentStatus } from '@resqnet/shared-types';
import { CATEGORY_LABELS, PRIORITY_META } from '@resqnet/ui';
import { mobileApiRequest } from '@/lib/mobile-api';

export default function MobileIncidentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [cancelReason, setCancelReason] = useState('');

  const query = useQuery({
    queryKey: ['mobile', 'incident', id],
    queryFn: () => mobileApiRequest<IncidentDto>(`/incidents/${id}`),
    enabled: Boolean(id),
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      mobileApiRequest(`/incidents/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      }),
    onSuccess: () => {
      setCancelReason('');
      void queryClient.invalidateQueries({ queryKey: ['mobile', 'incident', id] });
    },
  });

  if (query.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface-secondary">
        <Text className="text-xs text-ink-secondary">Loading SOS details...</Text>
      </View>
    );
  }

  const inc = query.data;
  if (!inc) {
    return (
      <View className="flex-1 items-center justify-center bg-surface-secondary p-6">
        <Text className="text-sm text-priority-critical">
          Unable to load incident confirmation.
        </Text>
      </View>
    );
  }

  const canCancel = [
    IncidentStatus.OPEN,
    IncidentStatus.VERIFIED,
    IncidentStatus.NEEDS_REVIEW,
  ].includes(inc.status);

  return (
    <ScrollView
      className="flex-1 bg-surface-secondary"
      contentContainerStyle={{ padding: 16, gap: 14 }}
    >
      <View className="flex-row items-center gap-2 rounded-2xl border border-green-200 bg-green-50 p-4">
        <CheckCircle2 color="#16A34A" size={18} />
        <Text className="flex-1 text-xs font-semibold text-green-900">
          Confirmed on ResQNet Server • Reference {inc.referenceCode}
        </Text>
      </View>

      <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-base font-bold text-ink-primary">
            {CATEGORY_LABELS[inc.category]}
          </Text>
          <View
            style={{ backgroundColor: PRIORITY_META[inc.priority].bgHex }}
            className="rounded-full px-3 py-1"
          >
            <Text
              style={{ color: PRIORITY_META[inc.priority].textHex }}
              className="text-xs font-bold"
            >
              {PRIORITY_META[inc.priority].label} ({Math.round(inc.calculatedPriorityScore)})
            </Text>
          </View>
        </View>

        <Text className="text-xs leading-relaxed text-ink-primary">{inc.description}</Text>

        <View className="flex-row items-center gap-2 rounded-xl bg-surface-secondary p-3">
          <MapPin color="#E53935" size={15} />
          <Text className="text-xs text-ink-secondary">
            Status: {inc.status} •{' '}
            {inc.location
              ? `${inc.location.latitude}, ${inc.location.longitude}`
              : 'Location unset'}
          </Text>
        </View>

        {inc.activeAssignment && (
          <View className="rounded-xl border border-blue-200 bg-blue-50 p-3">
            <Text className="text-xs font-semibold text-blue-900">
              Assigned Volunteer: {inc.activeAssignment.volunteerName} (
              {inc.activeAssignment.status})
            </Text>
          </View>
        )}
      </View>

      {canCancel && (
        <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-2.5">
          <Text className="text-xs font-bold text-ink-primary">Cancel SOS Request</Text>
          <TextInput
            placeholder="Reason for cancellation (min 3 chars)"
            value={cancelReason}
            onChangeText={setCancelReason}
            className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
          />
          <Pressable
            disabled={cancelReason.trim().length < 3 || cancelMutation.isPending}
            onPress={() => cancelMutation.mutate()}
            className="items-center rounded-xl bg-priority-critical py-2.5"
          >
            <Text className="text-xs font-bold text-white">Cancel SOS</Text>
          </Pressable>
        </View>
      )}

      <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-2">
        <View className="flex-row items-center gap-2">
          <Clock color="#E53935" size={16} />
          <Text className="text-sm font-bold text-ink-primary">Status Timeline</Text>
        </View>
        {inc.updates?.map((u) => (
          <View key={u.id} className="border-l-2 border-emergency pl-3 py-1">
            <Text className="text-xs font-semibold text-ink-primary">
              {u.newStatus ?? 'Update'}
            </Text>
            {u.note && <Text className="text-xs text-ink-secondary">{u.note}</Text>}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
