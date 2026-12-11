import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Camera, CloudOff, LocateFixed, Send } from 'lucide-react-native';
import {
  ContactPreference,
  HazardType,
  IncidentCategory,
  IncidentDto,
  LocationSource,
} from '@resqnet/shared-types';
import { createSosIncidentSchema } from '@resqnet/validation';
import { CATEGORY_LABELS } from '@resqnet/ui';
import { mobileEnv } from '@/lib/env';
import { MobileApiError, mobileApiRequest } from '@/lib/mobile-api';
import { generateUuidV4 } from '@/lib/uuid';
import { requestAndCaptureLocation } from '@/services/location.service';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';
import { useMobileOfflineStore } from '@/stores/mobile-offline.store';

export default function MobileSosNewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string }>();
  const accessToken = useMobileAuthStore((s) => s.accessToken);
  const upsertDraft = useMobileOfflineStore((s) => s.upsertDraft);

  const initialCat = Object.values(IncidentCategory).includes(
    params.category as IncidentCategory,
  )
    ? (params.category as IncidentCategory)
    : IncidentCategory.RESCUE;

  const [idempotencyKey] = useState(() => generateUuidV4());
  const [category, setCategory] = useState<IncidentCategory>(initialCat);
  const [description, setDescription] = useState('');
  const [latitude, setLatitude] = useState('19.076');
  const [longitude, setLongitude] = useState('72.8777');
  const [source, setSource] = useState<LocationSource>(LocationSource.MANUAL_PIN);
  const [addressText, setAddressText] = useState('');
  const [affectedPeople, setAffectedPeople] = useState('1');
  const [immediateDanger, setImmediateDanger] = useState(false);
  const [medicalUrgency, setMedicalUrgency] = useState<
    'NONE' | 'MODERATE' | 'SEVERE' | 'LIFE_THREATENING'
  >('NONE');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCaptureGps = async () => {
    const res = await requestAndCaptureLocation();
    if (res.coordinates) {
      setLatitude(String(res.coordinates.latitude));
      setLongitude(String(res.coordinates.longitude));
      setSource(LocationSource.GPS);
    } else if (res.error) {
      setErrorMsg(res.error);
    }
  };

  const handlePickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (!picked.canceled && picked.assets[0]) {
      setPhotoUri(picked.assets[0].uri);
    }
  };

  const buildPayload = () =>
    createSosIncidentSchema.safeParse({
      idempotencyKey,
      category,
      hazardType: HazardType.OTHER,
      description,
      location: {
        latitude: Number(latitude),
        longitude: Number(longitude),
        source,
        addressText: addressText.trim() || undefined,
      },
      affectedPeopleCount: Number(affectedPeople) || 1,
      immediateDanger,
      medicalUrgency,
      requiredAssistance: [CATEGORY_LABELS[category]],
      contactPreference: ContactPreference.ANY,
    });

  const handleSaveDraft = () => {
    setErrorMsg(null);
    const parsed = buildPayload();
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid SOS fields');
      return;
    }
    upsertDraft(parsed.data, 'DRAFT', { photoUri });
    router.replace('/(tabs)/incidents');
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    const parsed = buildPayload();
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Complete required fields');
      return;
    }

    setSubmitting(true);
    try {
      const created = await mobileApiRequest<IncidentDto>('/incidents', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });

      if (photoUri && accessToken) {
        const form = new FormData();
        form.append('file', {
          uri: photoUri,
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

      router.replace(`/incident/${created.id}`);
    } catch (err) {
      if (err instanceof MobileApiError && err.status < 500 && err.status !== 0) {
        setErrorMsg(err.message);
        setSubmitting(false);
        return;
      }

      // Network unreachable: queue locally with idempotencyKey
      upsertDraft(
        {
          ...parsed.data,
          location: { ...parsed.data.location, source: LocationSource.OFFLINE_DRAFT },
        },
        'PENDING_SYNC',
        {
          photoUri,
          lastError: 'Offline — queued for automatic sync once signal returns',
        },
      );
      router.replace('/(tabs)/incidents');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      className="flex-1 bg-surface-secondary"
      contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 14 }}
    >
      {errorMsg && (
        <View className="rounded-xl border border-red-200 bg-emergency-soft p-3">
          <Text className="text-xs font-semibold text-emergency-dark">{errorMsg}</Text>
        </View>
      )}

      <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-3">
        <Text className="text-xs font-bold uppercase text-ink-secondary">Category</Text>
        <View className="flex-row flex-wrap gap-2">
          {Object.values(IncidentCategory).map((cat) => (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              className={`rounded-xl border px-3 py-2 ${
                category === cat
                  ? 'border-emergency bg-emergency-soft'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <Text
                className={`text-xs font-bold ${
                  category === cat ? 'text-emergency-dark' : 'text-ink-primary'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text className="text-xs font-bold uppercase text-ink-secondary">
          Emergency Description
        </Text>
        <TextInput
          multiline
          numberOfLines={4}
          placeholder="Describe what happened and immediate needs (min 10 chars)..."
          value={description}
          onChangeText={setDescription}
          className="min-h-[96px] rounded-xl border border-slate-300 p-3 text-sm"
          textAlignVertical="top"
        />
      </View>

      <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-xs font-bold uppercase text-ink-secondary">Location</Text>
          <Pressable
            onPress={() => void handleCaptureGps()}
            className="flex-row items-center gap-1 rounded-lg bg-emergency-soft px-2.5 py-1.5"
          >
            <LocateFixed color="#C62828" size={14} />
            <Text className="text-xs font-bold text-emergency-dark">Use GPS</Text>
          </Pressable>
        </View>

        <View className="flex-row gap-2">
          <TextInput
            keyboardType="numeric"
            value={latitude}
            onChangeText={setLatitude}
            placeholder="Latitude"
            className="flex-1 h-11 rounded-xl border border-slate-300 px-3 text-xs"
          />
          <TextInput
            keyboardType="numeric"
            value={longitude}
            onChangeText={setLongitude}
            placeholder="Longitude"
            className="flex-1 h-11 rounded-xl border border-slate-300 px-3 text-xs"
          />
        </View>
        <TextInput
          value={addressText}
          onChangeText={setAddressText}
          placeholder="Street / Landmark (optional)"
          className="h-11 rounded-xl border border-slate-300 px-3 text-xs"
        />
      </View>

      <View className="rounded-2xl border border-slate-200 bg-white p-4 gap-3">
        <Text className="text-xs font-bold uppercase text-ink-secondary">
          Urgency & People Affected
        </Text>

        <View className="flex-row items-center justify-between">
          <Text className="text-xs font-semibold text-ink-primary">
            Immediate Physical Danger
          </Text>
          <Switch
            value={immediateDanger}
            trackColor={{ false: '#CBD5E1', true: '#E53935' }}
            onValueChange={setImmediateDanger}
          />
        </View>

        <View className="flex-row items-center gap-3">
          <Text className="text-xs font-semibold text-ink-primary">Affected People:</Text>
          <TextInput
            keyboardType="numeric"
            value={affectedPeople}
            onChangeText={setAffectedPeople}
            className="w-20 h-10 rounded-xl border border-slate-300 px-3 text-xs"
          />
        </View>

        <View className="flex-row flex-wrap gap-1.5">
          {(['NONE', 'MODERATE', 'SEVERE', 'LIFE_THREATENING'] as const).map((lvl) => (
            <Pressable
              key={lvl}
              onPress={() => setMedicalUrgency(lvl)}
              className={`rounded-lg border px-2.5 py-1.5 ${
                medicalUrgency === lvl
                  ? 'border-emergency bg-emergency text-white'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <Text
                className={`text-[11px] font-bold ${
                  medicalUrgency === lvl ? 'text-white' : 'text-ink-primary'
                }`}
              >
                {lvl.replace('_', ' ')}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={() => void handlePickPhoto()}
          className="flex-row items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-surface-secondary py-3"
        >
          <Camera color="#E53935" size={16} />
          <Text className="text-xs font-semibold text-ink-primary">
            {photoUri ? 'Photo Attached (Tap to change)' : 'Attach Supporting Photo'}
          </Text>
        </Pressable>
      </View>

      <View className="flex-row gap-3">
        <Pressable
          onPress={handleSaveDraft}
          className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-emergency-soft py-3.5"
        >
          <CloudOff color="#C62828" size={16} />
          <Text className="text-xs font-bold text-emergency-dark">Save Draft</Text>
        </Pressable>

        <Pressable
          onPress={() => void handleSubmit()}
          disabled={submitting}
          className="flex-[2] flex-row items-center justify-center gap-2 rounded-xl bg-emergency py-3.5"
        >
          <Send color="#FFFFFF" size={16} />
          <Text className="text-sm font-bold text-white">
            {submitting ? 'Sending SOS...' : 'Submit Emergency SOS'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
