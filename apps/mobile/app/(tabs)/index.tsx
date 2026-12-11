import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  CloudOff,
  Droplets,
  HeartPulse,
  Home,
  LifeBuoy,
  LocateFixed,
  MapPin,
  PhoneCall,
  ShieldAlert,
} from 'lucide-react-native';
import { IncidentCategory, IncidentDto, PaginationMeta } from '@resqnet/shared-types';
import { CATEGORY_LABELS, EMERGENCY_DISCLAIMER, PRIORITY_META } from '@resqnet/ui';
import { mobileEnv } from '@/lib/env';
import { mobileApiRequest } from '@/lib/mobile-api';
import {
  getLocationPermissionStatus,
  MobileCoordinates,
  MobileLocationPermission,
  requestAndCaptureLocation,
} from '@/services/location.service';
import { useMobileSosSync } from '@/hooks/useMobileSosSync';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';
import { useMobileOfflineStore } from '@/stores/mobile-offline.store';

const CATEGORIES: Array<{
  id: IncidentCategory;
  label: string;
  subtitle: string;
  icon: typeof HeartPulse;
}> = [
  {
    id: IncidentCategory.MEDICAL,
    label: CATEGORY_LABELS[IncidentCategory.MEDICAL],
    subtitle: 'Injury or medical crisis',
    icon: HeartPulse,
  },
  {
    id: IncidentCategory.FOOD_AND_WATER,
    label: CATEGORY_LABELS[IncidentCategory.FOOD_AND_WATER],
    subtitle: 'Potable water & rations',
    icon: Droplets,
  },
  {
    id: IncidentCategory.RESCUE,
    label: CATEGORY_LABELS[IncidentCategory.RESCUE],
    subtitle: 'Flood, collapse, trapped',
    icon: LifeBuoy,
  },
  {
    id: IncidentCategory.SHELTER,
    label: CATEGORY_LABELS[IncidentCategory.SHELTER],
    subtitle: 'Safe refuge & blankets',
    icon: Home,
  },
];

export default function MobileCitizenHomeScreen() {
  const router = useRouter();
  const user = useMobileAuthStore((s) => s.user);
  const accessToken = useMobileAuthStore((s) => s.accessToken);
  const drafts = useMobileOfflineStore((s) => s.drafts);
  const cachedIncidents = useMobileOfflineStore((s) => s.cachedIncidents);
  const setCachedIncidents = useMobileOfflineStore((s) => s.setCachedIncidents);
  const { isOnline } = useMobileSosSync();

  const [selectedCategory, setSelectedCategory] = useState<IncidentCategory>(
    IncidentCategory.RESCUE,
  );
  const [permission, setPermission] =
    useState<MobileLocationPermission>('undetermined');
  const [coords, setCoords] = useState<MobileCoordinates | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const incidentsQuery = useQuery({
    queryKey: ['mobile', 'incidents', 'home', user?.id],
    queryFn: async () => {
      const res = await mobileApiRequest<{
        items: IncidentDto[];
        pagination: PaginationMeta;
      }>('/incidents/my?limit=3');
      setCachedIncidents(res.items);
      return res.items;
    },
    enabled: Boolean(user && accessToken && isOnline),
  });

  const handleCaptureLocation = async () => {
    setLocating(true);
    setLocError(null);
    try {
      const result = await requestAndCaptureLocation();
      setPermission(result.permission);
      if (result.coordinates) {
        setCoords(result.coordinates);
      } else if (result.error) {
        setLocError(result.error);
      }
    } finally {
      setLocating(false);
    }
  };

  useEffect(() => {
    void getLocationPermissionStatus().then((status) => {
      setPermission(status);
      if (status === 'granted') {
        void handleCaptureLocation();
      }
    });
  }, []);

  const handleSosPress = () => {
    if (!user) {
      router.push('/login');
      return;
    }
    router.push(`/sos-new?category=${selectedCategory}`);
  };

  const activeList = incidentsQuery.data ?? cachedIncidents.slice(0, 3);

  return (
    <SafeAreaView className="flex-1 bg-surface-secondary" edges={['top']}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }}
      >
        {/* Brand Header */}
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2.5">
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-emergency">
              <ShieldAlert color="#FFFFFF" size={20} />
            </View>
            <View>
              <Text className="text-lg font-extrabold text-ink-primary">
                Res<Text className="text-emergency">Q</Text>Net
              </Text>
              <Text className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                Emergency Assistance
              </Text>
            </View>
          </View>

          <View
            className={`rounded-full px-3 py-1 ${
              isOnline ? 'bg-green-100' : 'bg-yellow-100'
            }`}
          >
            <Text
              className={`text-xs font-bold ${
                isOnline ? 'text-green-800' : 'text-yellow-800'
              }`}
            >
              {isOnline ? 'Online' : 'Offline Mode'}
            </Text>
          </View>
        </View>

        {/* SOS Hero Card */}
        <View className="items-center rounded-2xl border border-red-100 bg-white p-6 shadow-sm">
          <Text className="text-center text-xl font-bold text-ink-primary">
            Need Immediate Emergency Support?
          </Text>
          <Text className="mt-1 text-center text-xs text-ink-secondary">
            Tap SOS to submit your location and alert verified local volunteers.
          </Text>

          <Pressable
            onPress={handleSosPress}
            accessibilityRole="button"
            accessibilityLabel="Activate Emergency SOS"
            className="my-6 h-40 w-40 items-center justify-center rounded-full border-8 border-emergency-soft bg-emergency active:bg-emergency-dark"
          >
            <ShieldAlert color="#FFFFFF" size={38} />
            <Text className="mt-1 text-2xl font-extrabold tracking-widest text-white">
              SOS
            </Text>
            <Text className="text-[10px] font-semibold uppercase tracking-widest text-white/90">
              Tap for Help
            </Text>
          </Pressable>

          <Text className="text-xs font-medium text-ink-secondary">
            Category:{' '}
            <Text className="font-bold text-emergency-dark">
              {CATEGORY_LABELS[selectedCategory]}
            </Text>
          </Text>
        </View>

        {/* Location Status Card */}
        <View className="rounded-2xl border border-slate-200 bg-white p-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <MapPin color="#E53935" size={18} />
              <Text className="text-sm font-bold text-ink-primary">
                Current Location
              </Text>
            </View>
            <View
              className={`rounded-full px-2.5 py-0.5 ${
                permission === 'granted' ? 'bg-green-100' : 'bg-yellow-100'
              }`}
            >
              <Text
                className={`text-[11px] font-bold ${
                  permission === 'granted' ? 'text-green-800' : 'text-yellow-800'
                }`}
              >
                {permission === 'granted' ? 'GPS Ready' : 'Permission Needed'}
              </Text>
            </View>
          </View>

          <Text className="mt-2 text-xs text-ink-secondary">
            {coords
              ? `${coords.latitude}, ${coords.longitude} (±${coords.accuracyMeters ?? '?'}m)`
              : locError ?? 'Tap below to capture your GPS coordinates.'}
          </Text>

          <Pressable
            onPress={() => void handleCaptureLocation()}
            disabled={locating}
            className="mt-3 flex-row items-center justify-center gap-2 rounded-xl border border-slate-200 bg-surface-secondary py-2.5"
          >
            <LocateFixed color="#E53935" size={16} />
            <Text className="text-xs font-semibold text-ink-primary">
              {locating ? 'Capturing GPS...' : 'Update GPS Location'}
            </Text>
          </Pressable>
        </View>

        {/* Emergency Categories */}
        <View className="rounded-2xl border border-slate-200 bg-white p-4">
          <Text className="mb-3 text-sm font-bold text-ink-primary">
            Emergency Categories
          </Text>
          <View className="flex-row flex-wrap gap-2.5">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const selected = selectedCategory === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setSelectedCategory(cat.id)}
                  className={`w-[48%] rounded-xl border p-3 ${
                    selected
                      ? 'border-emergency bg-emergency-soft'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <Icon
                    color={selected ? '#C62828' : '#E53935'}
                    size={20}
                  />
                  <Text className="mt-2 text-xs font-bold text-ink-primary">
                    {cat.label}
                  </Text>
                  <Text className="mt-0.5 text-[11px] text-ink-secondary">
                    {cat.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Offline Queue + Active SOS Status */}
        <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-bold text-ink-primary">
              Active SOS Status
            </Text>
            {drafts.length > 0 && (
              <View className="flex-row items-center gap-1 rounded-full bg-yellow-100 px-2.5 py-0.5">
                <CloudOff color="#854D0E" size={12} />
                <Text className="text-[11px] font-bold text-yellow-900">
                  {drafts.length} Local Draft(s)
                </Text>
              </View>
            )}
          </View>

          {!user ? (
            <Pressable
              onPress={() => router.push('/login')}
              className="rounded-xl bg-emergency py-3 items-center"
            >
              <Text className="text-xs font-bold text-white">
                Sign In to Submit & Track SOS
              </Text>
            </Pressable>
          ) : activeList.length === 0 ? (
            <Text className="text-xs text-ink-secondary">
              No server-confirmed active SOS reports yet.
            </Text>
          ) : (
            activeList.map((inc) => (
              <Pressable
                key={inc.id}
                onPress={() => router.push(`/incident/${inc.id}`)}
                className="flex-row items-center justify-between rounded-xl border border-slate-200 p-3"
              >
                <View>
                  <Text className="text-xs font-bold text-emergency-dark">
                    {inc.referenceCode} • {inc.status}
                  </Text>
                  <Text className="text-xs font-medium text-ink-primary">
                    {CATEGORY_LABELS[inc.category]}
                  </Text>
                </View>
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
              </Pressable>
            ))
          )}
        </View>

        {/* Official Emergency Services */}
        <View className="rounded-2xl border border-red-200 bg-emergency-soft p-4 gap-3">
          <Text className="text-xs leading-relaxed text-ink-primary">
            {EMERGENCY_DISCLAIMER}
          </Text>
          <Pressable
            onPress={() => void Linking.openURL(`tel:${mobileEnv.emergencyHotline}`)}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-emergency py-3"
          >
            <PhoneCall color="#FFFFFF" size={16} />
            <Text className="text-xs font-bold text-white">
              Call Official Emergency ({mobileEnv.emergencyHotline} / 911)
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
