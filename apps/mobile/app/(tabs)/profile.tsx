import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell, LogOut, ShieldCheck } from 'lucide-react-native';
import { mobileApiRequest } from '@/lib/mobile-api';
import { disconnectMobileSocket } from '@/lib/mobile-socket';
import { clearRefreshToken } from '@/lib/secure-storage';
import { registerForPushNotifications } from '@/services/notifications.service';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';
import { useMobileOfflineStore } from '@/stores/mobile-offline.store';

export default function MobileProfileScreen() {
  const router = useRouter();
  const { user, clearSession } = useMobileAuthStore();
  const lastCacheSyncedAt = useMobileOfflineStore((s) => s.lastCacheSyncedAt);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const handleEnablePush = async () => {
    const res = await registerForPushNotifications();
    if (!res.granted) {
      setPushStatus('Push notification permission denied.');
      return;
    }
    setPushStatus(
      res.expoPushToken
        ? 'Push token registered securely with ResQNet.'
        : 'Notification permissions active (physical device required for Expo push token).',
    );
  };

  const handleLogout = async () => {
    try {
      await mobileApiRequest('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({}),
      });
    } catch {
      // Clear local session regardless
    } finally {
      await clearRefreshToken();
      disconnectMobileSocket();
      clearSession();
      router.replace('/login');
    }
  };

  if (!user) {
    return (
      <View className="flex-1 items-center justify-center bg-surface-secondary p-6 gap-4">
        <Text className="text-sm text-ink-secondary">
          Sign in to manage your emergency profile and push notifications.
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

  return (
    <ScrollView
      className="flex-1 bg-surface-secondary"
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      <View className="rounded-2xl border border-slate-200 bg-white p-5 gap-2">
        <Text className="text-lg font-bold text-ink-primary">{user.fullName}</Text>
        <Text className="text-xs text-ink-secondary">{user.email}</Text>
        <View className="mt-2 flex-row flex-wrap gap-1.5">
          {user.roles.map((role) => (
            <View key={role} className="rounded-full bg-emergency-soft px-3 py-1">
              <Text className="text-[11px] font-bold text-emergency-dark">{role}</Text>
            </View>
          ))}
        </View>
      </View>

      <View className="rounded-2xl border border-slate-200 bg-white p-5 gap-3">
        <View className="flex-row items-center gap-2">
          <Bell color="#E53935" size={18} />
          <Text className="text-sm font-bold text-ink-primary">
            Emergency Push Notifications
          </Text>
        </View>
        {pushStatus && <Text className="text-xs text-ink-secondary">{pushStatus}</Text>}
        <Pressable
          onPress={() => void handleEnablePush()}
          className="items-center rounded-xl border border-red-200 bg-emergency-soft py-3"
        >
          <Text className="text-xs font-bold text-emergency-dark">
            Enable / Refresh Push Alerts
          </Text>
        </Pressable>
      </View>

      <View className="rounded-2xl border border-slate-200 bg-white p-5 gap-2">
        <View className="flex-row items-center gap-2">
          <ShieldCheck color="#16A34A" size={18} />
          <Text className="text-sm font-bold text-ink-primary">
            Offline Resilience Cache
          </Text>
        </View>
        <Text className="text-xs text-ink-secondary">
          Refresh tokens are stored in device SecureStore. Essential profile and SOS history
          cache:{' '}
          {lastCacheSyncedAt
            ? new Date(lastCacheSyncedAt).toLocaleString()
            : 'Synced on next connection'}
        </Text>
      </View>

      <Pressable
        onPress={() => void handleLogout()}
        className="flex-row items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3.5"
      >
        <LogOut color="#202124" size={16} />
        <Text className="text-xs font-bold text-ink-primary">Sign Out</Text>
      </Pressable>
    </ScrollView>
  );
}
