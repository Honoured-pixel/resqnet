import { describe, expect, it } from 'vitest';
import {
  HazardType,
  IncidentCategory,
  IncidentPriority,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { MatchingEngineService } from './matching-engine.service';

describe('MatchingEngineService', () => {
  const engine = new MatchingEngineService({} as PrismaService);

  const baseCandidate = {
    volunteerProfileId: 'vp-1',
    userId: 'u-1',
    fullName: 'Rohan Verma',
    verificationStatus: VolunteerVerificationStatus.VERIFIED,
    availability: VolunteerAvailability.AVAILABLE,
    city: 'Mumbai',
    region: 'West',
    maxRadiusKm: 20,
    distanceKm: 2.5,
    skillCodes: ['MEDICAL_PRO', 'FIRST_AID'],
    verifiedSkillCodes: ['MEDICAL_PRO'],
    availableResources: ['First Aid Kit', '4x4 Vehicle'],
    activeAssignmentsCount: 0,
  };

  it('scores verified, nearby, skilled, available volunteers highest', () => {
    const res = engine.scoreCandidate({
      incidentCategory: IncidentCategory.MEDICAL,
      incidentHazard: HazardType.FLOOD,
      incidentPriority: IncidentPriority.CRITICAL,
      requiredAssistance: ['Medical Aid / First Aid'],
      candidate: baseCandidate,
    });

    expect(res.eligible).toBe(true);
    expect(res.totalScore).toBeGreaterThanOrEqual(75);
    expect(res.scoreBreakdown.availabilityScore).toBe(15);
    expect(res.scoreBreakdown.workloadScore).toBe(10);
    expect(res.matchedSkills).toContain('MEDICAL_PRO');
  });

  it('marks unverified, busy, or already-assigned volunteers ineligible', () => {
    const unverified = engine.scoreCandidate({
      incidentCategory: IncidentCategory.RESCUE,
      incidentHazard: HazardType.FLOOD,
      incidentPriority: IncidentPriority.HIGH,
      requiredAssistance: ['Boat Rescue'],
      candidate: {
        ...baseCandidate,
        verificationStatus: VolunteerVerificationStatus.PENDING,
      },
    });
    expect(unverified.eligible).toBe(false);
    expect(unverified.ineligibleReason).toContain('PENDING');

    const busy = engine.scoreCandidate({
      incidentCategory: IncidentCategory.RESCUE,
      incidentHazard: HazardType.FLOOD,
      incidentPriority: IncidentPriority.HIGH,
      requiredAssistance: ['Boat Rescue'],
      candidate: {
        ...baseCandidate,
        availability: VolunteerAvailability.BUSY,
      },
    });
    expect(busy.eligible).toBe(false);

    const conflicting = engine.scoreCandidate({
      incidentCategory: IncidentCategory.RESCUE,
      incidentHazard: HazardType.FLOOD,
      incidentPriority: IncidentPriority.HIGH,
      requiredAssistance: ['Boat Rescue'],
      candidate: {
        ...baseCandidate,
        activeAssignmentsCount: 1,
      },
    });
    expect(conflicting.eligible).toBe(false);
    expect(conflicting.scoreBreakdown.workloadScore).toBe(0);
  });

  it('blocks unqualified volunteers from restricted critical/medical emergencies', () => {
    const unqualified = engine.scoreCandidate({
      incidentCategory: IncidentCategory.MEDICAL,
      incidentHazard: HazardType.MEDICAL_EMERGENCY,
      incidentPriority: IncidentPriority.CRITICAL,
      requiredAssistance: ['Emergency Medical Aid'],
      candidate: {
        ...baseCandidate,
        skillCodes: ['FOOD_DISTRIBUTION'],
        verifiedSkillCodes: [],
      },
    });

    expect(unqualified.eligible).toBe(false);
    expect(unqualified.ineligibleReason).toContain('Restricted critical/medical');
  });

  it('marks volunteers outside their maximum radius ineligible', () => {
    const far = engine.scoreCandidate({
      incidentCategory: IncidentCategory.FOOD_AND_WATER,
      incidentHazard: HazardType.CYCLONE,
      incidentPriority: IncidentPriority.MEDIUM,
      requiredAssistance: ['Drinking Water'],
      candidate: {
        ...baseCandidate,
        skillCodes: ['FOOD_DISTRIBUTION'],
        distanceKm: 35,
        maxRadiusKm: 15,
      },
    });

    expect(far.eligible).toBe(false);
    expect(far.ineligibleReason).toContain('exceeds coverage radius');
  });
});
