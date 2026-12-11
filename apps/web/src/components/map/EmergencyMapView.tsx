import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import {
  CheckCircle2,
  Flame,
  Layers,
  LocateFixed,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  MapClusterDto,
  MapHeatmapPointDto,
  MapIncidentMarkerDto,
  MapQueryResponseDto,
  REALTIME_EVENTS,
  RoleCode,
  RoutePreviewDto,
} from '@resqnet/shared-types';
import {
  CATEGORY_LABELS,
  cn,
  INCIDENT_STATUS_META,
  PRIORITY_META,
} from '@resqnet/ui';
import { apiRequest } from '@/lib/api-client';
import { webEnv } from '@/lib/env';
import { getRealtimeSocket } from '@/lib/socket-client';
import { useGeolocation } from '@/hooks/useGeolocation';
import { useAuthStore } from '@/stores/auth.store';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface EmergencyMapViewProps {
  compact?: boolean;
}

const DEFAULT_CENTER: [number, number] = [19.076, 72.8777];

function createPriorityDivIcon(color: string, isVerified: boolean): L.DivIcon {
  const ring = isVerified ? '#FFFFFF' : '#E2E8F0';
  const borderStyle = isVerified ? 'solid' : 'dashed';
  return L.divIcon({
    className: 'resqnet-incident-pin',
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:${color};border:3px ${borderStyle} ${ring};box-shadow:0 3px 8px rgba(0,0,0,0.3);"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function createClusterDivIcon(count: number, maxPriority: IncidentPriority): L.DivIcon {
  const color = PRIORITY_META[maxPriority].color;
  return L.divIcon({
    className: 'resqnet-cluster-pin',
    html: `<div style="width:36px;height:36px;border-radius:9999px;background:#FFFFFF;border:4px solid ${color};color:#202124;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;box-shadow:0 4px 12px rgba(0,0,0,0.22);">${count}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

function createVolunteerDivIcon(): L.DivIcon {
  return L.divIcon({
    className: 'resqnet-volunteer-pin',
    html: `<div style="width:18px;height:18px;border-radius:6px;background:#0D9488;border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function MapZoomWatcher({
  onZoomChange,
  focusTarget,
}: {
  onZoomChange: (zoom: number) => void;
  focusTarget: [number, number] | null;
}) {
  const map = useMap();

  useMapEvents({
    zoomend() {
      onZoomChange(map.getZoom());
    },
  });

  useEffect(() => {
    if (focusTarget) {
      map.setView(focusTarget, Math.max(map.getZoom(), 14), { animate: true });
    }
  }, [focusTarget, map]);

  return null;
}

export function EmergencyMapView({ compact = false }: EmergencyMapViewProps) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { coordinates, isLocating, requestLocation } = useGeolocation();

  const isOperationalUser = Boolean(
    user?.roles.includes(RoleCode.COORDINATOR) ||
      user?.roles.includes(RoleCode.ADMINISTRATOR),
  );

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [priorityFilter, setPriorityFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [includeResolved, setIncludeResolved] = useState<boolean>(false);
  const [radiusKm, setRadiusKm] = useState<string>('50');

  // Map layers & interaction state
  const [showClusters, setShowClusters] = useState<boolean>(true);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(true);
  const [showZones, setShowZones] = useState<boolean>(true);
  const [showVolunteers, setShowVolunteers] = useState<boolean>(true);
  const [mapZoom, setMapZoom] = useState<number>(11);
  const [focusTarget, setFocusTarget] = useState<[number, number] | null>(null);
  const [selectedIncident, setSelectedIncident] =
    useState<MapIncidentMarkerDto | null>(null);
  const [activeRoute, setActiveRoute] = useState<RoutePreviewDto | null>(null);

  const searchCenter = useMemo<[number, number]>(() => {
    if (coordinates) return [coordinates.latitude, coordinates.longitude];
    return DEFAULT_CENTER;
  }, [coordinates]);

  const mapQueryString = useMemo(() => {
    const params = new URLSearchParams();
    if (radiusKm && radiusKm !== 'ALL') {
      params.set('lat', String(searchCenter[0]));
      params.set('lng', String(searchCenter[1]));
      params.set('radiusKm', radiusKm);
    }
    if (categoryFilter) params.set('category', categoryFilter);
    if (priorityFilter) params.set('priority', priorityFilter);
    if (statusFilter) params.set('status', statusFilter);
    if (includeResolved || statusFilter === IncidentStatus.RESOLVED) {
      params.set('includeResolved', 'true');
    }
    params.set('cluster', showClusters ? 'true' : 'false');
    return params.toString();
  }, [
    categoryFilter,
    includeResolved,
    priorityFilter,
    radiusKm,
    searchCenter,
    showClusters,
    statusFilter,
  ]);

  const mapQuery = useQuery({
    queryKey: ['map', 'incidents', mapQueryString, user?.id],
    queryFn: () =>
      apiRequest<MapQueryResponseDto>(`/map/incidents?${mapQueryString}`),
  });

  const heatmapQuery = useQuery({
    queryKey: ['map', 'heatmap', categoryFilter, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (categoryFilter) p.set('category', categoryFilter);
      if (statusFilter) p.set('status', statusFilter);
      return apiRequest<MapHeatmapPointDto[]>(`/map/heatmap?${p.toString()}`);
    },
    enabled: showHeatmap,
  });

  // Real-time Socket.IO automatic map updates
  useEffect(() => {
    const socket = getRealtimeSocket();
    if (!socket) return;

    const handleRealtimeRefresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['map'] });
    };

    socket.on(REALTIME_EVENTS.INCIDENT_CREATED, handleRealtimeRefresh);
    socket.on(REALTIME_EVENTS.INCIDENT_UPDATED, handleRealtimeRefresh);
    socket.on(REALTIME_EVENTS.INCIDENT_PRIORITY_CHANGED, handleRealtimeRefresh);
    socket.on(REALTIME_EVENTS.INCIDENT_VERIFIED, handleRealtimeRefresh);
    socket.on(REALTIME_EVENTS.INCIDENT_ASSIGNED, handleRealtimeRefresh);
    socket.on(REALTIME_EVENTS.INCIDENT_RESOLVED, handleRealtimeRefresh);
    socket.on(REALTIME_EVENTS.VOLUNTEER_LOCATION_UPDATED, handleRealtimeRefresh);

    return () => {
      socket.off(REALTIME_EVENTS.INCIDENT_CREATED, handleRealtimeRefresh);
      socket.off(REALTIME_EVENTS.INCIDENT_UPDATED, handleRealtimeRefresh);
      socket.off(REALTIME_EVENTS.INCIDENT_PRIORITY_CHANGED, handleRealtimeRefresh);
      socket.off(REALTIME_EVENTS.INCIDENT_VERIFIED, handleRealtimeRefresh);
      socket.off(REALTIME_EVENTS.INCIDENT_ASSIGNED, handleRealtimeRefresh);
      socket.off(REALTIME_EVENTS.INCIDENT_RESOLVED, handleRealtimeRefresh);
      socket.off(REALTIME_EVENTS.VOLUNTEER_LOCATION_UPDATED, handleRealtimeRefresh);
    };
  }, [queryClient]);

  const verifyMutation = useMutation({
    mutationFn: (incidentId: string) =>
      apiRequest(`/incidents/${incidentId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Verified from Live Emergency Map' }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['map'] });
      void queryClient.invalidateQueries({ queryKey: ['coordinator'] });
    },
  });

  const routeMutation = useMutation({
    mutationFn: (target: MapIncidentMarkerDto) =>
      apiRequest<RoutePreviewDto>(
        `/map/route?fromLat=${searchCenter[0]}&fromLng=${searchCenter[1]}&toLat=${target.latitude}&toLng=${target.longitude}`,
      ),
    onSuccess: (route) => setActiveRoute(route),
  });

  const data = mapQuery.data;
  const incidents = data?.incidents ?? [];
  const clusters: MapClusterDto[] =
    showClusters && mapZoom < 13 ? (data?.clusters ?? []) : [];
  const zones = showZones ? (data?.zones ?? []) : [];
  const volunteers =
    isOperationalUser && showVolunteers ? (data?.volunteers ?? []) : [];
  const heatmapPoints = showHeatmap ? (heatmapQuery.data ?? []) : [];

  const formatDistance = (meters: number | null) => {
    if (meters === null) return 'Distance unavailable';
    if (meters < 1000) return `${meters} m away`;
    return `${(meters / 1000).toFixed(1)} km away`;
  };

  return (
    <div className="space-y-4">
      {/* Filter & Layer Control Bar */}
      <Card>
        <CardContent className="pt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-ink-primary"
            >
              <option value="">All Categories</option>
              {Object.values(IncidentCategory).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-ink-primary"
            >
              <option value="">All Priorities</option>
              {Object.values(IncidentPriority).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-ink-primary"
            >
              <option value="">Active Statuses</option>
              {Object.values(IncidentStatus).map((s) => (
                <option key={s} value={s}>
                  {INCIDENT_STATUS_META[s].label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by search radius"
              value={radiusKm}
              onChange={(e) => setRadiusKm(e.target.value)}
              className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-ink-primary"
            >
              <option value="5">Within 5 km</option>
              <option value="15">Within 15 km</option>
              <option value="25">Within 25 km</option>
              <option value="50">Within 50 km</option>
              <option value="100">Within 100 km</option>
              <option value="ALL">All Regions</option>
            </select>

            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="flex-1 h-10"
                onClick={requestLocation}
                disabled={isLocating}
              >
                <LocateFixed className="h-3.5 w-3.5 text-emergency" />
                {isLocating ? 'GPS...' : 'My GPS'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-10"
                onClick={() => void mapQuery.refetch()}
                aria-label="Refresh map"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Layer Toggles & Privacy Mode Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowClusters((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                  showClusters
                    ? 'border-emergency bg-emergency-soft text-emergency-dark'
                    : 'border-slate-200 bg-white text-ink-secondary',
                )}
              >
                <Layers className="h-3.5 w-3.5" />
                Clusters
              </button>

              <button
                type="button"
                onClick={() => setShowHeatmap((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                  showHeatmap
                    ? 'border-purple-600 bg-purple-50 text-purple-800'
                    : 'border-slate-200 bg-white text-ink-secondary',
                )}
              >
                <Flame className="h-3.5 w-3.5" />
                Density Heatmap
              </button>

              <button
                type="button"
                onClick={() => setShowZones((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                  showZones
                    ? 'border-orange-500 bg-orange-50 text-orange-800'
                    : 'border-slate-200 bg-white text-ink-secondary',
                )}
              >
                Affected Zones
              </button>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-ink-secondary">
                <input
                  type="checkbox"
                  checked={includeResolved}
                  onChange={(e) => setIncludeResolved(e.target.checked)}
                  className="accent-emergency"
                />
                Include Resolved
              </label>

              {isOperationalUser && (
                <button
                  type="button"
                  onClick={() => setShowVolunteers((v) => !v)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                    showVolunteers
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-ink-secondary',
                  )}
                >
                  <Users className="h-3.5 w-3.5" />
                  Volunteers ({volunteers.length})
                </button>
              )}
            </div>

            <Badge tone={data?.privacyMode === 'OPERATIONAL_EXACT' ? 'green' : 'slate'}>
              {data?.privacyMode === 'OPERATIONAL_EXACT'
                ? 'Operational Exact View'
                : 'Public Sanitized View (~550m grid)'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {mapQuery.isError && (
        <Alert variant="emergency">
          Unable to query spatial map incidents from the backend.
        </Alert>
      )}

      {/* Map Viewport + Side Incident Detail Panel */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div
          className={cn(
            'overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card',
            selectedIncident ? 'lg:col-span-8' : 'lg:col-span-12',
          )}
        >
          <div className={cn('relative w-full', compact ? 'h-[420px]' : 'h-[540px]')}>
            <MapContainer
              center={searchCenter}
              zoom={mapZoom}
              scrollWheelZoom
              className="h-full w-full z-0"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url={webEnv.osmTileUrl}
              />
              <MapZoomWatcher
                onZoomChange={setMapZoom}
                focusTarget={focusTarget}
              />

              {/* Density Heatmap Layer (Distinct violet/magenta concentration layer) */}
              {heatmapPoints.map((cell, idx) => (
                <Circle
                  key={`heat-${idx}-${cell.latitude}-${cell.longitude}`}
                  center={[cell.latitude, cell.longitude]}
                  radius={700 + cell.intensity * 1500}
                  pathOptions={{
                    color: '#7C3AED',
                    weight: 0,
                    fillColor: cell.intensity > 0.65 ? '#9333EA' : '#A855F7',
                    fillOpacity: Math.min(0.45, 0.14 + cell.intensity * 0.28),
                  }}
                >
                  <Popup>
                    <div className="text-xs">
                      <p className="font-bold text-purple-900">Incident Density Cell</p>
                      <p>{cell.count} reported emergency(ies) in area</p>
                    </div>
                  </Popup>
                </Circle>
              ))}

              {/* Affected Disaster Zones */}
              {zones.map((zone) => {
                const ring = zone.geojson?.coordinates?.[0];
                if (ring && ring.length >= 3) {
                  const latLngs = ring.map(
                    ([lng, lat]) => [lat, lng] as [number, number],
                  );
                  return (
                    <Polygon
                      key={zone.id}
                      positions={latLngs}
                      pathOptions={{
                        color: '#C62828',
                        weight: 2,
                        dashArray: '6 4',
                        fillColor: '#E53935',
                        fillOpacity: 0.12,
                      }}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <p className="font-bold text-emergency-dark">{zone.name}</p>
                          <p>
                            {zone.hazardType} &bull; {zone.severity}
                          </p>
                          {zone.description && <p>{zone.description}</p>}
                        </div>
                      </Popup>
                    </Polygon>
                  );
                }
                if (
                  zone.centerLatitude !== null &&
                  zone.centerLongitude !== null &&
                  zone.radiusMeters
                ) {
                  return (
                    <Circle
                      key={zone.id}
                      center={[zone.centerLatitude, zone.centerLongitude]}
                      radius={zone.radiusMeters}
                      pathOptions={{
                        color: '#C62828',
                        weight: 2,
                        dashArray: '6 4',
                        fillColor: '#E53935',
                        fillOpacity: 0.12,
                      }}
                    >
                      <Popup>
                        <div className="text-xs">
                          <p className="font-bold text-emergency-dark">{zone.name}</p>
                          <p>{zone.hazardType}</p>
                        </div>
                      </Popup>
                    </Circle>
                  );
                }
                return null;
              })}

              {/* Incident Clusters (when zoomed out and cluster mode enabled) */}
              {clusters.map((cluster) => (
                <Marker
                  key={cluster.clusterId}
                  position={[cluster.latitude, cluster.longitude]}
                  icon={createClusterDivIcon(cluster.count, cluster.maxPriority)}
                  eventHandlers={{
                    click() {
                      setFocusTarget([cluster.latitude, cluster.longitude]);
                      setMapZoom(14);
                    },
                  }}
                />
              ))}

              {/* Individual Color-Coded Incident Markers */}
              {(clusters.length === 0 || mapZoom >= 13) &&
                incidents.map((inc) => {
                  const pMeta = PRIORITY_META[inc.effectiveDisplayPriority];
                  return (
                    <Marker
                      key={inc.id}
                      position={[inc.latitude, inc.longitude]}
                      icon={createPriorityDivIcon(pMeta.color, inc.verified)}
                      eventHandlers={{
                        click() {
                          setSelectedIncident(inc);
                          setActiveRoute(null);
                        },
                      }}
                    >
                      <Popup>
                        <div className="min-w-[180px] space-y-1 text-xs">
                          <p className="font-bold text-ink-primary">
                            {inc.referenceCode} &bull; {pMeta.label}
                          </p>
                          <p>{CATEGORY_LABELS[inc.category]}</p>
                          <p className="text-ink-secondary">
                            {INCIDENT_STATUS_META[inc.status].label} &bull;{' '}
                            {inc.affectedPeopleCount} affected
                          </p>
                          <p className="text-ink-secondary">
                            {formatDistance(inc.distanceMeters)}
                          </p>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}

              {/* Authorized Nearby Volunteer Locations (Coordinators/Admins only) */}
              {volunteers.map((vol) => (
                <Marker
                  key={vol.volunteerProfileId}
                  position={[vol.latitude, vol.longitude]}
                  icon={createVolunteerDivIcon()}
                >
                  <Popup>
                    <div className="text-xs">
                      <p className="font-bold text-teal-800">{vol.fullName}</p>
                      <p>Status: {vol.availability}</p>
                      <p className="text-ink-secondary">
                        Updated {new Date(vol.recordedAt).toLocaleTimeString()}
                      </p>
                    </div>
                  </Popup>
                </Marker>
              ))}

              {/* Route Preview Line */}
              {activeRoute && (
                <Polyline
                  positions={activeRoute.geometry}
                  pathOptions={{ color: '#2563EB', weight: 4, dashArray: '8 6' }}
                />
              )}

              {/* User Center Indicator */}
              {coordinates && (
                <CircleMarker
                  center={[coordinates.latitude, coordinates.longitude]}
                  radius={7}
                  pathOptions={{
                    color: '#FFFFFF',
                    weight: 2,
                    fillColor: '#2563EB',
                    fillOpacity: 1,
                  }}
                />
              )}
            </MapContainer>
          </div>
        </div>

        {/* Selected Incident Detail Slide Panel */}
        {selectedIncident && (
          <Card className="lg:col-span-4 h-fit">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-emergency-dark">
                    {selectedIncident.referenceCode}
                  </p>
                  <CardTitle className="mt-0.5 text-lg">
                    {CATEGORY_LABELS[selectedIncident.category]}
                  </CardTitle>
                  <CardDescription>
                    Submitted {new Date(selectedIncident.createdAt).toLocaleString()}
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSelectedIncident(null);
                    setActiveRoute(null);
                  }}
                >
                  Close
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <span
                  style={{
                    backgroundColor:
                      PRIORITY_META[selectedIncident.effectiveDisplayPriority].bgHex,
                    color:
                      PRIORITY_META[selectedIncident.effectiveDisplayPriority].textHex,
                  }}
                  className="rounded-full px-3 py-1 text-xs font-bold"
                >
                  {PRIORITY_META[selectedIncident.effectiveDisplayPriority].label}
                </span>
                <Badge tone="slate">
                  {INCIDENT_STATUS_META[selectedIncident.status].label}
                </Badge>
                <Badge tone={selectedIncident.verified ? 'green' : 'yellow'}>
                  {selectedIncident.verified ? 'Verified' : 'Unverified'}
                </Badge>
              </div>

              <div className="space-y-2 rounded-xl bg-surface-secondary p-3.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-ink-secondary">Approximate Distance</span>
                  <span className="font-semibold text-ink-primary">
                    {formatDistance(selectedIncident.distanceMeters)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-secondary">People Affected</span>
                  <span className="font-semibold text-ink-primary">
                    {selectedIncident.affectedPeopleCount}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-secondary">Coordinate Precision</span>
                  <span className="font-semibold text-ink-primary">
                    {selectedIncident.isExactCoordinates
                      ? 'Exact GPS (Operational)'
                      : 'Approximate (~550m)'}
                  </span>
                </div>
                {isOperationalUser && (
                  <div className="flex justify-between">
                    <span className="text-ink-secondary">Assigned Volunteer</span>
                    <span className="font-semibold text-ink-primary">
                      {selectedIncident.assignedVolunteerName ?? 'Unassigned'}
                    </span>
                  </div>
                )}
              </div>

              {activeRoute && (
                <Alert variant="info" className="text-xs">
                  Route preview ({activeRoute.provider}):{' '}
                  <strong>{(activeRoute.distanceMeters / 1000).toFixed(1)} km</strong> &bull;
                  Est. {Math.max(1, Math.round(activeRoute.durationSeconds / 60))} min
                </Alert>
              )}

              <div className="flex flex-wrap gap-2">
                {user && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={routeMutation.isPending}
                    onClick={() => routeMutation.mutate(selectedIncident)}
                  >
                    <Navigation className="h-3.5 w-3.5 text-priority-low" />
                    {routeMutation.isPending ? 'Calculating...' : 'Preview Route'}
                  </Button>
                )}

                {isOperationalUser && selectedIncident.status === IncidentStatus.OPEN && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={verifyMutation.isPending}
                    onClick={() => verifyMutation.mutate(selectedIncident.id)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Verify Report
                  </Button>
                )}

                {isOperationalUser && (
                  <Link to={`/incidents/${selectedIncident.id}`}>
                    <Button size="sm" variant="secondary">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Open Full Case
                    </Button>
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Map Legend */}
      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-semibold uppercase tracking-wider text-ink-secondary">
              Map Legend:
            </span>
            {Object.values(IncidentPriority).map((priority) => (
              <span key={priority} className="inline-flex items-center gap-1.5">
                <span
                  className="h-3 w-3 rounded-full border border-white shadow-sm"
                  style={{ backgroundColor: PRIORITY_META[priority].color }}
                />
                <span>{PRIORITY_META[priority].label}</span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-purple-600/50" />
              <span>Incident Density Heatmap</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 border-2 border-dashed border-emergency-dark bg-emergency/15" />
              <span>Affected Zone</span>
            </span>
            {isOperationalUser && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-teal-600" />
                <span>Verified Volunteer</span>
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
