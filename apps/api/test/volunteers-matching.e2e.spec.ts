import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AssignmentStatus,
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  PERMISSIONS,
  RoleCode,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Volunteers & Matching Phase 4 Integration (e2e)', () => {
  let app: INestApplication;

  const volunteerUser = {
    id: '55555555-5555-4555-8555-555555555555',
    email: 'vol4@resqnet.local',
    phone: '+919888888881',
    fullName: 'Rohan Volunteer',
    preferredLanguage: 'en',
    isActive: true,
    deletedAt: null,
    passwordHash: '',
    createdAt: new Date(),
    userRoles: [
      {
        role: {
          code: RoleCode.VOLUNTEER,
          rolePermissions: [
            { permission: { code: PERMISSIONS.VOLUNTEER_ONBOARD } },
            { permission: { code: PERMISSIONS.ASSIGNMENT_RESPOND } },
            { permission: { code: PERMISSIONS.ASSIGNMENT_UPDATE } },
          ],
        },
      },
    ],
    citizenProfile: null,
    volunteerProfile: null,
  };

  const citizenUser = {
    ...volunteerUser,
    id: '66666666-6666-4666-8666-666666666666',
    email: 'cit4@resqnet.local',
    fullName: 'Citizen 4',
    userRoles: [
      {
        role: {
          code: RoleCode.CITIZEN,
          rolePermissions: [{ permission: { code: PERMISSIONS.INCIDENT_CREATE } }],
        },
      },
    ],
  };

  const coordUser = {
    ...volunteerUser,
    id: '77777777-7777-4777-8777-777777777777',
    email: 'coord4@resqnet.local',
    fullName: 'Coord 4',
    userRoles: [
      {
        role: {
          code: RoleCode.COORDINATOR,
          rolePermissions: [
            { permission: { code: PERMISSIONS.VOLUNTEER_READ_ALL } },
            { permission: { code: PERMISSIONS.VOLUNTEER_VERIFY } },
            { permission: { code: PERMISSIONS.INCIDENT_ASSIGN } },
          ],
        },
      },
    ],
  };

  const users = [volunteerUser, citizenUser, coordUser];

  const volunteerProfileState = {
    id: '88888888-8888-4888-8888-888888888888',
    userId: volunteerUser.id,
    verificationStatus: VolunteerVerificationStatus.PENDING,
    availability: VolunteerAvailability.AVAILABLE,
    locationSharingConsent: false,
    baseLatitude: 19.076,
    baseLongitude: 72.8777,
    city: 'Mumbai',
    region: 'West',
    maxRadiusKm: 20,
    availableResources: ['First Aid Kit'],
    bio: 'EMT Volunteer',
    verifiedAt: null as Date | null,
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    user: { id: volunteerUser.id, fullName: volunteerUser.fullName, email: volunteerUser.email, phone: volunteerUser.phone },
    skills: [
      {
        id: 'vs-1',
        skillId: 'sk-1',
        certificationRef: 'EMT-101',
        yearsExperience: 4,
        verifiedByCoordinator: false,
        skill: {
          id: 'sk-1',
          code: 'MEDICAL_PRO',
          name: 'Licensed Medical Practitioner',
          category: 'medical',
          requiresCertification: true,
          description: null,
        },
      },
    ],
    verifications: [],
  };

  const incidentState = {
    id: '99999999-9999-4999-8999-999999999999',
    referenceCode: 'RQ-2026-MATCH1',
    reporterUserId: citizenUser.id,
    category: IncidentCategory.MEDICAL,
    hazardType: HazardType.MEDICAL_EMERGENCY,
    priority: IncidentPriority.CRITICAL,
    status: IncidentStatus.VERIFIED,
    title: 'Urgent Trauma',
    description: 'Citizen injured in floodwater',
    affectedPeopleCount: 2,
    requiredAssistance: ['Medical Aid'],
    deletedAt: null,
    location: {
      latitude: 19.078123,
      longitude: 72.879456,
      addressText: '14 River Road Exact Address',
    },
  };

  let assignmentState: Record<string, unknown> | null = null;

  const mockPrisma = {
    $connect: vi.fn().mockResolvedValue(undefined),
    $disconnect: vi.fn().mockResolvedValue(undefined),
    checkDatabaseHealth: vi.fn().mockResolvedValue({ database: 'up', postgis: 'up' }),
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockPrisma)),
    $queryRaw: vi.fn(async (sqlObj: { strings?: string[] }) => {
      const joined = (sqlObj?.strings ?? []).join(' ');
      if (joined.includes('FROM volunteer_profiles vp')) {
        return [
          {
            volunteer_profile_id: volunteerProfileState.id,
            user_id: volunteerUser.id,
            full_name: volunteerUser.fullName,
            verification_status: volunteerProfileState.verificationStatus,
            availability: volunteerProfileState.availability,
            city: volunteerProfileState.city,
            region: volunteerProfileState.region,
            max_radius_km: volunteerProfileState.maxRadiusKm,
            available_resources: volunteerProfileState.availableResources,
            distance_meters: 1200,
            active_assignments_count: 0n,
            skill_codes: ['MEDICAL_PRO'],
            verified_skill_codes: ['MEDICAL_PRO'],
          },
        ];
      }
      return [];
    }),
    user: {
      findFirst: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
        return (
          users.find(
            (u) =>
              (where.email && u.email === where.email) ||
              (where.id && u.id === where.id),
          ) ?? null
        );
      }),
      update: vi.fn().mockResolvedValue(volunteerUser),
    },
    refreshToken: { create: vi.fn().mockResolvedValue({ id: 'rt-1' }) },
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'al-1' }) },
    notification: {
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'notif-1',
        ...data,
        readAt: null,
        createdAt: new Date(),
      })),
    },
    volunteerProfile: {
      findFirst: vi.fn(async ({ where }: { where: { id?: string; userId?: string } }) => {
        if (where.id === volunteerProfileState.id || where.userId === volunteerProfileState.userId) {
          return volunteerProfileState;
        }
        return null;
      }),
      findMany: vi.fn(async () => [volunteerProfileState]),
      count: vi.fn(async () => 1),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(volunteerProfileState, data);
        return volunteerProfileState;
      }),
    },
    volunteerVerification: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    volunteerSkill: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    volunteerLocation: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'vl-1',
        ...data,
        recordedAt: new Date(),
      })),
    },
    incident: {
      findFirst: vi.fn(async ({ where }: { where: { id?: string } }) => {
        if (where.id === incidentState.id) return incidentState;
        return null;
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (data.status) incidentState.status = data.status as IncidentStatus;
        return incidentState;
      }),
    },
    incidentUpdate: {
      create: vi.fn().mockResolvedValue({ id: 'iu-1' }),
    },
    assignment: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => (assignmentState ? [assignmentState] : [])),
      findUnique: vi.fn(async () => assignmentState),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        assignmentState = {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          ...data,
          declineReason: null,
          safetyConcernNote: null,
          acceptedAt: null,
          enRouteAt: null,
          completedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          volunteerProfile: volunteerProfileState,
          incident: incidentState,
        };
        return assignmentState;
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(assignmentState!, data, { updatedAt: new Date() });
        return assignmentState;
      }),
    },
  };

  const mockRedis = {
    ping: vi.fn().mockResolvedValue(true),
    get: vi.fn().mockResolvedValue(null),
    setEx: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    process.env.BULLMQ_ENABLED = 'false';
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.NODE_ENV = 'test';
    const hash = await argon2.hash('VolPass123', { type: argon2.argon2id });
    volunteerUser.passwordHash = hash;
    citizenUser.passwordHash = hash;
    coordUser.passwordHash = hash;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  async function login(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'VolPass123' })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  it('enforces location sharing consent before accepting volunteer GPS telemetry', async () => {
    const volToken = await login(volunteerUser.email);

    await request(app.getHttpServer())
      .post('/api/v1/volunteers/me/location')
      .set('Authorization', `Bearer ${volToken}`)
      .send({ latitude: 19.076, longitude: 72.8777 })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/volunteers/me/availability')
      .set('Authorization', `Bearer ${volToken}`)
      .send({
        availability: VolunteerAvailability.AVAILABLE,
        locationSharingConsent: true,
      })
      .expect(200);

    const locRes = await request(app.getHttpServer())
      .post('/api/v1/volunteers/me/location')
      .set('Authorization', `Bearer ${volToken}`)
      .send({ latitude: 19.076, longitude: 72.8777 })
      .expect(201);

    expect(locRes.body.data.latitude).toBe(19.076);
  });

  it('verifies volunteer via Coordinator RBAC, ranks candidate, dispatches, and unlocks exact coords upon accept', async () => {
    const citToken = await login(citizenUser.email);
    const volToken = await login(volunteerUser.email);
    const coordToken = await login(coordUser.email);

    // Citizen cannot verify volunteers
    await request(app.getHttpServer())
      .patch(`/api/v1/volunteers/${volunteerProfileState.id}/verify`)
      .set('Authorization', `Bearer ${citToken}`)
      .send({ status: VolunteerVerificationStatus.VERIFIED })
      .expect(403);

    // Coordinator verifies volunteer
    const verifyRes = await request(app.getHttpServer())
      .patch(`/api/v1/volunteers/${volunteerProfileState.id}/verify`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ status: VolunteerVerificationStatus.VERIFIED })
      .expect(200);
    expect(verifyRes.body.data.verificationStatus).toBe(
      VolunteerVerificationStatus.VERIFIED,
    );

    // Coordinator gets ranked candidates
    const matchRes = await request(app.getHttpServer())
      .get(`/api/v1/matching/incidents/${incidentState.id}`)
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(matchRes.body.data[0].eligible).toBe(true);
    expect(matchRes.body.data[0].totalScore).toBeGreaterThan(70);

    // Coordinator dispatches volunteer
    const assignRes = await request(app.getHttpServer())
      .post('/api/v1/assignments')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({
        incidentId: incidentState.id,
        volunteerProfileId: volunteerProfileState.id,
        coordinatorConfirmed: true,
      })
      .expect(201);
    expect(assignRes.body.data.status).toBe(AssignmentStatus.PENDING_ACCEPTANCE);

    // Before accepting: volunteer sees approximate location only
    const beforeList = await request(app.getHttpServer())
      .get('/api/v1/assignments/my')
      .set('Authorization', `Bearer ${volToken}`)
      .expect(200);
    expect(beforeList.body.data[0].incident.isApproximateLocation).toBe(true);
    expect(beforeList.body.data[0].incident.addressText).toBeNull();

    // Volunteer accepts assignment -> exact location unlocks
    const acceptRes = await request(app.getHttpServer())
      .patch(`/api/v1/assignments/${assignRes.body.data.id}/respond`)
      .set('Authorization', `Bearer ${volToken}`)
      .send({ action: 'ACCEPT' })
      .expect(200);
    expect(acceptRes.body.data.status).toBe(AssignmentStatus.ACCEPTED);
    expect(acceptRes.body.data.incident.isApproximateLocation).toBe(false);
    expect(acceptRes.body.data.incident.addressText).toBe(
      '14 River Road Exact Address',
    );
  });
});
