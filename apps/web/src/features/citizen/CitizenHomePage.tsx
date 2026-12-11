import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCircle2,
  CloudOff,
  Droplets,
  HeartPulse,
  Home,
  LifeBuoy,
  LocateFixed,
  MapPin,
  PhoneCall,
  ShieldAlert,
} from 'lucide-react';
import {
  IncidentCategory,
  IncidentDto,
  NotificationDto,
  PaginationMeta,
} from '@resqnet/shared-types';
import {
  CATEGORY_LABELS,
  cn,
  EMERGENCY_DISCLAIMER,
  INCIDENT_STATUS_META,
  PRIORITY_META,
} from '@resqnet/ui';
import { apiRequest } from '@/lib/api-client';
import { webEnv } from '@/lib/env';
import { useAuthStore } from '@/stores/auth.store';
import { useOfflineSosStore } from '@/stores/offline-sos.store';
import { useGeolocation } from '@/hooks/useGeolocation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const CATEGORY_CARDS: Array<{
  id: IncidentCategory;
  title: string;
  subtitle: string;
  icon: typeof HeartPulse;
}> = [
  {
    id: IncidentCategory.MEDICAL,
    title: CATEGORY_LABELS[IncidentCategory.MEDICAL],
    subtitle: 'Injury, trauma, critical care',
    icon: HeartPulse,
  },
  {
    id: IncidentCategory.FOOD_AND_WATER,
    title: CATEGORY_LABELS[IncidentCategory.FOOD_AND_WATER],
    subtitle: 'Potable water & essential rations',
    icon: Droplets,
  },
  {
    id: IncidentCategory.RESCUE,
    title: CATEGORY_LABELS[IncidentCategory.RESCUE],
    subtitle: 'Flood, collapse, evacuation',
    icon: LifeBuoy,
  },
  {
    id: IncidentCategory.SHELTER,
    title: CATEGORY_LABELS[IncidentCategory.SHELTER],
    subtitle: 'Safe refuge & warm bedding',
    icon: Home,
  },
];

export function CitizenHomePage() {
  const user = useAuthStore((s) => s.user);
  const drafts = useOfflineSosStore((s) => s.drafts);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { permission, coordinates, error: geoError, isLocating, requestLocation } =
    useGeolocation();
  const [selectedCategory, setSelectedCategory] = useState<IncidentCategory>(
    IncidentCategory.RESCUE,
  );

  const notificationsQuery = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: () =>
      apiRequest<{ items: NotificationDto[]; unreadCount: number }>('/notifications?limit=4'),
    enabled: Boolean(user),
  });

  const myIncidentsQuery = useQuery({
    queryKey: ['incidents', 'my', 'summary', user?.id],
    queryFn: () =>
      apiRequest<{ items: IncidentDto[]; pagination: PaginationMeta }>('/incidents/my?limit=3'),
    enabled: Boolean(user),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<NotificationDto>(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const handleSosLaunch = () => {
    const target = `/sos/new?category=${selectedCategory}`;
    if (!user) {
      navigate('/login', { state: { from: target } });
      return;
    }
    navigate(target);
  };

  return (
    <div className="space-y-6">
      {/* Emergency Assistance Hero */}
      <Card className="overflow-hidden border-red-100 bg-white">
        <div className="bg-gradient-to-b from-emergency-soft/70 to-white px-5 py-7 text-center sm:px-8">
          <Badge tone="red" className="mb-3">
            Community Emergency Assistance
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            Need Immediate Emergency Support?
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-ink-secondary">
            Select an emergency category and tap SOS to submit your location, urgency, and
            assistance requirements.
          </p>

          {/* Large Accessible Red SOS Action Button */}
          <div className="mt-7 flex flex-col items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleSosLaunch}
              aria-label="Activate Emergency SOS Assistance"
              className="group relative flex h-40 w-40 flex-col items-center justify-center rounded-full border-8 border-emergency-soft bg-emergency text-white shadow-sos transition-transform hover:scale-[1.03] hover:bg-emergency-dark active:scale-[0.98]"
            >
              <ShieldAlert className="h-10 w-10 mb-1" aria-hidden="true" />
              <span className="text-2xl font-extrabold tracking-wider">SOS</span>
              <span className="text-[11px] font-medium uppercase tracking-widest opacity-90">
                Request Help
              </span>
            </button>
            <p className="text-xs font-medium text-ink-secondary">
              Selected category:{' '}
              <span className="font-semibold text-emergency-dark">
                {CATEGORY_LABELS[selectedCategory]}
              </span>
            </p>
          </div>
        </div>
      </Card>

      {/* Location + Categories Row */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-emergency" />
                Current Location
              </CardTitle>
              <Badge
                tone={
                  permission === 'granted'
                    ? 'green'
                    : permission === 'denied'
                      ? 'red'
                      : 'yellow'
                }
              >
                {permission === 'granted'
                  ? 'GPS Ready'
                  : permission === 'denied'
                    ? 'Permission Denied'
                    : permission === 'unsupported'
                      ? 'Unavailable'
                      : 'Permission Needed'}
              </Badge>
            </div>
            <CardDescription>
              Shared only with authorized coordinators and assigned responders.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {coordinates ? (
              <div className="rounded-xl border border-slate-200 bg-surface-secondary p-3.5 text-sm">
                <p className="font-semibold text-ink-primary">
                  {coordinates.latitude}, {coordinates.longitude}
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Accuracy: ±{coordinates.accuracyMeters ?? 'unknown'} meters
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-surface-secondary p-3.5 text-xs text-ink-secondary">
                {geoError ??
                  'Grant location access or pick your exact pin on the map during SOS intake.'}
              </div>
            )}

            <Button
              variant="outline"
              className="w-full"
              onClick={requestLocation}
              disabled={isLocating}
            >
              <LocateFixed className="h-4 w-4 text-emergency" />
              {isLocating ? 'Acquiring GPS Signal...' : 'Update Current Location'}
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Emergency Categories</CardTitle>
            <CardDescription>
              Choose the category that best matches your immediate situation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CATEGORY_CARDS.map((cat) => {
                const Icon = cat.icon;
                const selected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    aria-pressed={selected}
                    className={cn(
                      'flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all',
                      selected
                        ? 'border-emergency bg-emergency-soft shadow-sm'
                        : 'border-slate-200 bg-white hover:border-red-200 hover:bg-surface-secondary',
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        selected
                          ? 'bg-emergency text-white'
                          : 'bg-emergency-soft text-emergency',
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-ink-primary">{cat.title}</p>
                      <p className="mt-0.5 text-xs text-ink-secondary">{cat.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Active SOS & Alerts + Official Disclaimer */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-emergency" />
                Active SOS & Alerts
              </CardTitle>
              <div className="flex items-center gap-2">
                {drafts.length > 0 && (
                  <Badge tone="yellow">
                    <CloudOff className="h-3 w-3" /> {drafts.length} local draft
                  </Badge>
                )}
                {user && (
                  <Link to="/incidents">
                    <Button size="sm" variant="ghost">
                      View All
                    </Button>
                  </Link>
                )}
              </div>
            </div>
            <CardDescription>
              Live status updates for your submitted SOS reports and alerts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!user ? (
              <div className="rounded-xl bg-surface-secondary p-4 text-sm text-ink-secondary">
                <p>Sign in to submit SOS requests, track status, and receive alerts.</p>
                <div className="mt-3 flex gap-2">
                  <Link to="/login">
                    <Button size="sm" variant="primary">
                      Sign In
                    </Button>
                  </Link>
                  <Link to="/register">
                    <Button size="sm" variant="outline">
                      Register
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {myIncidentsQuery.data && myIncidentsQuery.data.items.length > 0 && (
                  <div className="space-y-2">
                    {myIncidentsQuery.data.items.map((inc) => {
                      const pMeta = PRIORITY_META[inc.priority];
                      return (
                        <Link
                          key={inc.id}
                          to={`/incidents/${inc.id}`}
                          className="flex items-center justify-between rounded-xl border border-slate-200 p-3 hover:border-red-200 hover:bg-surface-secondary"
                        >
                          <div>
                            <p className="text-xs font-bold text-emergency-dark">
                              {inc.referenceCode} &bull; {INCIDENT_STATUS_META[inc.status].label}
                            </p>
                            <p className="text-sm font-medium text-ink-primary">
                              {inc.title ?? CATEGORY_LABELS[inc.category]}
                            </p>
                          </div>
                          <span
                            style={{ backgroundColor: pMeta.bgHex, color: pMeta.textHex }}
                            className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                          >
                            {pMeta.label}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}

                {notificationsQuery.data && notificationsQuery.data.items.length > 0 && (
                  <ul className="space-y-2">
                    {notificationsQuery.data.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-ink-primary">{item.title}</p>
                          <p className="text-xs text-ink-secondary">{item.body}</p>
                        </div>
                        {!item.readAt && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => markReadMutation.mutate(item.id)}
                          >
                            <CheckCircle2 className="h-4 w-4 text-status-success" />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {!myIncidentsQuery.isLoading &&
                  (myIncidentsQuery.data?.items.length ?? 0) === 0 &&
                  (notificationsQuery.data?.items.length ?? 0) === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-ink-secondary">
                      No active SOS reports or unread alerts for your account.
                    </div>
                  )}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-red-100 bg-emergency-soft/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emergency-dark">
              <PhoneCall className="h-4 w-4" />
              Official Emergency Services
            </CardTitle>
            <CardDescription>
              Direct life-threatening emergencies require immediate official dispatch.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="emergency" className="bg-white text-xs text-ink-primary">
              {EMERGENCY_DISCLAIMER}
            </Alert>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-secondary">
                  National Emergency Number
                </p>
                <p className="text-xl font-bold text-emergency-dark">
                  {webEnv.emergencyHotline} / 911
                </p>
              </div>
              <a href={`tel:${webEnv.emergencyHotline}`}>
                <Button variant="primary" size="md">
                  <PhoneCall className="h-4 w-4" />
                  Call Official Services
                </Button>
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
