import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  MapPin,
  Megaphone,
  Package,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  AnalyticsOverviewDto,
  HazardType,
  IncidentCategory,
  IncidentDto,
  IncidentPriority,
  IncidentStatus,
  PaginationMeta,
  REALTIME_EVENTS,
  ResourceInventoryDto,
  RoleCode,
  VolunteerMatchCandidateDto,
  VolunteerProfileDetailDto,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import {
  CATEGORY_LABELS,
  cn,
  INCIDENT_STATUS_META,
  PRIORITY_META,
} from '@resqnet/ui';
import { apiRequest } from '@/lib/api-client';
import { getRealtimeSocket } from '@/lib/socket-client';
import { EmergencyMapView } from '@/components/map/EmergencyMapView';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { AnalyticsPanel } from './AnalyticsPanel';
import { ResourcesPanel } from './ResourcesPanel';

type CommandTab = 'operations' | 'resources' | 'analytics' | 'volunteers';

export function CoordinatorWorkspacePage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<CommandTab>('operations');

  // Left-panel incident filters & selected incident
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);

  // Right-panel controls
  const [overridePriority, setOverridePriority] = useState<IncidentPriority>(
    IncidentPriority.CRITICAL,
  );
  const [overrideReason, setOverrideReason] = useState('');
  const [resolveNote, setResolveNote] = useState('');
  const [dispatchConfirmed, setDispatchConfirmed] = useState(true);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Zone & Broadcast forms
  const [zoneName, setZoneName] = useState('');
  const [zoneHazard, setZoneHazard] = useState<HazardType>(HazardType.FLOOD);
  const [zoneLat, setZoneLat] = useState(19.076);
  const [zoneLng, setZoneLng] = useState(72.8777);
  const [zoneRadiusMeters, setZoneRadiusMeters] = useState(2500);

  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastRole, setBroadcastRole] = useState<RoleCode>(RoleCode.VOLUNTEER);

  const analyticsQuery = useQuery({
    queryKey: ['analytics', 'overview'],
    queryFn: () => apiRequest<AnalyticsOverviewDto>('/analytics/overview'),
  });

  const incidentsQuery = useQuery({
    queryKey: [
      'coordinator',
      'incidents',
      categoryFilter,
      priorityFilter,
      statusFilter,
      searchFilter,
    ],
    queryFn: () => {
      const p = new URLSearchParams({ limit: '50' });
      if (categoryFilter) p.set('category', categoryFilter);
      if (priorityFilter) p.set('priority', priorityFilter);
      if (statusFilter) p.set('status', statusFilter);
      if (searchFilter.trim()) p.set('search', searchFilter.trim());
      return apiRequest<{ items: IncidentDto[]; pagination: PaginationMeta }>(
        `/incidents?${p.toString()}`,
      );
    },
  });

  const matchesQuery = useQuery({
    queryKey: ['coordinator', 'matches', selectedIncidentId],
    queryFn: () =>
      apiRequest<VolunteerMatchCandidateDto[]>(
        `/matching/incidents/${selectedIncidentId}`,
      ),
    enabled: Boolean(selectedIncidentId),
  });

  const nearbyResourcesQuery = useQuery({
    queryKey: ['coordinator', 'nearby-resources', selectedIncidentId],
    queryFn: () =>
      apiRequest<ResourceInventoryDto[]>(
        `/resources/nearby?incidentId=${selectedIncidentId}&radiusKm=35`,
      ),
    enabled: Boolean(selectedIncidentId),
  });

  const volunteersQuery = useQuery({
    queryKey: ['coordinator', 'volunteers'],
    queryFn: () =>
      apiRequest<{ items: VolunteerProfileDetailDto[]; pagination: PaginationMeta }>(
        '/volunteers?limit=25',
      ),
  });

  useEffect(() => {
    const socket = getRealtimeSocket();
    if (!socket) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['coordinator'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    };
    socket.on(REALTIME_EVENTS.INCIDENT_CREATED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_UPDATED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_VERIFIED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_PRIORITY_CHANGED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_ASSIGNED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_RESOLVED, refresh);
    return () => {
      socket.off(REALTIME_EVENTS.INCIDENT_CREATED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_UPDATED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_VERIFIED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_PRIORITY_CHANGED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_ASSIGNED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_RESOLVED, refresh);
    };
  }, [queryClient]);

  const incidents = incidentsQuery.data?.items ?? [];
  const selectedIncident =
    incidents.find((i) => i.id === selectedIncidentId) ?? incidents[0] ?? null;

  useEffect(() => {
    if (!selectedIncidentId && incidents[0]) {
      setSelectedIncidentId(incidents[0].id);
    }
  }, [incidents, selectedIncidentId]);

  const verifyMutation = useMutation({
    mutationFn: (incidentId: string) =>
      apiRequest(`/incidents/${incidentId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Verified from Coordinator Command Center' }),
      }),
    onSuccess: () => {
      setActionBanner('Incident verified and queued for responder dispatch.');
      void queryClient.invalidateQueries({ queryKey: ['coordinator'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['map'] });
    },
  });

  const overrideMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/incidents/${selectedIncident!.id}/priority`, {
        method: 'PATCH',
        body: JSON.stringify({
          priority: overridePriority,
          reason: overrideReason,
        }),
      }),
    onSuccess: () => {
      setOverrideReason('');
      setActionBanner('Priority override persisted and audited.');
      void queryClient.invalidateQueries({ queryKey: ['coordinator'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });

  const resolveMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/incidents/${selectedIncident!.id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: IncidentStatus.RESOLVED,
          note: resolveNote,
        }),
      }),
    onSuccess: () => {
      setResolveNote('');
      setActionBanner('Incident marked RESOLVED with coordinator confirmation.');
      void queryClient.invalidateQueries({ queryKey: ['coordinator'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });

  const assignMutation = useMutation({
    mutationFn: (volunteerProfileId: string) =>
      apiRequest('/assignments', {
        method: 'POST',
        body: JSON.stringify({
          incidentId: selectedIncident!.id,
          volunteerProfileId,
          coordinatorConfirmed: dispatchConfirmed,
        }),
      }),
    onSuccess: () => {
      setActionBanner('Volunteer assigned and notified via real-time dispatch.');
      void queryClient.invalidateQueries({ queryKey: ['coordinator'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });

  const createZoneMutation = useMutation({
    mutationFn: () =>
      apiRequest('/map/zones', {
        method: 'POST',
        body: JSON.stringify({
          name: zoneName,
          hazardType: zoneHazard,
          severity: IncidentPriority.HIGH,
          centerLatitude: Number(zoneLat),
          centerLongitude: Number(zoneLng),
          radiusMeters: Number(zoneRadiusMeters),
        }),
      }),
    onSuccess: () => {
      setZoneName('');
      setActionBanner('Affected disaster zone created on the live map.');
      void queryClient.invalidateQueries({ queryKey: ['map'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });

  const verifyVolunteerMutation = useMutation({
    mutationFn: ({
      volunteerId,
      status,
    }: {
      volunteerId: string;
      status:
        | VolunteerVerificationStatus.VERIFIED
        | VolunteerVerificationStatus.REJECTED
        | VolunteerVerificationStatus.SUSPENDED;
    }) =>
      apiRequest(`/volunteers/${volunteerId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['coordinator', 'volunteers'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });

  const broadcastMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ sentCount: number }>('/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          title: broadcastTitle,
          body: broadcastBody,
          targetRoles: [broadcastRole],
        }),
      }),
    onSuccess: (res) => {
      setBroadcastTitle('');
      setBroadcastBody('');
      setActionBanner(`Broadcast alert sent to ${res.sentCount} user(s).`);
    },
  });

  const stats = analyticsQuery.data?.headerStats;
  const volunteersList = volunteersQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      {/* Header & Real Database KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">
            Coordinator Command Center
          </h1>
          <p className="text-sm text-ink-secondary">
            Live multi-incident triage, PostGIS dispatch, resource tracking, and analytics.
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1">
          {[
            { id: 'operations' as const, label: 'Command Map & Queue', icon: Activity },
            { id: 'resources' as const, label: 'Resources', icon: Package },
            { id: 'analytics' as const, label: 'Analytics & Reports', icon: BarChart3 },
            { id: 'volunteers' as const, label: 'Volunteers & Alerts', icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
                  activeTab === tab.id
                    ? 'bg-emergency text-white'
                    : 'text-ink-secondary hover:bg-surface-secondary',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 7 Real Database Header Statistics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: 'Total Incidents', value: stats?.totalIncidents, tone: 'text-ink-primary' },
          { label: 'Critical', value: stats?.criticalIncidents, tone: 'text-priority-critical' },
          { label: 'High Priority', value: stats?.highPriorityIncidents, tone: 'text-priority-high' },
          { label: 'Unverified', value: stats?.unverifiedReports, tone: 'text-priority-unverified' },
          { label: 'Available Vols', value: stats?.availableVolunteers, tone: 'text-status-success' },
          { label: 'Active Assigns', value: stats?.activeAssignments, tone: 'text-priority-low' },
          { label: 'Resolved', value: stats?.resolvedIncidents, tone: 'text-status-success' },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
              {kpi.label}
            </p>
            <p className={cn('mt-1 text-2xl font-extrabold', kpi.tone)}>
              {analyticsQuery.isLoading ? '—' : (kpi.value ?? 0)}
            </p>
          </Card>
        ))}
      </div>

      {actionBanner && <Alert variant="success">{actionBanner}</Alert>}

      {/* TAB 1: 3-Column Operations Command Center */}
      {activeTab === 'operations' && (
        <div className="grid gap-4 xl:grid-cols-12">
          {/* LEFT: Filters & Prioritized Incident Queue */}
          <Card className="xl:col-span-3 flex flex-col">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Incident Queue ({incidents.length})</CardTitle>
              <CardDescription>Prioritized by urgency, score, then wait time</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 flex-1">
              <div className="space-y-2">
                <Input
                  placeholder="Search reference or description..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="h-9 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Queue category filter"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="h-9 rounded-xl border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="">All Categories</option>
                    {Object.values(IncidentCategory).map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Queue priority filter"
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    className="h-9 rounded-xl border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="">All Priorities</option>
                    {Object.values(IncidentPriority).map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_META[p].label}
                      </option>
                    ))}
                  </select>
                </div>
                <select
                  aria-label="Queue status filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="">All Statuses</option>
                  {Object.values(IncidentStatus).map((s) => (
                    <option key={s} value={s}>
                      {INCIDENT_STATUS_META[s].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
                {incidentsQuery.isLoading ? (
                  <p className="text-xs text-ink-secondary">Loading queue...</p>
                ) : incidents.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-ink-secondary">
                    No incidents match current filters.
                  </p>
                ) : (
                  incidents.map((inc) => {
                    const pMeta = PRIORITY_META[inc.priority];
                    const isSelected = selectedIncident?.id === inc.id;
                    return (
                      <button
                        key={inc.id}
                        type="button"
                        onClick={() => setSelectedIncidentId(inc.id)}
                        className={cn(
                          'w-full rounded-xl border p-3 text-left text-xs transition-colors',
                          isSelected
                            ? 'border-emergency bg-emergency-soft/70'
                            : 'border-slate-200 bg-white hover:bg-surface-secondary',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-emergency-dark">
                            {inc.referenceCode}
                          </span>
                          <span
                            style={{ backgroundColor: pMeta.bgHex, color: pMeta.textHex }}
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          >
                            {pMeta.label}
                          </span>
                        </div>
                        <p className="mt-1 font-semibold text-ink-primary line-clamp-1">
                          {inc.title ?? CATEGORY_LABELS[inc.category]}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-secondary">
                          {INCIDENT_STATUS_META[inc.status].label} &bull;{' '}
                          {inc.affectedPeopleCount} affected
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>

          {/* CENTER: Live Geographical Map & Zone Controls */}
          <div className="xl:col-span-5 space-y-4">
            <EmergencyMapView compact />

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <MapPin className="h-4 w-4 text-emergency" />
                  Create Affected Disaster Zone
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-4">
                <Input
                  placeholder="Zone name"
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  className="sm:col-span-2 h-9 text-xs"
                />
                <select
                  value={zoneHazard}
                  onChange={(e) => setZoneHazard(e.target.value as HazardType)}
                  className="h-9 rounded-xl border border-slate-300 bg-white px-2 text-xs"
                >
                  {Object.values(HazardType).map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  disabled={zoneName.trim().length < 3 || createZoneMutation.isPending}
                  onClick={() => createZoneMutation.mutate()}
                >
                  Add Zone
                </Button>
                <Input
                  type="number"
                  step="0.001"
                  value={zoneLat}
                  onChange={(e) => setZoneLat(Number(e.target.value))}
                  aria-label="Zone latitude"
                  className="h-8 text-xs"
                />
                <Input
                  type="number"
                  step="0.001"
                  value={zoneLng}
                  onChange={(e) => setZoneLng(Number(e.target.value))}
                  aria-label="Zone longitude"
                  className="h-8 text-xs"
                />
                <Input
                  type="number"
                  value={zoneRadiusMeters}
                  onChange={(e) => setZoneRadiusMeters(Number(e.target.value))}
                  aria-label="Zone radius meters"
                  className="h-8 text-xs sm:col-span-2"
                />
              </CardContent>
            </Card>
          </div>

          {/* RIGHT: Selected Incident Details, Suggested Volunteers, Nearby Resources */}
          <div className="xl:col-span-4 space-y-4">
            {!selectedIncident ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-ink-secondary">
                  Select an incident from the queue to verify, assign volunteers, or view
                  nearby relief resources.
                </CardContent>
              </Card>
            ) : (
              <>
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-emergency-dark">
                          {selectedIncident.referenceCode}
                        </p>
                        <CardTitle className="text-base">
                          {selectedIncident.title ??
                            CATEGORY_LABELS[selectedIncident.category]}
                        </CardTitle>
                      </div>
                      <Link to={`/incidents/${selectedIncident.id}`}>
                        <Button size="sm" variant="ghost">
                          Full Case
                        </Button>
                      </Link>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <p className="text-ink-primary">{selectedIncident.description}</p>

                    <div className="flex flex-wrap gap-1.5">
                      {selectedIncident.status === IncidentStatus.OPEN && (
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
                    </div>

                    {/* Priority Override */}
                    <div className="rounded-xl bg-surface-secondary p-3 space-y-2">
                      <p className="font-semibold text-ink-primary flex items-center gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5 text-emergency" />
                        Priority Override
                      </p>
                      <div className="flex gap-2">
                        <select
                          value={overridePriority}
                          onChange={(e) =>
                            setOverridePriority(e.target.value as IncidentPriority)
                          }
                          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs"
                        >
                          {Object.values(IncidentPriority).map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        <Input
                          placeholder="Reason (min 5 chars)"
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                          className="h-8 text-xs"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={
                            overrideReason.trim().length < 5 || overrideMutation.isPending
                          }
                          onClick={() => overrideMutation.mutate()}
                        >
                          Apply
                        </Button>
                      </div>
                    </div>

                    {/* Resolve Confirmation */}
                    {selectedIncident.status === IncidentStatus.ASSISTANCE_PROVIDED && (
                      <div className="rounded-xl border border-green-200 bg-green-50 p-3 space-y-2">
                        <p className="font-semibold text-green-900">
                          Confirm Final Resolution
                        </p>
                        <div className="flex gap-2">
                          <Input
                            placeholder="Resolution confirmation note"
                            value={resolveNote}
                            onChange={(e) => setResolveNote(e.target.value)}
                            className="h-8 text-xs"
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={
                              resolveNote.trim().length < 5 || resolveMutation.isPending
                            }
                            onClick={() => resolveMutation.mutate()}
                          >
                            Resolve
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Suggested Volunteers */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Suggested Eligible Volunteers</CardTitle>
                    <CardDescription>
                      <label className="inline-flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={dispatchConfirmed}
                          onChange={(e) => setDispatchConfirmed(e.target.checked)}
                          className="accent-emergency"
                        />
                        Coordinator dispatch confirmation
                      </label>
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {matchesQuery.isLoading ? (
                      <p className="text-ink-secondary">Ranking candidates...</p>
                    ) : (matchesQuery.data?.length ?? 0) === 0 ? (
                      <p className="text-ink-secondary">No candidates found.</p>
                    ) : (
                      matchesQuery.data?.slice(0, 4).map((cand) => (
                        <div
                          key={cand.volunteerProfileId}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-ink-primary">{cand.fullName}</p>
                            <p className="text-[11px] text-ink-secondary">
                              Score {cand.totalScore}/100
                              {cand.distanceKm !== null ? ` • ${cand.distanceKm}km` : ''}
                            </p>
                            {!cand.eligible && cand.ineligibleReason && (
                              <p className="text-[11px] text-priority-critical">
                                {cand.ineligibleReason}
                              </p>
                            )}
                          </div>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={!cand.eligible || assignMutation.isPending}
                            onClick={() => assignMutation.mutate(cand.volunteerProfileId)}
                          >
                            Assign
                          </Button>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Nearby Relevant Resources */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Nearby Relief Resources</CardTitle>
                    <CardDescription>Matched within 35 km via PostGIS</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {nearbyResourcesQuery.isLoading ? (
                      <p className="text-ink-secondary">Searching nearby depots...</p>
                    ) : (nearbyResourcesQuery.data?.length ?? 0) === 0 ? (
                      <p className="text-ink-secondary">
                        No nearby stock matched this incident category.
                      </p>
                    ) : (
                      nearbyResourcesQuery.data?.slice(0, 4).map((res) => (
                        <div
                          key={res.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-ink-primary">{res.resourceName}</p>
                            <p className="text-[11px] text-ink-secondary">
                              {res.locationName} ({res.quantity} {res.unit})
                            </p>
                          </div>
                          <Badge tone="green">
                            {res.distanceKm !== null ? `${res.distanceKm} km` : 'Local'}
                          </Badge>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Resources Management */}
      {activeTab === 'resources' && <ResourcesPanel />}

      {/* TAB 3: Analytics & Reports */}
      {activeTab === 'analytics' && (
        <AnalyticsPanel
          analytics={analyticsQuery.data}
          isLoading={analyticsQuery.isLoading}
        />
      )}

      {/* TAB 4: Volunteer Verifications & Emergency Broadcast */}
      {activeTab === 'volunteers' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Megaphone className="h-4 w-4 text-emergency" />
                Send Operational Notification Broadcast
              </CardTitle>
              <CardDescription>
                Dispatch targeted alerts via in-app, Socket.IO, and push channels.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="bc-role">Target Role</Label>
                <select
                  id="bc-role"
                  value={broadcastRole}
                  onChange={(e) => setBroadcastRole(e.target.value as RoleCode)}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value={RoleCode.VOLUNTEER}>All Active Volunteers</option>
                  <option value={RoleCode.COORDINATOR}>All Coordinators</option>
                  <option value={RoleCode.CITIZEN}>All Citizens</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="bc-title">Alert Title</Label>
                <Input
                  id="bc-title"
                  placeholder="Sector 4 Flood Evacuation Advisory"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bc-body">Message</Label>
                <textarea
                  id="bc-body"
                  rows={3}
                  value={broadcastBody}
                  onChange={(e) => setBroadcastBody(e.target.value)}
                  placeholder="Provide clear instructions for responders or residents..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"
                />
              </div>
              <Button
                type="button"
                className="w-full"
                disabled={
                  broadcastTitle.trim().length < 3 ||
                  broadcastBody.trim().length < 5 ||
                  broadcastMutation.isPending
                }
                onClick={() => broadcastMutation.mutate()}
              >
                {broadcastMutation.isPending ? 'Sending Broadcast...' : 'Send Alert Broadcast'}
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="h-4 w-4 text-emergency" />
                Volunteer Verification Roster ({volunteersList.length})
              </CardTitle>
              <CardDescription>
                Approve or suspend volunteer credentials. Identity files remain private.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {volunteersList.length === 0 ? (
                <p className="text-sm text-ink-secondary">No volunteers registered yet.</p>
              ) : (
                volunteersList.map((vol) => (
                  <div
                    key={vol.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink-primary">
                          {vol.fullName}
                        </span>
                        <Badge
                          tone={
                            vol.verificationStatus === VolunteerVerificationStatus.VERIFIED
                              ? 'green'
                              : vol.verificationStatus === VolunteerVerificationStatus.PENDING
                                ? 'yellow'
                                : 'red'
                          }
                        >
                          {vol.verificationStatus}
                        </Badge>
                      </div>
                      <p className="text-ink-secondary">
                        {vol.city ?? 'Unset'}, {vol.region ?? 'Unset'} &bull; Docs:{' '}
                        {vol.verifications.length}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {vol.verificationStatus !== VolunteerVerificationStatus.VERIFIED && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() =>
                            verifyVolunteerMutation.mutate({
                              volunteerId: vol.id,
                              status: VolunteerVerificationStatus.VERIFIED,
                            })
                          }
                        >
                          Verify
                        </Button>
                      )}
                      {vol.verificationStatus === VolunteerVerificationStatus.VERIFIED && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            verifyVolunteerMutation.mutate({
                              volunteerId: vol.id,
                              status: VolunteerVerificationStatus.SUSPENDED,
                            })
                          }
                        >
                          Suspend
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
