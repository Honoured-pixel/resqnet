export const mobileEnv = {
  apiBaseUrl:
    process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1',
  socketUrl: process.env.EXPO_PUBLIC_SOCKET_URL ?? 'http://localhost:4000',
  emergencyHotline: process.env.EXPO_PUBLIC_EMERGENCY_HOTLINE ?? '112',
} as const;
