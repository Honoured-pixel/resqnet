import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  IncidentDto,
  IncidentStatus,
  REALTIME_EVENTS,
} from '@resqnet/shared-types';
import {
  CATEGORY_LABELS,
  INCIDENT_STATUS_META,
  PRIORITY_META,
} from '@resqnet/ui';
import { apiRequest } from '@/lib/api-client';
import { webEnv } from '@/lib/env';
import { getRealtimeSocket } from '@/lib/socket-client';
import { useAuthStore } from '@/stores/auth.store';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

export function IncidentConfirmationPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((s) => s.accessToken);
  const justSubmitted = Boolean(
    (location.state as { justSubmitted?: boolean } | null)?.justSubmitted,
  );

  const [updateNote, setUpdateNote] = useState('');
  const [peopleCount, setPeopleCount] = useState<number | ''>('');
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});

  const incidentQuery = useQuery({
    queryKey: ['incidents', id],
    queryFn: () => apiRequest<IncidentDto>(`/incidents/${id}`),
    enabled: Boolean(id),
  });

  useEffect(() => {
    const socket = getRealtimeSocket();
    if (!socket || !id) return;

    socket.emit('incident:subscribe', { incidentId: id });
    const refresh = (payload: { incidentId?: string }) => {
      if (!payload?.incidentId || payload.incidentId === id) {
        void queryClient.invalidateQueries({ queryKey: ['incidents', id] });
      }
    };

    socket.on(REALTIME_EVENTS.INCIDENT_UPDATED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_VERIFIED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_PRIORITY_CHANGED, refresh);
    socket.on(REALTIME_EVENTS.INCIDENT_RESOLVED, refresh);

    return () => {
      socket.off(REALTIME_EVENTS.INCIDENT_UPDATED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_VERIFIED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_PRIORITY_CHANGED, refresh);
      socket.off(REALTIME_EVENTS.INCIDENT_RESOLVED, refresh);
    };
  }, [id, queryClient]);

  // Securely fetch authorized incident photographs with Bearer header
  useEffect(() => {
    const attachments = incidentQuery.data?.attachments ?? [];
    if (!accessToken || !id || attachments.length === 0) return;

    const createdUrls: string[] = [];
    let cancelled = false;

    void Promise.all(
      attachments.map(async (att) => {
        const fileName = att.key.split('/').pop();
        if (!fileName) return;
        const resp = await fetch(
          `${webEnv.apiBaseUrl}/incidents/${id}/attachments/${fileName}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            credentials: 'include',
          },
        );
        if (!resp.ok || cancelled) return;
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        createdUrls.push(url);
        if (!cancelled) {
          setPhotoUrls((prev) => ({ ...prev, [att.key]: url }));
        }
      }),
    );

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [accessToken, id, incidentQuery.data?.attachments]);

  const updateMutation = useMutation({
    mutationFn: () =>
      apiRequest<IncidentDto>(`/incidents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(peopleCount !== '' ? { affectedPeopleCount: Number(peopleCount) } : {}),
          note: updateNote || 'Additional details provided by citizen',
        }),
      }),
    onSuccess: () => {
      setUpdateNote('');
      setPeopleCount('');
      void queryClient.invalidateQueries({ queryKey: ['incidents', id] });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      apiRequest<IncidentDto>(`/incidents/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      }),
    onSuccess: () => {
      setShowCancelBox(false);
      void queryClient.invalidateQueries({ queryKey: ['incidents', id] });
    },
  });

  if (incidentQuery.isLoading) {
    return <p className="py-10 text-center text-sm text-ink-secondary">Loading incident...</p>;
  }

  if (incidentQuery.isError || !incidentQuery.data) {
    return (
      <Alert variant="emergency">
        Unable to load this SOS incident. You may not be authorized or the incident does not exist.
      </Alert>
    );
  }

  const inc = incidentQuery.data;
  const priorityMeta = PRIORITY_META[inc.priority];
  const statusMeta = INCIDENT_STATUS_META[inc.status];
  const canEdit = [
    IncidentStatus.OPEN,
    IncidentStatus.VERIFIED,
    IncidentStatus.NEEDS_REVIEW,
  ].includes(inc.status);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {justSubmitted && (
        <Alert variant="success" className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-status-success" />
          <div>
            <p className="font-bold">SOS Confirmed on ResQNet Server</p>
            <p className="text-xs">
              Reference ID <strong>{inc.referenceCode}</strong> has been persisted and
              broadcast to authorized coordinators.
            </p>
          </div>
        </Alert>
      )}

      {/* Header Summary */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                Incident Reference: {inc.referenceCode}
              </p>
              <CardTitle className="mt-1 text-xl">
                {inc.title ?? CATEGORY_LABELS[inc.category]}
              </CardTitle>
              <CardDescription>
                Submitted {new Date(inc.createdAt).toLocaleString()} &bull;{' '}
                {CATEGORY_LABELS[inc.category]}
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                style={{ backgroundColor: priorityMeta.bgHex, color: priorityMeta.textHex }}
                className="inline-flex items-center rounded-full px-3 py-1 text-xs font-bold"
              >
                {priorityMeta.label} Priority ({Math.round(inc.calculatedPriorityScore)}/100)
              </span>
              <Badge tone="slate">{statusMeta.label}</Badge>
              <Badge tone={inc.verifiedAt ? 'green' : 'yellow'}>
                {inc.verifiedAt ? 'Coordinator Verified' : 'Pending Verification'}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-ink-primary">{inc.description}</p>

          <div className="grid gap-3 rounded-xl bg-surface-secondary p-4 text-xs sm:grid-cols-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emergency" />
              <span>
                <strong>{inc.affectedPeopleCount}</strong> people affected
              </span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-emergency" />
              <span>
                {inc.location
                  ? `${inc.location.latitude.toFixed(5)}, ${inc.location.longitude.toFixed(5)}`
                  : 'No location'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emergency" />
              <span>Medical Urgency: {inc.medicalUrgency}</span>
            </div>
          </div>

          {inc.location?.addressText && (
            <p className="text-xs text-ink-secondary">
              Address: {inc.location.addressText}
              {inc.location.landmark ? ` (${inc.location.landmark})` : ''}
            </p>
          )}

          {inc.priorityBreakdown && inc.priorityBreakdown.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                Transparent Priority Factors
              </p>
              <div className="flex flex-wrap gap-2">
                {inc.priorityBreakdown.map((factor) => (
                  <span
                    key={factor.factor}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-ink-secondary"
                    title={factor.detail}
                  >
                    {factor.detail} (+{factor.points})
                  </span>
                ))}
              </div>
            </div>
          )}

          {inc.activeAssignment && (
            <Alert variant="info">
              Assigned Responder: <strong>{inc.activeAssignment.volunteerName}</strong> (
              {inc.activeAssignment.status})
            </Alert>
          )}

          {inc.attachments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                Supporting Photographs
              </p>
              <div className="flex flex-wrap gap-3">
                {inc.attachments.map((att) =>
                  photoUrls[att.key] ? (
                    <img
                      key={att.key}
                      src={photoUrls[att.key]}
                      alt={att.originalName}
                      className="h-28 w-28 rounded-xl border border-slate-200 object-cover"
                    />
                  ) : (
                    <div
                      key={att.key}
                      className="flex h-28 w-28 items-center justify-center rounded-xl border border-slate-200 bg-surface-secondary text-xs text-ink-secondary"
                    >
                      Loading photo...
                    </div>
                  ),
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Citizen Update & Cancel Controls */}
      {canEdit && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Update or Cancel SOS Request</CardTitle>
            <CardDescription>
              Provide situation updates for coordinators or cancel if official assistance arrived.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="upd-note">Situation Update Note</Label>
                <Input
                  id="upd-note"
                  placeholder="e.g., Moved to roof, water still rising"
                  value={updateNote}
                  onChange={(e) => setUpdateNote(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="upd-people">Affected People</Label>
                <Input
                  id="upd-people"
                  type="number"
                  min={1}
                  placeholder={String(inc.affectedPeopleCount)}
                  value={peopleCount}
                  onChange={(e) =>
                    setPeopleCount(e.target.value === '' ? '' : Number(e.target.value))
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="primary"
                disabled={updateMutation.isPending || (!updateNote && peopleCount === '')}
                onClick={() => updateMutation.mutate()}
              >
                {updateMutation.isPending ? 'Saving Update...' : 'Post Situation Update'}
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCancelBox((v) => !v)}
              >
                <XCircle className="h-4 w-4 text-emergency" />
                Cancel SOS
              </Button>
            </div>

            {showCancelBox && (
              <div className="rounded-xl border border-red-200 bg-emergency-soft/50 p-4 space-y-3">
                <Label htmlFor="cancel-reason">Cancellation Reason</Label>
                <Input
                  id="cancel-reason"
                  placeholder="e.g., Official ambulance arrived and transported patient"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  disabled={cancelReason.trim().length < 3 || cancelMutation.isPending}
                  onClick={() => cancelMutation.mutate()}
                >
                  Confirm Cancel Request
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-emergency" />
            Incident Status History
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-3">
            {inc.updates?.map((upd) => (
              <li
                key={upd.id}
                className="flex flex-wrap items-start justify-between gap-2 border-l-2 border-emergency pl-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-ink-primary">
                    {upd.newStatus ? `Status: ${upd.newStatus}` : 'Details Updated'}
                    {upd.newPriority ? ` • Priority: ${upd.newPriority}` : ''}
                  </p>
                  {upd.note && <p className="mt-0.5 text-ink-secondary">{upd.note}</p>}
                </div>
                <span className="text-ink-secondary">
                  {new Date(upd.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div>
        <Link to="/incidents">
          <Button variant="outline">Back to My SOS Reports</Button>
        </Link>
      </div>
    </div>
  );
}
