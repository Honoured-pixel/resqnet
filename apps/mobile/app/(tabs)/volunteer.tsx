import { useState } from 'react';
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  LocateFixed,
  Navigation,
  ShieldCheck,
  XCircle,
} from 'lucide-react-native';
import {
  AssignmentDto,
  AssignmentStatus,
  RoleCode,
  VolunteerAvailability,
  VolunteerProfileDetailDto,
} from '@resqnet/shared-types';
import { CATEGORY_LABELS, PRIORITY_META } from '@resqnet/ui';
import { MobileApiError, mobileApiRequest } from '@/lib/mobile-api';
import { requestAndCaptureLocation } from '@/services/location.service';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';

export default function MobileVolunteerScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useMobileAuthStore((s) => s.user);
  const accessToken = useMobileAuthStore((s) => s.accessToken);

  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [declineId, setDeclineId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [safetyId, setSafetyId] = useState<string | null>(null);
  const [safetyNote, setSafetyNote] = useState('');

  const isVolunteer = Boolean(
    user?.roles.includes(RoleCode.VOLUNTEER) ||
      user?.roles.includes(RoleCode.ADMINISTRATOR),
  );

  const profileQuery = useQuery({
    queryKey: ['mobile', 'volunteer', 'me'],
    queryFn: () => mobileApiRequest<VolunteerProfileDetailDto>('/volunteers/me'),
    enabled: Boolean(isVolunteer && accessToken),
  });

  const assignmentsQuery = useQuery({
    queryKey: ['mobile', 'volunteer', 'assignments'],
    queryFn: () => mobileApiRequest<AssignmentDto[]>('/assignments/my'),
    enabled: Boolean(isVolunteer && accessToken),
  });

  const availabilityMutation = useMutation({
    mutationFn: (payload: {
      availability: VolunteerAvailability;
      locationSharingConsent?: boolean;
    }) =>
      mobileApiRequest('/volunteers/me/availability', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setBanner('Availability updated.');
      void queryClient.invalidateQueries({ queryKey: ['mobile', 'volunteer'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof MobileApiError ? err.message : 'Update failed.');
    },
  });

  const respondMutation = useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: 'ACCEPT' | 'DECLINE';
      reason?: string;
    }) =>
      mobileApiRequest(`/assignments/${id}/respond`, {
        method: 'PATCH',
        body: JSON.stringify({ action, reason }),
      }),
    onSuccess: () => {
      setDeclineId(null);
      setDeclineReason('');
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['mobile', 'volunteer'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof MobileApiError ? err.message : 'Response failed.');
    },
  });

  const progressMutation = useMutation({
    mutationFn: ({
      id,
      status,
      safetyConcernNote,
    }: {
      id: string;
      status: 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED' | 'FAILED';
      safetyConcernNote?: string;
    }) =>
      mobileApiRequest(`/assignments/${id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ status, safetyConcernNote }),
      }),
    onSuccess: () => {
      setSafetyId(null);
      setSafetyNote('');
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['mobile', 'volunteer'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof MobileApiError ? err.message : 'Progress update failed.');
    },
  });

  const handleSendGps = async () => {
    setErrorMsg(null);
    const loc = await requestAndCaptureLocation();
    if (!loc.coordinates) {
      setErrorMsg(loc.error ?? 'Unable to acquire GPS.');
      return;
    }
    try {
      await mobileApiRequest('/volunteers/me/location', {
        method: 'POST',
        body: JSON.stringify({
          latitude: loc.coordinates.latitude,
          longitude: loc.coordinates.longitude,
          accuracyMeters: loc.coordinates.accuracyMeters ?? undefined,
        }),
      });
      setBanner('Duty GPS location updated for coordinators.');
    } catch (err) {
      setErrorMsg(err instanceof MobileApiError ? err.message : 'GPS update failed.');
    }
  };

  if (!user) {
    return (
      <View className="flex-1 items-center justify-center bg-surface-secondary p-6 gap-4">
        <Text className="text-center text-sm text-ink-secondary">
          Sign in with a volunteer account to receive assignments and update duty status.
        </Text>
        <Pressable
          onPress={() => router.push('/login')}
          className="rounded-xl bg-emergency px-6 py-3"
        >
          <Text className="text-xs font-bold text-white">Sign In</Text>
        </Pressable>
      </View>
    );
  }

  if (!isVolunteer) {
    return (
      <View className="flex-1 items-center justify-center bg-surface-secondary p-6">
        <Text className="text-center text-sm text-ink-secondary">
          Your account holds Citizen permissions only. Register as a Volunteer or ask an
          administrator to grant volunteer access.
        </Text>
      </View>
    );
  }

  const profile = profileQuery.data;
  const assignments = assignmentsQuery.data ?? [];

  return (
    <ScrollView
      className="flex-1 bg-surface-secondary"
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }}
    >
      {banner && (
        <View className="rounded-xl border border-green-200 bg-green-50 p-3">
          <Text className="text-xs font-semibold text-green-900">{banner}</Text>
        </View>
      )}
      {errorMsg && (
        <View className="rounded-xl border border-red-200 bg-emergency-soft p-3">
          <Text className="text-xs font-semibold text-emergency-dark">{errorMsg}</Text>
        </View>
      )}

      {profile && (
        <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <ShieldCheck color="#E53935" size={18} />
              <Text className="text-sm font-bold text-ink-primary">
                Volunteer Status
              </Text>
            </View>
            <View className="rounded-full bg-emergency-soft px-3 py-1">
              <Text className="text-[11px] font-bold text-emergency-dark">
                {profile.verificationStatus}
              </Text>
            </View>
          </View>

          <View className="flex-row flex-wrap gap-2">
            {Object.values(VolunteerAvailability).map((avail) => {
              const active = profile.availability === avail;
              return (
                <Pressable
                  key={avail}
                  onPress={() => availabilityMutation.mutate({ availability: avail })}
                  className={`rounded-xl border px-3 py-2 ${
                    active
                      ? 'border-emergency bg-emergency'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      active ? 'text-white' : 'text-ink-primary'
                    }`}
                  >
                    {avail}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View className="flex-row items-center justify-between border-t border-slate-100 pt-3">
            <Text className="flex-1 pr-3 text-xs font-medium text-ink-primary">
              Share GPS location while on duty
            </Text>
            <Switch
              value={profile.locationSharingConsent}
              trackColor={{ false: '#CBD5E1', true: '#E53935' }}
              onValueChange={(val) =>
                availabilityMutation.mutate({
                  availability: profile.availability,
                  locationSharingConsent: val,
                })
              }
            />
          </View>

          <Pressable
            onPress={() => void handleSendGps()}
            className="flex-row items-center justify-center gap-2 rounded-xl border border-red-200 bg-emergency-soft py-2.5"
          >
            <LocateFixed color="#C62828" size={16} />
            <Text className="text-xs font-bold text-emergency-dark">
              Transmit Live Duty GPS
            </Text>
          </Pressable>
        </View>
      )}

      {/* Assignments */}
      <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-3">
        <Text className="text-sm font-bold text-ink-primary">
          My Assignments ({assignments.length})
        </Text>

        {assignments.length === 0 ? (
          <Text className="text-xs text-ink-secondary">
            No active or past assignments yet.
          </Text>
        ) : (
          assignments.map((asgn) => (
            <View
              key={asgn.id}
              className="rounded-xl border border-slate-200 p-3.5 gap-2.5"
            >
              <View className="flex-row items-center justify-between">
                <Text className="text-xs font-bold text-emergency-dark">
                  {asgn.incident.referenceCode} • {asgn.status}
                </Text>
                <View
                  style={{ backgroundColor: PRIORITY_META[asgn.incident.priority].bgHex }}
                  className="rounded-full px-2.5 py-0.5"
                >
                  <Text
                    style={{ color: PRIORITY_META[asgn.incident.priority].textHex }}
                    className="text-[10px] font-bold"
                  >
                    {PRIORITY_META[asgn.incident.priority].label}
                  </Text>
                </View>
              </View>

              <Text className="text-sm font-semibold text-ink-primary">
                {CATEGORY_LABELS[asgn.incident.category]}
              </Text>
              <Text className="text-xs text-ink-secondary">
                {asgn.incident.description}
              </Text>
              <Text className="text-[11px] text-ink-secondary">
                Location: {asgn.incident.latitude}, {asgn.incident.longitude} (
                {asgn.incident.isApproximateLocation ? 'Approximate' : 'Exact'})
              </Text>

              {asgn.status === AssignmentStatus.PENDING_ACCEPTANCE && (
                <View className="flex-row gap-2">
                  <Pressable
                    onPress={() =>
                      respondMutation.mutate({ id: asgn.id, action: 'ACCEPT' })
                    }
                    className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-emergency py-2.5"
                  >
                    <CheckCircle2 color="#FFFFFF" size={14} />
                    <Text className="text-xs font-bold text-white">Accept</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setDeclineId(asgn.id)}
                    className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2.5"
                  >
                    <XCircle color="#E53935" size={14} />
                    <Text className="text-xs font-bold text-ink-primary">Decline</Text>
                  </Pressable>
                </View>
              )}

              {asgn.status === AssignmentStatus.ACCEPTED && (
                <Pressable
                  onPress={() =>
                    progressMutation.mutate({ id: asgn.id, status: 'EN_ROUTE' })
                  }
                  className="flex-row items-center justify-center gap-1.5 rounded-xl bg-emergency py-2.5"
                >
                  <Navigation color="#FFFFFF" size={14} />
                  <Text className="text-xs font-bold text-white">Mark En Route</Text>
                </Pressable>
              )}

              {(asgn.status === AssignmentStatus.EN_ROUTE ||
                asgn.status === AssignmentStatus.ON_SCENE) && (
                <View className="flex-row gap-2">
                  <Pressable
                    onPress={() =>
                      progressMutation.mutate({ id: asgn.id, status: 'COMPLETED' })
                    }
                    className="flex-1 items-center rounded-xl bg-status-success py-2.5"
                  >
                    <Text className="text-xs font-bold text-white">Complete</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setSafetyId(asgn.id)}
                    className="flex-1 items-center rounded-xl border border-red-200 bg-emergency-soft py-2.5"
                  >
                    <Text className="text-xs font-bold text-emergency-dark">
                      Safety Concern
                    </Text>
                  </Pressable>
                </View>
              )}

              {declineId === asgn.id && (
                <View className="gap-2 pt-2">
                  <TextInput
                    placeholder="Reason for declining"
                    value={declineReason}
                    onChangeText={setDeclineReason}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <Pressable
                    onPress={() =>
                      respondMutation.mutate({
                        id: asgn.id,
                        action: 'DECLINE',
                        reason: declineReason || 'Unable to respond',
                      })
                    }
                    className="items-center rounded-xl bg-priority-critical py-2"
                  >
                    <Text className="text-xs font-bold text-white">Confirm Decline</Text>
                  </Pressable>
                </View>
              )}

              {safetyId === asgn.id && (
                <View className="gap-2 pt-2">
                  <TextInput
                    placeholder="Describe safety concern (min 5 chars)"
                    value={safetyNote}
                    onChangeText={setSafetyNote}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <Pressable
                    onPress={() =>
                      progressMutation.mutate({
                        id: asgn.id,
                        status: 'FAILED',
                        safetyConcernNote: safetyNote,
                      })
                    }
                    className="items-center rounded-xl bg-priority-critical py-2"
                  >
                    <Text className="text-xs font-bold text-white">
                      Report Safety Concern
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}
