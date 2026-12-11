export const webEnv = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1',
  socketUrl: import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:4000',
  appName: import.meta.env.VITE_APP_NAME ?? 'ResQNet',
  emergencyHotline: import.meta.env.VITE_EMERGENCY_HOTLINE ?? '112',
  osmTileUrl:
    import.meta.env.VITE_OSM_TILE_URL ??
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
} as const;
