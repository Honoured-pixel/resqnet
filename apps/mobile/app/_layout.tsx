import '../global.css';
import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { REALTIME_EVENTS } from '@resqnet/shared-types';
import { bootstrapMobileSession } from '@/lib/mobile-api';
import { connectMobileSocket, disconnectMobileSocket } from '@/lib/mobile-socket';
import { useMobileSosSync } from '@/hooks/useMobileSosSync';
import { registerForPushNotifications } from '@/services/notifications.service';
import { useMobileAuthStore } from '@/stores/mobile-auth.store';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function MobileRuntimeEffects() {
  const accessToken = useMobileAuthStore((s) => s.accessToken);
  const router = useRouter();
  useMobileSosSync();

  useEffect(() => {
    void bootstrapMobileSession();
  }, []);

  useEffect(() => {
    if (!accessToken) {
      disconnectMobileSocket();
      return;
    }

    const socket = connectMobileSocket(accessToken);
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['mobile'] });
    };
    socket.on(REALTIME_EVENTS.INCIDENT_UPDATED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_VERIFIED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_ASSIGNED, refresh);
    socket.on(REALTIME_EVENTS.NOTIFICATION_CREATED, refresh);

    void registerForPushNotifications();

    return () => {
      socket.off(REALTIME_EVENTS.INCIDENT_UPDATED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_VERIFIED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_ASSIGNED, refresh);
      socket.off(REALTIME_EVENTS.NOTIFICATION_CREATED, refresh);
      disconnectMobileSocket();
    };
  }, [accessToken]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as
        | { incidentId?: string }
        | undefined;
      if (data?.incidentId) {
        router.push(`/incident/${data.incidentId}`);
      }
    });
    return () => sub.remove();
  }, [router]);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar barStyle="dark-content" />
        <MobileRuntimeEffects />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: '#FFFFFF' },
            headerTintColor: '#202124',
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: '#F7F8FA' },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ title: 'Sign In to ResQNet' }} />
          <Stack.Screen name="register" options={{ title: 'Create Account' }} />
          <Stack.Screen name="sos-new" options={{ title: 'Submit Emergency SOS' }} />
          <Stack.Screen name="incident/[id]" options={{ title: 'SOS Status & Details' }} />
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
