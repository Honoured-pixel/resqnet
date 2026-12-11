import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CloudOff, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { IncidentDto, PaginationMeta } from '@resqnet/shared-types';
import { CATEGORY_LABELS, INCIDENT_STATUS_META, PRIORITY_META } from '@resqnet/ui';
import { apiRequest } from '@/lib/api-client';
import { useSosSync } from '@/hooks/useSosSync';
import { useAuthStore } from '@/stores/auth.store';
import { useOfflineSosStore } from '@/stores/offline-sos.store';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function MyIncidentsPage() {
  const user = useAuthStore((s) => s.user);
  const { drafts, removeDraft } = useOfflineSosStore();
  const { syncPendingDrafts } = useSosSync();

  const myIncidentsQuery = useQuery({
    queryKey: ['incidents', 'my', user?.id],
    queryFn: () =>
      apiRequest<{ items: IncidentDto[]; pagination: PaginationMeta }>('/incidents/my?limit=25'),
    enabled: Boolean(user),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">My SOS Reports & Drafts</h1>
          <p className="text-sm text-ink-secondary">
            Track server-confirmed emergency requests and manage locally saved offline drafts.
          </p>
        </div>
        <Link to="/sos/new">
          <Button variant="primary">
            <Plus className="h-4 w-4" />
            New SOS Request
          </Button>
        </Link>
      </div>

      {/* Local Offline Drafts (Clearly distinguished from server-confirmed requests) */}
      {drafts.length > 0 && (
        <Card className="border-yellow-200 bg-yellow-50/40">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CloudOff className="h-4 w-4 text-priority-high" />
                  Locally Saved Requests (Not Confirmed by Server)
                </CardTitle>
                <CardDescription>
                  These drafts remain on this device until transmitted and acknowledged by ResQNet.
                </CardDescription>
              </div>
              {user && (
                <Button size="sm" variant="outline" onClick={() => void syncPendingDrafts()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Sync Now
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {drafts.map((draft) => (
              <div
                key={draft.idempotencyKey}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-yellow-200 bg-white p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone="yellow">{draft.syncStatus.replace('_', ' ')}</Badge>
                    <span className="text-sm font-semibold text-ink-primary">
                      {CATEGORY_LABELS[draft.payload.category]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-secondary line-clamp-1">
                    {draft.payload.description}
                  </p>
                  {draft.lastError && (
                    <p className="mt-1 text-xs text-priority-critical">{draft.lastError}</p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => removeDraft(draft.idempotencyKey)}
                  aria-label="Delete local draft"
                >
                  <Trash2 className="h-4 w-4 text-ink-secondary" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Server-Confirmed SOS Incidents */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-status-success" />
            Server-Confirmed SOS Incidents
          </CardTitle>
          <CardDescription>
            Persisted in ResQNet PostgreSQL database with real-time coordinator visibility.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!user ? (
            <Alert variant="info">
              Sign in to submit and track server-confirmed SOS incidents.
            </Alert>
          ) : myIncidentsQuery.isLoading ? (
            <p className="text-sm text-ink-secondary">Loading your SOS history...</p>
          ) : myIncidentsQuery.isError ? (
            <Alert variant="emergency">Unable to load SOS history right now.</Alert>
          ) : myIncidentsQuery.data && myIncidentsQuery.data.items.length > 0 ? (
            <div className="space-y-3">
              {myIncidentsQuery.data.items.map((inc) => {
                const pMeta = PRIORITY_META[inc.priority];
                const sMeta = INCIDENT_STATUS_META[inc.status];
                return (
                  <Link
                    key={inc.id}
                    to={`/incidents/${inc.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-red-200 hover:bg-surface-secondary"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-emergency-dark">
                          {inc.referenceCode}
                        </span>
                        <span
                          style={{ backgroundColor: pMeta.bgHex, color: pMeta.textHex }}
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                        >
                          {pMeta.label}
                        </span>
                        <Badge tone="slate">{sMeta.label}</Badge>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-ink-primary">
                        {inc.title ?? CATEGORY_LABELS[inc.category]}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Submitted {new Date(inc.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <Button size="sm" variant="outline">
                      View Status
                    </Button>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-ink-secondary">
              You have no submitted SOS incidents yet.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
