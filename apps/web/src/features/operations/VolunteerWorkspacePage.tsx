import { ChangeEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  LocateFixed,
  MapPin,
  Navigation,
  ShieldCheck,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  AssignmentDto,
  AssignmentStatus,
  REALTIME_EVENTS,
  SkillDto,
  VolunteerAvailability,
  VolunteerProfileDetailDto,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import { CATEGORY_LABELS, cn, PRIORITY_META } from '@resqnet/ui';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { webEnv } from '@/lib/env';
import { getRealtimeSocket } from '@/lib/socket-client';
import { useGeolocation } from '@/hooks/useGeolocation';
import { useAuthStore } from '@/stores/auth.store';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

const RESOURCE_PRESETS = [
  'First Aid Kit',
  '4x4 Vehicle',
  'Drinking Water Stock',
  'Inflatable Rescue Boat',
  'Portable Generator',
  'Emergency Blankets',
];

export function VolunteerWorkspacePage() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const queryClient = useQueryClient();
  const { coordinates, isLocating, requestLocation } = useGeolocation();

  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [maxRadiusKm, setMaxRadiusKm] = useState(15);
  const [bio, setBio] = useState('');
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [selectedResources, setSelectedResources] = useState<string[]>([]);
  const [locationConsent, setLocationConsent] = useState(false);
  const [docType, setDocType] = useState('GOVERNMENT_ID');
  const [docUploadMsg, setDocUploadMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [declineTargetId, setDeclineTargetId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [safetyTargetId, setSafetyTargetId] = useState<string | null>(null);
  const [safetyNote, setSafetyNote] = useState('');

  const profileQuery = useQuery({
    queryKey: ['volunteer', 'me'],
    queryFn: () => apiRequest<VolunteerProfileDetailDto>('/volunteers/me'),
  });

  const skillsQuery = useQuery({
    queryKey: ['volunteers', 'skills'],
    queryFn: () => apiRequest<SkillDto[]>('/volunteers/skills'),
  });

  const assignmentsQuery = useQuery({
    queryKey: ['volunteer', 'assignments'],
    queryFn: () => apiRequest<AssignmentDto[]>('/assignments/my'),
  });

  useEffect(() => {
    const p = profileQuery.data;
    if (!p) return;
    setCity(p.city ?? '');
    setRegion(p.region ?? '');
    setMaxRadiusKm(p.maxRadiusKm ?? 15);
    setBio(p.bio ?? '');
    setSelectedSkillIds(p.skills.map((s) => s.skillId));
    setSelectedResources(p.availableResources ?? []);
    setLocationConsent(p.locationSharingConsent);
  }, [profileQuery.data]);

  useEffect(() => {
    const socket = getRealtimeSocket();
    if (!socket) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['volunteer', 'assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['volunteer', 'me'] });
    };
    socket.on(REALTIME_EVENTS.INCIDENT_ASSIGNED, refresh);
    socket.on(REALTIME_EVENTS.ASSIGNMENT_ACCEPTED, refresh);
    socket.on(REALTIME_EVENTS.ASSIGNMENT_DECLINED, refresh);
    socket.on(REALTIME_EVENTS.ASSIGNMENT_EN_ROUTE, refresh);
    return () => {
      socket.off(REALTIME_EVENTS.INCIDENT_ASSIGNED, refresh);
      socket.off(REALTIME_EVENTS.ASSIGNMENT_ACCEPTED, refresh);
      socket.off(REALTIME_EVENTS.ASSIGNMENT_DECLINED, refresh);
      socket.off(REALTIME_EVENTS.ASSIGNMENT_EN_ROUTE, refresh);
    };
  }, [queryClient]);

  const availabilityMutation = useMutation({
    mutationFn: (payload: {
      availability: VolunteerAvailability;
      locationSharingConsent?: boolean;
    }) =>
      apiRequest<VolunteerProfileDetailDto>('/volunteers/me/availability', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setFeedbackMsg('Duty availability updated.');
      void queryClient.invalidateQueries({ queryKey: ['volunteer', 'me'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to update availability.',
      );
    },
  });

  const locationPingMutation = useMutation({
    mutationFn: (coords: { latitude: number; longitude: number; accuracyMeters?: number }) =>
      apiRequest('/volunteers/me/location', {
        method: 'POST',
        body: JSON.stringify(coords),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setFeedbackMsg('Duty GPS coordinates transmitted to authorized coordinators.');
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to transmit GPS location.',
      );
    },
  });

  const onboardingMutation = useMutation({
    mutationFn: () =>
      apiRequest<VolunteerProfileDetailDto>('/volunteers/me/onboarding', {
        method: 'PUT',
        body: JSON.stringify({
          city: city.trim(),
          region: region.trim(),
          baseLatitude: coordinates?.latitude ?? profileQuery.data?.baseLatitude ?? 19.076,
          baseLongitude: coordinates?.longitude ?? profileQuery.data?.baseLongitude ?? 72.8777,
          maxRadiusKm: Number(maxRadiusKm) || 15,
          bio: bio.trim() || undefined,
          availableResources: selectedResources,
          skills: selectedSkillIds.map((skillId) => ({ skillId, yearsExperience: 1 })),
          locationSharingConsent: locationConsent,
        }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setFeedbackMsg('Volunteer onboarding profile and skills saved.');
      void queryClient.invalidateQueries({ queryKey: ['volunteer', 'me'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to save onboarding details.',
      );
    },
  });

  const respondMutation = useMutation({
    mutationFn: ({
      assignmentId,
      action,
      reason,
    }: {
      assignmentId: string;
      action: 'ACCEPT' | 'DECLINE';
      reason?: string;
    }) =>
      apiRequest<AssignmentDto>(`/assignments/${assignmentId}/respond`, {
        method: 'PATCH',
        body: JSON.stringify({ action, reason }),
      }),
    onSuccess: () => {
      setDeclineTargetId(null);
      setDeclineReason('');
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['volunteer'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to respond to assignment.',
      );
    },
  });

  const progressMutation = useMutation({
    mutationFn: ({
      assignmentId,
      status,
      safetyConcernNote,
    }: {
      assignmentId: string;
      status: 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED' | 'FAILED';
      safetyConcernNote?: string;
    }) =>
      apiRequest<AssignmentDto>(`/assignments/${assignmentId}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ status, safetyConcernNote }),
      }),
    onSuccess: () => {
      setSafetyTargetId(null);
      setSafetyNote('');
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['volunteer'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to update assignment progress.',
      );
    },
  });

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !accessToken) return;
    setDocUploadMsg(null);
    setErrorMsg(null);

    const formData = new FormData();
    formData.append('documentType', docType);
    formData.append('file', file);

    try {
      const resp = await fetch(`${webEnv.apiBaseUrl}/volunteers/me/verifications`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        credentials: 'include',
        body: formData,
      });
      if (!resp.ok) {
        const body = (await resp.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(body?.error?.message ?? 'Document upload failed');
      }
      setDocUploadMsg('Verification document uploaded securely for coordinator review.');
      void queryClient.invalidateQueries({ queryKey: ['volunteer', 'me'] });
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const profile = profileQuery.data;
  const skills = skillsQuery.data ?? [];
  const assignments = assignmentsQuery.data ?? [];

  const statusTone =
    profile?.verificationStatus === VolunteerVerificationStatus.VERIFIED
      ? 'green'
      : profile?.verificationStatus === VolunteerVerificationStatus.REJECTED ||
          profile?.verificationStatus === VolunteerVerificationStatus.SUSPENDED
        ? 'red'
        : 'yellow';

  const toggleSkill = (skillId: string) => {
    setSelectedSkillIds((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId],
    );
  };

  const toggleResource = (res: string) => {
    setSelectedResources((prev) =>
      prev.includes(res) ? prev.filter((r) => r !== res) : [...prev, res],
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">Volunteer Response Desk</h1>
          <p className="text-sm text-ink-secondary">
            Manage verification credentials, skills, duty availability, and live dispatches.
          </p>
        </div>
        {profile && <Badge tone={statusTone}>{profile.verificationStatus}</Badge>}
      </div>

      {feedbackMsg && <Alert variant="success">{feedbackMsg}</Alert>}
      {errorMsg && <Alert variant="emergency">{errorMsg}</Alert>}

      {/* Status + Availability + Consent */}
      {profile && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-emergency" />
                Verification Status
              </CardTitle>
              <CardDescription>Restricted assignments require VERIFIED status</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Badge tone={statusTone}>{profile.verificationStatus}</Badge>
              <p className="text-xs text-ink-secondary">
                {profile.verificationStatus === VolunteerVerificationStatus.VERIFIED
                  ? 'Cleared for operational dispatch.'
                  : 'Upload your ID or medical credential below for coordinator approval.'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="h-4 w-4 text-emergency" />
                Duty Availability
              </CardTitle>
              <CardDescription>Set your live dispatch status</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {Object.values(VolunteerAvailability).map((avail) => (
                <Button
                  key={avail}
                  size="sm"
                  variant={profile.availability === avail ? 'primary' : 'outline'}
                  disabled={availabilityMutation.isPending}
                  onClick={() => availabilityMutation.mutate({ availability: avail })}
                >
                  {avail}
                </Button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MapPin className="h-4 w-4 text-emergency" />
                Duty Location Sharing
              </CardTitle>
              <CardDescription>Explicit consent required</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-primary">
                <input
                  type="checkbox"
                  checked={profile.locationSharingConsent}
                  onChange={(e) =>
                    availabilityMutation.mutate({
                      availability: profile.availability,
                      locationSharingConsent: e.target.checked,
                    })
                  }
                  className="accent-emergency"
                />
                Share my location while on duty
              </label>

              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                disabled={isLocating || locationPingMutation.isPending}
                onClick={() => {
                  if (coordinates) {
                    locationPingMutation.mutate({
                      latitude: coordinates.latitude,
                      longitude: coordinates.longitude,
                      accuracyMeters: coordinates.accuracyMeters ?? undefined,
                    });
                  } else {
                    requestLocation();
                  }
                }}
              >
                <LocateFixed className="h-3.5 w-3.5" />
                {coordinates ? 'Send Live GPS Update' : 'Enable Browser GPS'}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Assignments Queue & History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-emergency" />
            My Emergency Assignments ({assignments.length})
          </CardTitle>
          <CardDescription>
            Approximate coordinates are shown before acceptance; exact locations unlock once
            accepted.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {assignmentsQuery.isLoading ? (
            <p className="text-sm text-ink-secondary">Loading assignments...</p>
          ) : assignments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-ink-secondary">
              No assignments dispatched to you yet. Set status to AVAILABLE once verified.
            </div>
          ) : (
            <div className="space-y-3">
              {assignments.map((asgn) => {
                const pMeta = PRIORITY_META[asgn.incident.priority];
                return (
                  <div
                    key={asgn.id}
                    className="rounded-2xl border border-slate-200 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-emergency-dark">
                            {asgn.incident.referenceCode}
                          </span>
                          <span
                            style={{ backgroundColor: pMeta.bgHex, color: pMeta.textHex }}
                            className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                          >
                            {pMeta.label}
                          </span>
                          <Badge tone="blue">{asgn.status}</Badge>
                          <Badge tone="slate">Match Score {Math.round(asgn.matchScore)}</Badge>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-ink-primary">
                          {asgn.incident.title ?? CATEGORY_LABELS[asgn.incident.category]}
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {asgn.incident.description}
                        </p>
                      </div>
                    </div>

                    <div className="grid gap-2 rounded-xl bg-surface-secondary p-3 text-xs sm:grid-cols-2">
                      <div>
                        <span className="text-ink-secondary">Location: </span>
                        <span className="font-semibold text-ink-primary">
                          {asgn.incident.latitude !== null && asgn.incident.longitude !== null
                            ? `${asgn.incident.latitude}, ${asgn.incident.longitude}`
                            : 'Unavailable'}{' '}
                          ({asgn.incident.isApproximateLocation ? 'Approximate' : 'Exact'})
                        </span>
                      </div>
                      <div>
                        <span className="text-ink-secondary">Affected People: </span>
                        <span className="font-semibold text-ink-primary">
                          {asgn.incident.affectedPeopleCount}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {asgn.status === AssignmentStatus.PENDING_ACCEPTANCE && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={respondMutation.isPending}
                            onClick={() =>
                              respondMutation.mutate({
                                assignmentId: asgn.id,
                                action: 'ACCEPT',
                              })
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Accept Assignment
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setDeclineTargetId(asgn.id)}
                          >
                            <XCircle className="h-3.5 w-3.5 text-emergency" />
                            Decline
                          </Button>
                        </>
                      )}

                      {asgn.status === AssignmentStatus.ACCEPTED && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={progressMutation.isPending}
                          onClick={() =>
                            progressMutation.mutate({
                              assignmentId: asgn.id,
                              status: 'EN_ROUTE',
                            })
                          }
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          Mark En Route
                        </Button>
                      )}

                      {asgn.status === AssignmentStatus.EN_ROUTE && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={progressMutation.isPending}
                          onClick={() =>
                            progressMutation.mutate({
                              assignmentId: asgn.id,
                              status: 'ON_SCENE',
                            })
                          }
                        >
                          Arrived On Scene
                        </Button>
                      )}

                      {(asgn.status === AssignmentStatus.EN_ROUTE ||
                        asgn.status === AssignmentStatus.ON_SCENE) && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={progressMutation.isPending}
                          onClick={() =>
                            progressMutation.mutate({
                              assignmentId: asgn.id,
                              status: 'COMPLETED',
                            })
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Complete Assignment
                        </Button>
                      )}

                      {(asgn.status === AssignmentStatus.ACCEPTED ||
                        asgn.status === AssignmentStatus.EN_ROUTE ||
                        asgn.status === AssignmentStatus.ON_SCENE) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSafetyTargetId(asgn.id)}
                        >
                          <AlertTriangle className="h-3.5 w-3.5 text-priority-high" />
                          Report Safety Concern
                        </Button>
                      )}
                    </div>

                    {declineTargetId === asgn.id && (
                      <div className="rounded-xl border border-slate-200 bg-surface-secondary p-3 space-y-2">
                        <Input
                          placeholder="Reason for declining assignment"
                          value={declineReason}
                          onChange={(e) => setDeclineReason(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              respondMutation.mutate({
                                assignmentId: asgn.id,
                                action: 'DECLINE',
                                reason: declineReason || 'Unable to respond',
                              })
                            }
                          >
                            Confirm Decline
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDeclineTargetId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}

                    {safetyTargetId === asgn.id && (
                      <div className="rounded-xl border border-red-200 bg-emergency-soft/50 p-3 space-y-2">
                        <Input
                          placeholder="Describe safety concern or inability to complete (min 5 chars)"
                          value={safetyNote}
                          onChange={(e) => setSafetyNote(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={safetyNote.trim().length < 5}
                            onClick={() =>
                              progressMutation.mutate({
                                assignmentId: asgn.id,
                                status: 'FAILED',
                                safetyConcernNote: safetyNote,
                              })
                            }
                          >
                            Submit Safety Report
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSafetyTargetId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Onboarding, Skills & Verification Docs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Volunteer Profile, Skills & Resources</CardTitle>
            <CardDescription>
              Used by the matching engine to pair you with nearby compatible incidents.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="vol-city">City</Label>
                <Input
                  id="vol-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Mumbai"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="vol-region">Region / Zone</Label>
                <Input
                  id="vol-region"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  placeholder="Western Suburbs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="vol-radius">Max Radius (km)</Label>
                <Input
                  id="vol-radius"
                  type="number"
                  min={1}
                  max={200}
                  value={maxRadiusKm}
                  onChange={(e) => setMaxRadiusKm(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="vol-bio">Qualifications Summary</Label>
              <Input
                id="vol-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="e.g., Certified EMT & swift-water responder"
              />
            </div>

            <div className="space-y-2">
              <Label>Response Skills</Label>
              <div className="flex flex-wrap gap-2">
                {skills.map((skill) => {
                  const active = selectedSkillIds.includes(skill.id);
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      onClick={() => toggleSkill(skill.id)}
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'border-emergency bg-emergency text-white'
                          : 'border-slate-200 bg-white text-ink-secondary',
                      )}
                    >
                      {skill.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Available Relief Resources</Label>
              <div className="flex flex-wrap gap-2">
                {RESOURCE_PRESETS.map((res) => {
                  const active = selectedResources.includes(res);
                  return (
                    <button
                      key={res}
                      type="button"
                      onClick={() => toggleResource(res)}
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'border-emergency-dark bg-emergency-soft text-emergency-dark'
                          : 'border-slate-200 bg-white text-ink-secondary',
                      )}
                    >
                      {res}
                    </button>
                  );
                })}
              </div>
            </div>

            <Button
              type="button"
              disabled={
                onboardingMutation.isPending ||
                city.trim().length < 2 ||
                region.trim().length < 2 ||
                selectedSkillIds.length === 0
              }
              onClick={() => onboardingMutation.mutate()}
            >
              {onboardingMutation.isPending ? 'Saving Profile...' : 'Save Onboarding Profile'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-emergency" />
              Identity & Credential Verification
            </CardTitle>
            <CardDescription>
              Documents are stored privately for authorized coordinator review only.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {docUploadMsg && <Alert variant="success">{docUploadMsg}</Alert>}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="doc-type">Document Type</Label>
                <select
                  id="doc-type"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="GOVERNMENT_ID">Government Photo ID</option>
                  <option value="MEDICAL_LICENSE">Medical License / EMT Card</option>
                  <option value="RESCUE_CERT">Rescue Certification</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="doc-file">Upload Document (JPG/PNG/PDF)</Label>
                <input
                  id="doc-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleDocUpload}
                  className="block w-full pt-2 text-xs text-ink-secondary"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                Submitted Verification Records
              </p>
              {profile && profile.verifications.length > 0 ? (
                <ul className="space-y-2">
                  {profile.verifications.map((ver) => (
                    <li
                      key={ver.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-ink-primary">{ver.documentType}</p>
                        <p className="text-ink-secondary">
                          Submitted {new Date(ver.submittedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Badge
                        tone={
                          ver.status === VolunteerVerificationStatus.VERIFIED
                            ? 'green'
                            : ver.status === VolunteerVerificationStatus.REJECTED
                              ? 'red'
                              : 'yellow'
                        }
                      >
                        {ver.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-ink-secondary">
                  No verification documents uploaded yet.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
