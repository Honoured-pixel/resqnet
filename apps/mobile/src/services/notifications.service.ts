import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { mobileApiRequest } from '@/lib/mobile-api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function registerForPushNotifications(): Promise<{
  granted: boolean;
  expoPushToken: string | null;
}> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('emergency-alerts', {
      name: 'Emergency Alerts',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#E53935',
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;

  if (existing.status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    finalStatus = requested.status;
  }

  if (finalStatus !== 'granted') {
    return { granted: false, expoPushToken: null };
  }

  if (!Device.isDevice) {
    return { granted: true, expoPushToken: null };
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;

  const tokenResult = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined,
  );

  const token = tokenResult.data;
  if (token) {
    await mobileApiRequest('/notifications/device-tokens', {
      method: 'POST',
      body: JSON.stringify({
        platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
        provider: 'EXPO',
        token,
      }),
    }).catch(() => undefined);
  }

  return { granted: true, expoPushToken: token };
}
