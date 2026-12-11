import { BarChart3, Clock, Download } from 'lucide-react';
import { AnalyticsOverviewDto } from '@resqnet/shared-types';
import { CATEGORY_LABELS, PRIORITY_META } from '@resqnet/ui';
import { webEnv } from '@/lib/env';
import { useAuthStore } from '@/stores/auth.store';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface AnalyticsPanelProps {
  analytics: AnalyticsOverviewDto | undefined;
  isLoading: boolean;
}

export function AnalyticsPanel({ analytics, isLoading }: AnalyticsPanelProps) {
  const accessToken = useAuthStore((s) => s.accessToken);

  const handleDownload = async (format: 'csv' | 'json') => {
    if (!accessToken) return;
    const res = await fetch(`${webEnv.apiBaseUrl}/analytics/export?format=${format}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: 'include',
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resqnet-report.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return <p className="text-sm text-ink-secondary">Computing database analytics...</p>;
  }

  if (!analytics) {
    return <Alert variant="emergency">Unable to load operational analytics.</Alert>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink-primary">
            Operational Analytics & Reporting
          </h2>
          <p className="text-xs text-ink-secondary">
            Real PostgreSQL aggregations generated at{' '}
            {new Date(analytics.generatedAt).toLocaleString()}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleDownload('csv')}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void handleDownload('json')}>
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </Button>
        </div>
      </div>

      <Alert variant="info" className="text-xs text-ink-secondary">
        {analytics.timingMetrics.disclaimer}
      </Alert>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Clock className="h-4 w-4 text-emergency" />
              Acknowledgement & Assignment Timing
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-ink-secondary">Avg. Acknowledgement Time</span>
              <strong>
                {analytics.timingMetrics.avgAcknowledgementMinutes !== null
                  ? `${analytics.timingMetrics.avgAcknowledgementMinutes} min`
                  : 'N/A'}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Avg. Assignment Time</span>
              <strong>
                {analytics.timingMetrics.avgAssignmentMinutes !== null
                  ? `${analytics.timingMetrics.avgAssignmentMinutes} min`
                  : 'N/A'}
              </strong>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Open vs Resolved Incidents</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-ink-secondary">Active / Open</span>
              <Badge tone="red">{analytics.openVsResolved.openCount}</Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Resolved</span>
              <Badge tone="green">{analytics.openVsResolved.resolvedCount}</Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Cancelled / Duplicate / Rejected</span>
              <Badge tone="slate">{analytics.openVsResolved.otherClosedCount}</Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Volunteer Utilization</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-ink-secondary">Verified Responders</span>
              <strong>{analytics.volunteerUtilization.verifiedVolunteers}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Busy on Assignment</span>
              <strong>{analytics.volunteerUtilization.busyCount}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Utilization Rate</span>
              <Badge tone="blue">
                {analytics.volunteerUtilization.utilizationRatePercent}%
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-emergency" />
              Incidents by Category & Priority
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-xs">
            <div className="space-y-2">
              <p className="font-semibold uppercase text-ink-secondary">By Category</p>
              {analytics.byCategory.length === 0 ? (
                <p className="text-ink-secondary">No incident data yet.</p>
              ) : (
                analytics.byCategory.map((c) => (
                  <div key={c.category} className="flex justify-between rounded-lg bg-surface-secondary px-3 py-2">
                    <span>{CATEGORY_LABELS[c.category]}</span>
                    <strong>{c.count}</strong>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <p className="font-semibold uppercase text-ink-secondary">By Priority</p>
              {analytics.byPriority.length === 0 ? (
                <p className="text-ink-secondary">No priority data yet.</p>
              ) : (
                analytics.byPriority.map((p) => (
                  <div key={p.priority} className="flex justify-between rounded-lg bg-surface-secondary px-3 py-2">
                    <span>{PRIORITY_META[p.priority].label}</span>
                    <strong>{p.count}</strong>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Regional Breakdown & Resource Distribution
            </CardTitle>
            <CardDescription>
              Disaster zone concentrations and available stock totals
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-xs">
            <div className="space-y-2">
              <p className="font-semibold uppercase text-ink-secondary">By Zone / Region</p>
              {analytics.byRegion.length === 0 ? (
                <p className="text-ink-secondary">No region records yet.</p>
              ) : (
                analytics.byRegion.map((r) => (
                  <div key={r.regionName} className="flex justify-between rounded-lg bg-surface-secondary px-3 py-2">
                    <span className="truncate pr-2">{r.regionName}</span>
                    <strong>{r.count}</strong>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <p className="font-semibold uppercase text-ink-secondary">Resource Totals</p>
              {analytics.resourceDistribution.length === 0 ? (
                <p className="text-ink-secondary">No resources tracked.</p>
              ) : (
                analytics.resourceDistribution.map((res) => (
                  <div key={res.resourceType} className="flex justify-between rounded-lg bg-surface-secondary px-3 py-2">
                    <span>{res.resourceType.replace(/_/g, ' ')}</span>
                    <strong>
                      {res.totalQuantity} ({res.locationsCount} hubs)
                    </strong>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
