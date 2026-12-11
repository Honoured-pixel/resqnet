import * as SecureStore from 'expo-secure-store';

const REFRESH_TOKEN_KEY = 'resqnet_mobile_refresh_token';

export async function saveRefreshToken(token: string): Promise<void> {
  const available = await SecureStore.isAvailableAsync();
  if (!available) return;
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function getRefreshToken(): Promise<string | null> {
  const available = await SecureStore.isAvailableAsync();
  if (!available) return null;
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function clearRefreshToken(): Promise<void> {
  const available = await SecureStore.isAvailableAsync();
  if (!available) return;
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}
