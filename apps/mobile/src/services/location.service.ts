import * as Location from 'expo-location';

export type MobileLocationPermission = 'granted' | 'denied' | 'undetermined';

export interface MobileCoordinates {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  capturedAt: string;
}

export async function getLocationPermissionStatus(): Promise<MobileLocationPermission> {
  const { status } = await Location.getForegroundPermissionsAsync();
  if (status === Location.PermissionStatus.GRANTED) return 'granted';
  if (status === Location.PermissionStatus.DENIED) return 'denied';
  return 'undetermined';
}

export async function requestAndCaptureLocation(): Promise<{
  permission: MobileLocationPermission;
  coordinates: MobileCoordinates | null;
  error: string | null;
}> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== Location.PermissionStatus.GRANTED) {
    return {
      permission: 'denied',
      coordinates: null,
      error: 'Location permission denied. Enter coordinates manually on the SOS screen.',
    };
  }

  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });

  return {
    permission: 'granted',
    coordinates: {
      latitude: Number(pos.coords.latitude.toFixed(6)),
      longitude: Number(pos.coords.longitude.toFixed(6)),
      accuracyMeters: pos.coords.accuracy !== null ? Math.round(pos.coords.accuracy) : null,
      capturedAt: new Date(pos.timestamp).toISOString(),
    },
    error: null,
  };
}
