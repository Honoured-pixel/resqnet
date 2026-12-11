import { useCallback, useEffect, useState } from 'react';

export type GeolocationPermissionState =
  | 'checking'
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unsupported';

export interface GeolocationCoordinatesState {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  updatedAt: string;
}

export function useGeolocation() {
  const [permission, setPermission] = useState<GeolocationPermissionState>('checking');
  const [coordinates, setCoordinates] = useState<GeolocationCoordinatesState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  const requestLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermission('unsupported');
      setError('Location services are unavailable in this browser.');
      return;
    }

    setIsLocating(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoordinates({
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(position.coords.accuracy),
          updatedAt: new Date(position.timestamp).toISOString(),
        });
        setPermission('granted');
        setIsLocating(false);
      },
      (geoError) => {
        setIsLocating(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setPermission('denied');
          setError('Location permission denied. You can still select a location manually.');
        } else {
          setError(geoError.message || 'Unable to acquire GPS signal.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermission('unsupported');
      return;
    }

    if ('permissions' in navigator && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          setPermission(status.state as GeolocationPermissionState);
          if (status.state === 'granted') {
            requestLocation();
          }
          status.onchange = () => {
            setPermission(status.state as GeolocationPermissionState);
          };
        })
        .catch(() => {
          setPermission('prompt');
        });
    } else {
      setPermission('prompt');
    }
  }, [requestLocation]);

  return {
    permission,
    coordinates,
    error,
    isLocating,
    requestLocation,
  };
}
