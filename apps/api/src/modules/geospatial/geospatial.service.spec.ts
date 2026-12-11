import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import {
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  RoleCode,
} from '@resqnet/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { GeospatialService } from './geospatial.service';

describe('GeospatialService', () => {
  const sampleIncidentRow = {
    id: 'inc-1',
    reference_code: 'RQ-2026-AB12CD',
    category: IncidentCategory.RESCUE,
    hazard_type: 'FLOOD',
    priority: IncidentPriority.CRITICAL,
    status: IncidentStatus.ASSIGNED,
    affected_people_count: 6,
    verified_at: new Date('2026-12-11T10:00:00Z'),
    priority_overridden_by: null,
    latitude: 19.076123,
    longitude: 72.877456,
    distance_meters: 1420.4,
    assigned_volunteer_name: 'Rohan Verma',
    created_at: new Date('2026-12-11T10:00:00Z'),
    updated_at: new Date('2026-12-11T10:05:00Z'),
  };

  const sampleVolunteerRow = {
    volunteer_profile_id: 'vp-1',
    full_name: 'Rohan Verma',
    availability: 'AVAILABLE',
    verification_status: 'VERIFIED',
    latitude: 19.081,
    longitude: 72.881,
    recorded_at: new Date('2026-12-11T10:04:00Z'),
  };

  function createService() {
    const prisma = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([sampleIncidentRow])
        .mockResolvedValueOnce([]) // zones
        .mockResolvedValueOnce([sampleVolunteerRow]),
    } as unknown as PrismaService;

    const config = {
      get: (_k: string, def: unknown) => def,
    } as unknown as ConfigService;

    const audit = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    return { service: new GeospatialService(prisma, config, audit), prisma };
  }

  it('fuzzes coordinates and omits volunteer locations & names for public callers', async () => {
    const { service } = createService();
    const res = await service.findMapIncidents(
      { lat: 19.07, lng: 72.87, radiusKm: 25, includeResolved: false, cluster: true },
      undefined,
    );

    expect(res.privacyMode).toBe('PUBLIC_APPROXIMATE');
    expect(res.volunteers).toEqual([]);
    expect(res.incidents[0]?.isExactCoordinates).toBe(false);
    expect(res.incidents[0]?.latitude).not.toBe(19.076123);
    expect(res.incidents[0]?.assignedVolunteerName).toBeNull();
  });

  it('returns exact coordinates, assigned volunteer name, and nearby volunteers for coordinators', async () => {
    const { service } = createService();
    const res = await service.findMapIncidents(
      { lat: 19.07, lng: 72.87, radiusKm: 25, includeResolved: false, cluster: true },
      {
        userId: 'coord-1',
        email: 'coord@resqnet.local',
        roles: [RoleCode.COORDINATOR],
        permissions: [],
      },
    );

    expect(res.privacyMode).toBe('OPERATIONAL_EXACT');
    expect(res.incidents[0]?.isExactCoordinates).toBe(true);
    expect(res.incidents[0]?.latitude).toBe(19.076123);
    expect(res.incidents[0]?.assignedVolunteerName).toBe('Rohan Verma');
    expect(res.volunteers).toHaveLength(1);
    expect(res.volunteers[0]?.fullName).toBe('Rohan Verma');
  });

  it('computes spatial clusters preserving highest incident priority in each bucket', () => {
    const { service } = createService();
    const clusters = service.computeClusters([
      {
        id: '1',
        referenceCode: 'RQ-1',
        category: IncidentCategory.MEDICAL,
        hazardType: 'OTHER' as never,
        priority: IncidentPriority.LOW,
        effectiveDisplayPriority: IncidentPriority.LOW,
        status: IncidentStatus.OPEN,
        affectedPeopleCount: 1,
        verified: true,
        latitude: 19.071,
        longitude: 72.871,
        isExactCoordinates: true,
        distanceMeters: null,
        assignedVolunteerName: null,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: '2',
        referenceCode: 'RQ-2',
        category: IncidentCategory.RESCUE,
        hazardType: 'FLOOD' as never,
        priority: IncidentPriority.CRITICAL,
        effectiveDisplayPriority: IncidentPriority.CRITICAL,
        status: IncidentStatus.VERIFIED,
        affectedPeopleCount: 8,
        verified: true,
        latitude: 19.072,
        longitude: 72.872,
        isExactCoordinates: true,
        distanceMeters: null,
        assignedVolunteerName: null,
        createdAt: '',
        updatedAt: '',
      },
    ]);

    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.count).toBe(2);
    expect(clusters[0]?.maxPriority).toBe(IncidentPriority.CRITICAL);
  });

  it('falls back gracefully to geodesic distance estimation when routing provider is unreachable', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network offline'));

    const { service } = createService();
    const route = await service.getRoutePreview({
      fromLat: 19.076,
      fromLng: 72.8777,
      toLat: 19.086,
      toLng: 72.8877,
    });

    expect(route.provider).toBe('geodesic-fallback');
    expect(route.distanceMeters).toBeGreaterThan(1000);
    expect(route.geometry).toHaveLength(2);
    fetchSpy.mockRestore();
  });
});
