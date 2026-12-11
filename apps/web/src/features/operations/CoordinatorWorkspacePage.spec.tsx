import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RoleCode } from '@resqnet/shared-types';
import { useAuthStore } from '@/stores/auth.store';
import { CoordinatorWorkspacePage } from './CoordinatorWorkspacePage';

vi.mock('@/components/map/EmergencyMapView', () => ({
  EmergencyMapView: () => <div data-testid="mock-command-map">Command Map</div>,
}));

describe('CoordinatorWorkspacePage', () => {
  beforeEach(() => {
    useAuthStore.setState({
      accessToken: 'coord-token',
      isInitialized: true,
      user: {
        id: 'coord-1',
        email: 'coord@resqnet.local',
        phone: null,
        fullName: 'Coordinator Maya',
        preferredLanguage: 'en',
        isActive: true,
        roles: [RoleCode.COORDINATOR],
        permissions: [],
        citizenProfile: null,
        volunteerProfile: null,
        createdAt: '',
      },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('/analytics/overview')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              headerStats: {
                totalIncidents: 14,
                criticalIncidents: 3,
                highPriorityIncidents: 5,
                unverifiedReports: 2,
                availableVolunteers: 9,
                activeAssignments: 4,
                resolvedIncidents: 6,
              },
              byCategory: [],
              byPriority: [],
              byRegion: [],
              openVsResolved: { openCount: 8, resolvedCount: 6, otherClosedCount: 0 },
              timingMetrics: {
                avgAcknowledgementMinutes: 5.2,
                avgAssignmentMinutes: 11.4,
                disclaimer:
                  'Response-time metrics reflect internal timestamps only and do not prove rescue.',
              },
              volunteerUtilization: {
                verifiedVolunteers: 13,
                availableCount: 9,
                busyCount: 4,
                activeAssignmentsCount: 4,
                utilizationRatePercent: 31,
              },
              resourceDistribution: [],
              unresolvedConcentrations: [],
              generatedAt: '2026-12-11T12:00:00Z',
            },
            timestamp: '',
          }),
          { status: 200 },
        );
      }
      if (target.includes('/incidents')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              items: [],
              pagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
            },
            timestamp: '',
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { items: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 1 } },
          timestamp: '',
        }),
        { status: 200 },
      );
    });
  });

  it('displays real database KPI stats and switches to Analytics & Resources tabs', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <CoordinatorWorkspacePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('14')).toBeInTheDocument();
    expect(screen.getByText('Available Vols')).toBeInTheDocument();
    expect(screen.getByTestId('mock-command-map')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Analytics & Reports/i }));
    expect(
      await screen.findByText(/Operational Analytics & Reporting/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/do not prove rescue/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Resources$/i }));
    expect(
      await screen.findByText(/Register Relief Resource Stock/i),
    ).toBeInTheDocument();
  });
});
