import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { LocateFixed, MapPin } from 'lucide-react';
import { LocationSource } from '@resqnet/shared-types';
import { webEnv } from '@/lib/env';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';

interface LocationPinPickerProps {
  latitude: number;
  longitude: number;
  source: LocationSource;
  isLocating: boolean;
  onChange: (coords: {
    latitude: number;
    longitude: number;
    source: LocationSource;
  }) => void;
  onUseGps: () => void;
}

const RED_EMERGENCY_PIN = L.divIcon({
  className: 'resqnet-sos-pin',
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#E53935;border:3px solid #FFFFFF;box-shadow:0 4px 10px rgba(229,57,53,0.5);"></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function MapViewportSync({ latitude, longitude }: { latitude: number; longitude: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([latitude, longitude], map.getZoom(), { animate: true });
  }, [latitude, longitude, map]);
  return null;
}

function MapClickHandler({
  onSelect,
}: {
  onSelect: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      onSelect(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

export function LocationPinPicker({
  latitude,
  longitude,
  source,
  isLocating,
  onChange,
  onUseGps,
}: LocationPinPickerProps) {
  const position = useMemo<[number, number]>(
    () => [latitude, longitude],
    [latitude, longitude],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
          <MapPin className="h-4 w-4 text-emergency" />
          <span>
            Tap anywhere on the map or drag the red marker ({source.replace('_', ' ')})
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={onUseGps}
          disabled={isLocating}
        >
          <LocateFixed className="h-4 w-4" />
          {isLocating ? 'Locating...' : 'Use My GPS'}
        </Button>
      </div>

      <div className="h-64 w-full overflow-hidden rounded-2xl border border-slate-200 bg-surface-secondary">
        <MapContainer
          center={position}
          zoom={14}
          scrollWheelZoom
          className="h-full w-full z-0"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url={webEnv.osmTileUrl}
          />
          <MapViewportSync latitude={latitude} longitude={longitude} />
          <MapClickHandler
            onSelect={(lat, lng) =>
              onChange({
                latitude: lat,
                longitude: lng,
                source: LocationSource.MANUAL_PIN,
              })
            }
          />
          <Marker
            position={position}
            icon={RED_EMERGENCY_PIN}
            draggable
            eventHandlers={{
              dragend(e) {
                const marker = e.target as L.Marker;
                const latLng = marker.getLatLng();
                onChange({
                  latitude: Number(latLng.lat.toFixed(6)),
                  longitude: Number(latLng.lng.toFixed(6)),
                  source: LocationSource.MANUAL_PIN,
                });
              },
            }}
          />
        </MapContainer>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="sos-lat">Latitude</Label>
          <Input
            id="sos-lat"
            type="number"
            step="0.000001"
            value={latitude}
            onChange={(e) =>
              onChange({
                latitude: Number(e.target.value) || 0,
                longitude,
                source: LocationSource.MANUAL_PIN,
              })
            }
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="sos-lng">Longitude</Label>
          <Input
            id="sos-lng"
            type="number"
            step="0.000001"
            value={longitude}
            onChange={(e) =>
              onChange({
                latitude,
                longitude: Number(e.target.value) || 0,
                source: LocationSource.MANUAL_PIN,
              })
            }
          />
        </div>
      </div>
    </div>
  );
}
