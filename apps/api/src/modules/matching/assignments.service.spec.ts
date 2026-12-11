import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import {
  AssignmentStatus,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  RoleCode,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AssignmentsService } from './assignments.service';
import { MatchingEngineService } from './matching-engine.service';

describe('AssignmentsService (Concurrency & Safety)', () => {
  const actor = {
    userId: 'coord-1',
    email: 'coord@resqnet.local',
    roles: [RoleCode.COORDINATOR],
    permissions: [],
  };

  function setupMocks(opts?: { conflicting?: boolean; simulateUniqueViolation?: boolean }) {
    let lockedCount = 0;

    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      incident: {
        findFirst: vi.fn().mockResolvedValue({
          id: '11111111-1111-4111-8111-111111111111',
          referenceCode: 'RQ-2026-CONC1',
          category: IncidentCategory.MEDICAL,
          priority: IncidentPriority.CRITICAL,
          status: IncidentStatus.VERIFIED,
          reporterUserId: 'citizen-1',
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      volunteerProfile: {
        findFirst: vi.fn().mockResolvedValue({
          id: '22222222-2222-4222-8222-222222222222',
          userId: 'vol-user-1',
          verificationStatus: VolunteerVerificationStatus.VERIFIED,
          availability: VolunteerAvailability.AVAILABLE,
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      assignment: {
        findFirst: vi.fn(async () => {
          if (opts?.conflicting || lockedCount > 0) {
            return { id: 'existing-asgn' };
          }
          lockedCount += 1;
          return null;
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn(async () => {
          if (opts?.simulateUniqueViolation) {
            throw new Prisma.PrismaClientKnownRequestError(
              'Unique constraint failed on uidx_assignments_active_volunteer',
              { code: 'P2002', clientVersion: '6.19.3' },
            );
          }
          return {
            id: 'asgn-1',
            incidentId: '11111111-1111-4111-8111-111111111111',
            volunteerProfileId: '22222222-2222-4222-8222-222222222222',
            assignedByUserId: actor.userId,
            status: AssignmentStatus.PENDING_ACCEPTANCE,
            matchScore: 88,
            coordinatorConfirmed: true,
            declineReason: null,
            safetyConcernNote: null,
            acceptedAt: null,
            enRouteAt: null,
            completedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            volunteerProfile: {
              userId: 'vol-user-1',
              user: { id: 'vol-user-1', fullName: 'Volunteer A' },
            },
            incident: {
              id: '11111111-1111-4111-8111-111111111111',
              referenceCode: 'RQ-2026-CONC1',
              category: IncidentCategory.MEDICAL,
              hazardType: 'MEDICAL_EMERGENCY',
              priority: IncidentPriority.CRITICAL,
              status: IncidentStatus.ASSIGNED,
              title: 'Medical SOS',
              description: 'Critical trauma',
              affectedPeopleCount: 1,
              requiredAssistance: ['Medical Aid'],
              reporterUserId: 'citizen-1',
              location: null,
            },
          };
        }),
      },
    };

    const prisma = {
      $transaction: vi.fn(async (cb: (client: unknown) => Promise<unknown>) => cb(tx)),
      assignment: {
        findUnique: vi.fn(),
      },
    } as unknown as PrismaService;

    const matchingEngine = {
      findRankedCandidates: vi.fn().mockResolvedValue([
        { volunteerProfileId: '22222222-2222-4222-8222-222222222222', totalScore: 88 },
      ]),
    } as unknown as MatchingEngineService;

    const audit = { record: vi.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const notifications = {
      createAndDispatch: vi.fn().mockResolvedValue(undefined),
    } as unknown as NotificationsService;
    const realtime = {
      emitToUser: vi.fn(),
      emitToRole: vi.fn(),
      emitToIncident: vi.fn(),
    } as unknown as RealtimeGateway;

    return {
      service: new AssignmentsService(prisma, matchingEngine, audit, notifications, realtime),
      prisma,
      tx,
    };
  }

  it('requires coordinator confirmation for sensitive critical/medical assignments', async () => {
    const { service } = setupMocks();

    await expect(
      service.assignVolunteer(
        actor,
        {
          incidentId: '11111111-1111-4111-8111-111111111111',
          volunteerProfileId: '22222222-2222-4222-8222-222222222222',
          coordinatorConfirmed: false,
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents concurrent conflicting assignment race conditions (1 succeeds, 1 throws ConflictException)', async () => {
    const { service } = setupMocks();

    const results = await Promise.allSettled([
      service.assignVolunteer(
        actor,
        {
          incidentId: '11111111-1111-4111-8111-111111111111',
          volunteerProfileId: '22222222-2222-4222-8222-222222222222',
          coordinatorConfirmed: true,
        },
        {},
      ),
      service.assignVolunteer(
        actor,
        {
          incidentId: '11111111-1111-4111-8111-111111111111',
          volunteerProfileId: '22222222-2222-4222-8222-222222222222',
          coordinatorConfirmed: true,
        },
        {},
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);
  });

  it('converts PostgreSQL P2002 unique constraint collision into ConflictException', async () => {
    const { service } = setupMocks({ simulateUniqueViolation: true });

    await expect(
      service.assignVolunteer(
        actor,
        {
          incidentId: '11111111-1111-4111-8111-111111111111',
          volunteerProfileId: '22222222-2222-4222-8222-222222222222',
          coordinatorConfirmed: true,
        },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });
});
