import { describe, expect, it } from 'vitest';
import { IncidentCategory, IncidentPriority, LocationSource } from '@resqnet/shared-types';
import {
  broadcastNotificationSchema,
  createAssignmentSchema,
  createResourceInventorySchema,
  createSosIncidentSchema,
  loginSchema,
  mapIncidentsQuerySchema,
  overrideIncidentPrioritySchema,
  registerSchema,
  volunteerOnboardingSchema,
} from './index.js';

describe('@resqnet/validation schemas', () => {
  it('validates strong registration password and normalizes email', () => {
    const result = registerSchema.safeParse({
      fullName: 'Aarav Sharma',
      email: '  AARAV@Example.COM ',
      phone: '+91 9876543210',
      password: 'SafePassword1',
      accountType: 'CITIZEN',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('aarav@example.com');
    }
  });

  it('rejects weak passwords on registration', () => {
    const result = registerSchema.safeParse({
      fullName: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'weak',
    });
    expect(result.success).toBe(false);
  });

  it('validates login input', () => {
    const result = loginSchema.safeParse({
      email: 'coordinator@resqnet.local',
      password: 'Password123',
    });
    expect(result.success).toBe(true);
  });

  it('validates SOS incident payload with idempotency key', () => {
    const result = createSosIncidentSchema.safeParse({
      idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
      category: IncidentCategory.RESCUE,
      description: 'Water rising rapidly on ground floor, two elderly citizens trapped.',
      location: {
        latitude: 19.076,
        longitude: 72.8777,
        source: LocationSource.GPS,
        addressText: 'Ward 4, River Road',
      },
      affectedPeopleCount: 2,
      immediateDanger: true,
      medicalUrgency: 'MODERATE',
      requiredAssistance: ['Boat evacuation', 'Medical check'],
    });
    expect(result.success).toBe(true);
  });

  it('requires an audit reason when overriding incident priority', () => {
    const invalid = overrideIncidentPrioritySchema.safeParse({
      priority: IncidentPriority.CRITICAL,
      reason: 'ok',
    });
    expect(invalid.success).toBe(false);

    const valid = overrideIncidentPrioritySchema.safeParse({
      priority: IncidentPriority.CRITICAL,
      reason: 'Caller confirmed rising floodwater inside ground-floor clinic.',
    });
    expect(valid.success).toBe(true);
  });

  it('validates map geospatial query parameters and bounding boxes', () => {
    const parsed = mapIncidentsQuerySchema.safeParse({
      lat: '19.076',
      lng: '72.8777',
      radiusKm: '25',
      includeResolved: 'false',
      cluster: 'true',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.radiusKm).toBe(25);
      expect(parsed.data.includeResolved).toBe(false);
      expect(parsed.data.cluster).toBe(true);
    }
  });

  it('validates volunteer onboarding and assignment payloads', () => {
    const onboarding = volunteerOnboardingSchema.safeParse({
      city: 'Mumbai',
      region: 'Western Suburbs',
      baseLatitude: 19.1,
      baseLongitude: 72.85,
      maxRadiusKm: 20,
      availableResources: ['First Aid Kit', '4x4 Vehicle'],
      skills: [{ skillId: '550e8400-e29b-41d4-a716-446655440000', yearsExperience: 3 }],
      locationSharingConsent: true,
    });
    expect(onboarding.success).toBe(true);

    const assignment = createAssignmentSchema.safeParse({
      incidentId: '550e8400-e29b-41d4-a716-446655440000',
      volunteerProfileId: '660e8400-e29b-41d4-a716-446655440000',
      coordinatorConfirmed: true,
    });
    expect(assignment.success).toBe(true);
  });

  it('validates resource inventory and coordinator broadcast schemas', () => {
    const resource = createResourceInventorySchema.safeParse({
      resourceId: '550e8400-e29b-41d4-a716-446655440000',
      organizationName: 'Red Cross Central Depot',
      quantity: 250,
      locationName: 'Central Warehouse #2',
      latitude: 19.076,
      longitude: 72.8777,
    });
    expect(resource.success).toBe(true);

    const broadcast = broadcastNotificationSchema.safeParse({
      title: 'Flash Flood Advisory',
      body: 'All available rescue volunteers in Western Suburbs please report readiness.',
      targetRoles: ['VOLUNTEER'],
    });
    expect(broadcast.success).toBe(true);
  });
});
