import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ContactPreference,
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  LocationSource,
  RoleCode,
} from '@resqnet/shared-types';
import type { AuthUserDto, IncidentDto, SkillDto } from '@resqnet/shared-types';
import type { CreateSosIncidentInput } from '@resqnet/validation';

const mocks = vi.hoisted(() => {
  const asyncMemory = new Map<string, string>();
  const secureMemory = new Map<string, string>();

  return {
    asyncMemory,
    secureMemory,
    platformOs: 'android' as 'android' | 'ios',
    isDevice: true,
    getForegroundPermissionsAsync: vi.fn(),
    requestForegroundPermissionsAsync: vi.fn(),
    getCurrentPositionAsync: vi.fn(),
    setNotificationHandler: vi.fn(),
    setNotificationChannelAsync: vi.fn(),
    getNotificationPermissionsAsync: vi.fn(),
    requestNotificationPermissionsAsync: vi.fn(),
    getExpoPushTokenAsync: vi.fn(),
    fetchMock: vi.fn(),
  };
});

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mocks.platformOs;
    },
  },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => mocks.asyncMemory.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      mocks.asyncMemory.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      mocks.asyncMemory.delete(key);
    }),
  },
}));

vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  isAvailableAsync: vi.fn(async () => true),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    mocks.secureMemory.set(key, value);
  }),
  getItemAsync: vi.fn(async (key: string) => mocks.secureMemory.get(key) ?? null),
  deleteItemAsync: vi.fn(async (key: string) => {
    mocks.secureMemory.delete(key);
  }),
}));

vi.mock('expo-location', () => ({
  PermissionStatus: {
    GRANTED: 'granted',
    DENIED: 'denied',
    UNDETERMINED: 'undetermined',
  },
  Accuracy: {
    High: 4,
  },
  getForegroundPermissionsAsync: mocks.getForegroundPermissionsAsync,
  requestForegroundPermissionsAsync: mocks.requestForegroundPermissionsAsync,
  getCurrentPositionAsync: mocks.getCurrentPositionAsync,
}));

vi.mock('expo-constants', () => ({
  default: {
    expoConfig: {
      extra: {
        eas: {
          projectId: 'resqnet-eas-project-id',
        },
      },
    },
  },
}));

vi.mock('expo-device', () => ({
  get isDevice() {
    return mocks.isDevice;
  },
}));

vi.mock('expo-notifications', () => ({
  AndroidImportance: {
    MAX: 5,
  },
  setNotificationHandler: mocks.setNotificationHandler,
  setNotificationChannelAsync: mocks.setNotificationChannelAsync,
  getPermissionsAsync: mocks.getNotificationPermissionsAsync,
  requestPermissionsAsync: mocks.requestNotificationPermissionsAsync,
  getExpoPushTokenAsync: mocks.getExpoPushTokenAsync,
}));

import { useMobileOfflineStore } from '@/stores/mobile-offline.store';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';
import {
  getRefreshToken,
  saveRefreshToken,
} from '@/lib/secure-storage';
import { mobileApiRequest, MobileApiError } from '@/lib/mobile-api';
import {
  getLocationPermissionStatus,
  requestAndCaptureLocation,
} from '@/services/location.service';
import { registerForPushNotifications } from '@/services/notifications.service';

const sampleUser: AuthUserDto = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'citizen@resqnet.local',
  phone: '+15551234567',
  fullName: 'Asha Citizen',
  preferredLanguage: 'en',
  isActive: true,
  roles: [RoleCode.CITIZEN],
  permissions: ['incidents:create', 'incidents:read'],
  citizenProfile: null,
  volunteerProfile: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const samplePayload: CreateSosIncidentInput = {
  idempotencyKey: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  category: IncidentCategory.MEDICAL,
  hazardType: HazardType.FLOOD,
  title: 'Flooded ground floor',
  description: 'Two residents trapped with rising water and diabetic medication needed.',
  location: {
    latitude: 12.971612,
    longitude: 77.594563,
    accuracyMeters: 8,
    source: LocationSource.GPS,
    addressText: '14 River Road',
  },
  affectedPeopleCount: 2,
  immediateDanger: true,
  medicalUrgency: 'SEVERE',
  environmentalHazards: ['RISING_WATER'],
  requiredAssistance: ['Medical team', 'Evacuation boat'],
  contactPreference: ContactPreference.ANY,
};

describe('@resqnet/mobile core workflows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.asyncMemory.clear();
    mocks.secureMemory.clear();
    mocks.platformOs = 'android';
    mocks.isDevice = true;
    globalThis.fetch = mocks.fetchMock as unknown as typeof fetch;

    useMobileOfflineStore.setState({
      drafts: [],
      cachedIncidents: [],
      cachedSkills: [],
      lastCacheSyncedAt: null,
    });
    useMobileAuthStore.setState({
      user: null,
      accessToken: null,
      isInitialized: false,
    });
  });

  it('persists offline SOS drafts through syncing, failure, and removal + caches incidents/skills', () => {
    const store = useMobileOfflineStore.getState();

    store.upsertDraft(samplePayload, 'PENDING_SYNC', {
      photoUri: 'file:///cache/photo.jpg',
    });

    let drafts = useMobileOfflineStore.getState().drafts;
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.syncStatus).toBe('PENDING_SYNC');
    expect(drafts[0]?.photoUri).toBe('file:///cache/photo.jpg');
    expect(drafts[0]?.attempts).toBe(0);

    useMobileOfflineStore.getState().markSyncing(samplePayload.idempotencyKey);
    drafts = useMobileOfflineStore.getState().drafts;
    expect(drafts[0]?.syncStatus).toBe('SYNCING');
    expect(drafts[0]?.attempts).toBe(1);

    useMobileOfflineStore
      .getState()
      .markSyncFailed(samplePayload.idempotencyKey, 'Network unreachable');
    drafts = useMobileOfflineStore.getState().drafts;
    expect(drafts[0]?.syncStatus).toBe('SYNC_FAILED');
    expect(drafts[0]?.lastError).toBe('Network unreachable');

    useMobileOfflineStore.getState().removeDraft(samplePayload.idempotencyKey);
    expect(useMobileOfflineStore.getState().drafts).toHaveLength(0);

    const cachedIncident: IncidentDto = {
      id: '22222222-2222-4222-8222-222222222222',
      referenceCode: 'RQ-2026-0001',
      idempotencyKey: samplePayload.idempotencyKey,
      reporterUserId: sampleUser.id,
      reporterName: sampleUser.fullName,
      category: IncidentCategory.MEDICAL,
      hazardType: HazardType.FLOOD,
      priority: IncidentPriority.CRITICAL,
      calculatedPriorityScore: 95,
      priorityOverriddenBy: null,
      status: IncidentStatus.OPEN,
      title: samplePayload.title ?? null,
      description: samplePayload.description,
      affectedPeopleCount: 2,
      immediateDanger: true,
      medicalUrgency: 'SEVERE',
      environmentalHazards: ['RISING_WATER'],
      vulnerabilityContext: null,
      requiredAssistance: ['Medical team'],
      contactPreference: ContactPreference.ANY,
      attachments: [],
      location: {
        latitude: 12.971612,
        longitude: 77.594563,
        accuracyMeters: 8,
        addressText: '14 River Road',
        landmark: null,
        source: LocationSource.GPS,
        isExactRestricted: false,
      },
      verifiedAt: null,
      assignedAt: null,
      resolvedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const cachedSkill: SkillDto = {
      id: '33333333-3333-4333-8333-333333333333',
      code: 'FIRST_AID',
      name: 'First Aid',
      category: 'MEDICAL',
      requiresCertification: true,
      description: 'Certified emergency first aid',
    };

    useMobileOfflineStore.getState().setCachedIncidents([cachedIncident]);
    useMobileOfflineStore.getState().setCachedSkills([cachedSkill]);

    expect(useMobileOfflineStore.getState().cachedIncidents).toHaveLength(1);
    expect(useMobileOfflineStore.getState().cachedSkills[0]?.code).toBe('FIRST_AID');
    expect(useMobileOfflineStore.getState().lastCacheSyncedAt).not.toBeNull();
  });

  it('sends X-Client-Type: mobile, rotates refresh token via SecureStore on 401, and retries', async () => {
    await saveRefreshToken('refresh-token-v1');
    useMobileAuthStore.getState().setSession(sampleUser, 'expired-access-token');

    mocks.fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'UNAUTHORIZED',
              message: 'Access token expired',
              timestamp: '2026-01-01T00:00:00.000Z',
            },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              user: sampleUser,
              accessToken: 'fresh-access-token-v2',
              accessTokenExpiresIn: '15m',
              refreshToken: 'refresh-token-v2',
            },
            timestamp: '2026-01-01T00:00:01.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: { items: [] },
            timestamp: '2026-01-01T00:00:02.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const result = await mobileApiRequest<{ items: unknown[] }>('/incidents/my');
    expect(result.items).toEqual([]);
    expect(await getRefreshToken()).toBe('refresh-token-v2');
    expect(useMobileAuthStore.getState().accessToken).toBe('fresh-access-token-v2');

    const firstCallHeaders = mocks.fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(firstCallHeaders.get('X-Client-Type')).toBe('mobile');
    expect(firstCallHeaders.get('Authorization')).toBe('Bearer expired-access-token');

    const retryCallHeaders = mocks.fetchMock.mock.calls[2]?.[1]?.headers as Headers;
    expect(retryCallHeaders.get('Authorization')).toBe('Bearer fresh-access-token-v2');
  });

  it('clears SecureStore and throws MobileApiError when refresh token is rejected', async () => {
    await saveRefreshToken('stale-refresh-token');
    useMobileAuthStore.getState().setSession(sampleUser, 'expired-token');

    mocks.fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Expired', timestamp: '2026-01-01T00:00:00.000Z' },
          }),
          { status: 401 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: 'INVALID_REFRESH', message: 'Invalid refresh', timestamp: '2026-01-01T00:00:00.000Z' },
          }),
          { status: 401 },
        ),
      );

    await expect(mobileApiRequest('/incidents/my')).rejects.toBeInstanceOf(MobileApiError);
    expect(await getRefreshToken()).toBeNull();
    expect(useMobileAuthStore.getState().user).toBeNull();
  });

  it('handles GPS permission granted and denied states safely', async () => {
    mocks.getForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'undetermined' });
    expect(await getLocationPermissionStatus()).toBe('undetermined');

    mocks.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'denied' });
    const denied = await requestAndCaptureLocation();
    expect(denied.permission).toBe('denied');
    expect(denied.coordinates).toBeNull();
    expect(denied.error).toContain('Location permission denied');

    mocks.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'granted' });
    mocks.getCurrentPositionAsync.mockResolvedValueOnce({
      timestamp: 1767225600000,
      coords: {
        latitude: 12.97161234,
        longitude: 77.59456389,
        accuracy: 7.6,
      },
    });
    const granted = await requestAndCaptureLocation();
    expect(granted.permission).toBe('granted');
    expect(granted.coordinates).toEqual({
      latitude: 12.971612,
      longitude: 77.594564,
      accuracyMeters: 8,
      capturedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(granted.error).toBeNull();
  });

  it('registers Expo Push Token with backend when permission is granted and skips when denied', async () => {
    mocks.getNotificationPermissionsAsync.mockResolvedValueOnce({ status: 'denied' });
    mocks.requestNotificationPermissionsAsync.mockResolvedValueOnce({ status: 'denied' });

    const denied = await registerForPushNotifications();
    expect(denied).toEqual({ granted: false, expoPushToken: null });
    expect(mocks.fetchMock).not.toHaveBeenCalled();

    useMobileAuthStore.getState().setSession(sampleUser, 'valid-access-token');
    mocks.getNotificationPermissionsAsync.mockResolvedValueOnce({ status: 'granted' });
    mocks.getExpoPushTokenAsync.mockResolvedValueOnce({
      data: 'ExponentPushToken[resqnet-device-123]',
    });
    mocks.fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: { id: 'dt-1' },
          timestamp: '2026-01-01T00:00:00.000Z',
        }),
        { status: 201 },
      ),
    );

    const registered = await registerForPushNotifications();
    expect(registered).toEqual({
      granted: true,
      expoPushToken: 'ExponentPushToken[resqnet-device-123]',
    });
    expect(mocks.setNotificationChannelAsync).toHaveBeenCalledWith(
      'emergency-alerts',
      expect.objectContaining({ lightColor: '#E53935' }),
    );
    expect(mocks.fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(mocks.fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({
      platform: 'ANDROID',
      provider: 'EXPO',
      token: 'ExponentPushToken[resqnet-device-123]',
    });
  });
});
