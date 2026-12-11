import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
} from '@resqnet/shared-types';
import { EmergencyMapView } from './EmergencyMapView';

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="leaflet-map">{children}</div>
  ),
  TileLayer: () => null,
  Circle: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  CircleMarker: () => null,
  Polygon: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Polyline: () => null,
  Popup: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Marker: ({
    eventHandlers,
    children,
  }: {
    eventHandlers?: { click?: () => void };
    children?: React.ReactNode;
  }) => (
    <div>
      <button type="button" onClick={eventHandlers?.click}>
        Incident Marker
      </button>
      {children}
    </div>
  ),
  useMap: () => ({ getZoom: () => 14, setView: vi.fn() }),
  useMapEvents: () => ({}),
}));

describe('EmergencyMapView', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('/map/heatmap')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [{ latitude: 19.08, longitude: 72.88, count: 3, intensity: 1 }],
            timestamp: new Date().toISOString(),
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            incidents: [
              {
                id: 'inc-1',
                referenceCode: 'RQ-2026-MAP999',
                category: IncidentCategory.RESCUE,
                hazardType: HazardType.FLOOD,
                priority: IncidentPriority.CRITICAL,
                effectiveDisplayPriority: IncidentPriority.CRITICAL,
                status: IncidentStatus.OPEN,
                affectedPeopleCount: 4,
                verified: false,
                latitude: 19.075,
                longitude: 72.875,
                isExactCoordinates: false,
                distanceMeters: 2400,
                assignedVolunteerName: null,
                createdAt: '2026-12-11T10:00:00Z',
                updatedAt: '2026-12-11T10:00:00Z',
              },
            ],
            clusters: [],
            zones: [],
            volunteers: [],
            totalMatched: 1,
            privacyMode: 'PUBLIC_APPROXIMATE',
          },
          timestamp: new Date().toISOString(),
        }),
        { status: 200 },
      );
    });
  });

  it('renders filters, legend, privacy mode, and opens detailed incident panel on marker click', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <EmergencyMapView />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText('Filter by category')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by priority')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by status')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by search radius')).toBeInTheDocument();
    expect(screen.getByText(/Map Legend:/i)).toBeInTheDocument();
    expect(screen.getByText(/Incident Density Heatmap/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Public Sanitized View/i)).toBeInTheDocument();
    });

    const markerBtn = await screen.findByRole('button', { name: 'Incident Marker' });
    fireEvent.click(markerBtn);

    expect(await screen.findByText(/Approximate \(~550m\)/i)).toBeInTheDocument();
    expect(screen.getAllByText('2.4 km away').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('People Affected')).toBeInTheDocument();
  });
});
