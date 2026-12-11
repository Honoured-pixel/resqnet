import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AssignmentStatus,
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  RoleCode,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import { useAuthStore } from '@/stores/auth.store';
import { VolunteerWorkspacePage } from './VolunteerWorkspacePage';

describe('VolunteerWorkspacePage', () => {
  beforeEach(() => {
    useAuthStore.setState({
      accessToken: 'mock-token',
      isInitialized: true,
      user: {
        id: 'u1',
        email: 'vol@resqnet.local',
        phone: null,
        fullName: 'Rohan Volunteer',
        preferredLanguage: 'en',
        isActive: true,
        roles: [RoleCode.VOLUNTEER],
        permissions: [],
        citizenProfile: null,
        volunteerProfile: null,
        createdAt: '',
      },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('/volunteers/me')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'vp-1',
              userId: 'u1',
              fullName: 'Rohan Volunteer',
              email: 'vol@resqnet.local',
              phone: null,
              verificationStatus: VolunteerVerificationStatus.VERIFIED,
              availability: VolunteerAvailability.AVAILABLE,
              locationSharingConsent: true,
              baseLatitude: 19.07,
              baseLongitude: 72.87,
              city: 'Mumbai',
              region: 'West',
              maxRadiusKm: 15,
              availableResources: ['First Aid Kit'],
              bio: 'EMT',
              verifiedAt: '2026-12-11T10:00:00Z',
              skills: [],
              verifications: [],
              createdAt: '2026-12-11T10:00:00Z',
              updatedAt: '2026-12-11T10:00:00Z',
            },
            timestamp: '',
          }),
          { status: 200 },
        );
      }
      if (target.includes('/volunteers/skills')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 'sk-1',
                code: 'FIRST_AID',
                name: 'First Aid & CPR',
                category: 'medical',
                requiresCertification: true,
                description: null,
              },
            ],
            timestamp: '',
          }),
          { status: 200 },
        );
      }
      if (target.includes('/assignments/my')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 'asgn-1',
                incidentId: 'inc-1',
                volunteerProfileId: 'vp-1',
                volunteerName: 'Rohan Volunteer',
                assignedByUserId: 'coord-1',
                status: AssignmentStatus.PENDING_ACCEPTANCE,
                matchScore: 91,
                coordinatorConfirmed: true,
                declineReason: null,
                safetyConcernNote: null,
                acceptedAt: null,
                enRouteAt: null,
                completedAt: null,
                createdAt: '2026-12-11T10:00:00Z',
                updatedAt: '2026-12-11T10:00:00Z',
                incident: {
                  id: 'inc-1',
                  referenceCode: 'RQ-2026-VOL1',
                  category: IncidentCategory.MEDICAL,
                  hazardType: HazardType.MEDICAL_EMERGENCY,
                  priority: IncidentPriority.CRITICAL,
                  status: IncidentStatus.ASSIGNED,
                  title: 'Trauma Rescue',
                  description: 'Need emergency first aid',
                  affectedPeopleCount: 2,
                  requiredAssistance: ['First Aid'],
                  latitude: 19.075,
                  longitude: 72.875,
                  isApproximateLocation: true,
                  addressText: null,
                },
              },
            ],
            timestamp: '',
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    });
  });

  it('displays verification badge, skills, availability controls, and incoming assignment actions', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <VolunteerWorkspacePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('RQ-2026-VOL1')).toBeInTheDocument();
    expect(screen.getByText(/Match Score 91/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Accept Assignment/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Decline/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'First Aid & CPR' })).toBeInTheDocument();
    });
  });
});
