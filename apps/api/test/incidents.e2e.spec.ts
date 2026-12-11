import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ContactPreference,
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  LocationSource,
  PERMISSIONS,
  RoleCode,
} from '@resqnet/shared-types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Incidents Phase 2 Integration (e2e)', () => {
  let app: INestApplication;
  const incidentStore = new Map<string, Record<string, unknown>>();

  const citizenA = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'citizena@resqnet.local',
    phone: '+919999999991',
    fullName: 'Citizen A',
    preferredLanguage: 'en',
    isActive: true,
    deletedAt: null,
    passwordHash: '',
    createdAt: new Date('2026-12-11T10:00:00Z'),
    userRoles: [
      {
        role: {
          code: RoleCode.CITIZEN,
          rolePermissions: [
            { permission: { code: PERMISSIONS.INCIDENT_CREATE } },
            { permission: { code: PERMISSIONS.INCIDENT_READ_OWN } },
          ],
        },
      },
    ],
    citizenProfile: null,
    volunteerProfile: null,
  };

  const citizenB = {
    ...citizenA,
    id: '33333333-3333-4333-8333-333333333333',
    email: 'citizenb@resqnet.local',
    fullName: 'Citizen B',
  };

  const coordinator = {
    ...citizenA,
    id: '44444444-4444-4444-8444-444444444444',
    email: 'coord@resqnet.local',
    fullName: 'Coordinator Maya',
    userRoles: [
      {
        role: {
          code: RoleCode.COORDINATOR,
          rolePermissions: [
            { permission: { code: PERMISSIONS.INCIDENT_READ_ALL } },
            { permission: { code: PERMISSIONS.INCIDENT_VERIFY } },
            { permission: { code: PERMISSIONS.INCIDENT_OVERRIDE_PRIORITY } },
          ],
        },
      },
    ],
  };

  const users = [citizenA, citizenB, coordinator];

  const mockPrisma = {
    $connect: vi.fn().mockResolvedValue(undefined),
    $disconnect: vi.fn().mockResolvedValue(undefined),
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    checkDatabaseHealth: vi.fn().mockResolvedValue({ database: 'up', postgis: 'up' }),
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockPrisma)),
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
      update: vi.fn().mockResolvedValue(citizenA),
    },
    refreshToken: {
      create: vi.fn().mockResolvedValue({ id: 'rt-1' }),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: 'al-1' }),
    },
    notification: {
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'notif-1',
        ...data,
        readAt: null,
        createdAt: new Date(),
      })),
    },
    assignment: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    incident: {
      findUnique: vi.fn(async ({ where }: { where: { idempotencyKey?: string } }) => {
        if (!where.idempotencyKey) return null;
        for (const inc of incidentStore.values()) {
          if (inc.idempotencyKey === where.idempotencyKey) return inc;
        }
        return null;
      }),
      findFirst: vi.fn(async ({ where }: { where: { id?: string } }) => {
        if (!where.id) return null;
        return incidentStore.get(where.id) ?? null;
      }),
      findMany: vi.fn(async () => Array.from(incidentStore.values())),
      count: vi.fn(async () => incidentStore.size),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = '99999999-9999-4999-8999-999999999999';
        const locCreate = (data.location as { create: Record<string, unknown> }).create;
        const updCreate = (data.updates as { create: Record<string, unknown> }).create;
        const record = {
          id,
          ...data,
          priorityOverriddenBy: null,
          verifiedAt: null,
          assignedAt: null,
          resolvedAt: null,
          deletedAt: null,
          createdAt: new Date('2026-12-11T16:30:00Z'),
          updatedAt: new Date('2026-12-11T16:30:00Z'),
          reporter: { id: citizenA.id, fullName: citizenA.fullName },
          location: {
            ...locCreate,
            latitude: Number(locCreate.latitude),
            longitude: Number(locCreate.longitude),
          },
          updates: [
            {
              id: 'upd-1',
              ...updCreate,
              actor: { id: citizenA.id, fullName: citizenA.fullName },
              createdAt: new Date('2026-12-11T16:30:00Z'),
            },
          ],
          assignments: [],
        };
        incidentStore.set(id, record);
        return record;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const current = incidentStore.get(where.id)!;
        const next = {
          ...current,
          ...(data.status ? { status: data.status } : {}),
          ...(data.priority ? { priority: data.priority } : {}),
          ...(data.verifiedAt ? { verifiedAt: data.verifiedAt } : {}),
          ...(data.priorityOverriddenBy ? { priorityOverriddenBy: data.priorityOverriddenBy } : {}),
          ...(typeof data.calculatedPriorityScore === 'number'
            ? { calculatedPriorityScore: data.calculatedPriorityScore }
            : {}),
          updatedAt: new Date(),
        };
        incidentStore.set(where.id, next);
        return next;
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
    const hash = await argon2.hash('Pass1234', { type: argon2.argon2id });
    citizenA.passwordHash = hash;
    citizenB.passwordHash = hash;
    coordinator.passwordHash = hash;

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

  async function loginAs(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'Pass1234' })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  it('creates an SOS incident, calculates CRITICAL priority, and prevents duplicate creation via idempotencyKey', async () => {
    const tokenA = await loginAs(citizenA.email);
    const idempotencyKey = '77777777-7777-4777-8777-777777777777';

    const payload = {
      idempotencyKey,
      category: IncidentCategory.RESCUE,
      hazardType: HazardType.FLOOD,
      description: 'Ground floor flooded up to chest level, elderly person needing evacuation.',
      location: {
        latitude: 19.076,
        longitude: 72.8777,
        source: LocationSource.GPS,
        addressText: 'Ward 4 Riverbank',
      },
      affectedPeopleCount: 5,
      immediateDanger: true,
      medicalUrgency: 'SEVERE',
      environmentalHazards: ['Rising floodwater'],
      vulnerabilityContext: 'Elderly citizen unable to climb stairs',
      requiredAssistance: ['Boat evacuation', 'First aid'],
      contactPreference: ContactPreference.PHONE,
    };

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(payload)
      .expect(201);

    expect(createRes.body.data.referenceCode).toMatch(/^RQ-\d{4}-[0-9A-F]{6}$/);
    expect(createRes.body.data.priority).toBe(IncidentPriority.CRITICAL);
    expect(createRes.body.data.status).toBe(IncidentStatus.OPEN);
    expect(createRes.body.data.idempotentReplay).toBeUndefined();

    // Retry with identical idempotencyKey must replay existing incident instead of duplicating
    const replayRes = await request(app.getHttpServer())
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${tokenA}`)
      .send(payload)
      .expect(201);

    expect(replayRes.body.data.id).toBe(createRes.body.data.id);
    expect(replayRes.body.data.idempotentReplay).toBe(true);
    expect(mockPrisma.incident.create).toHaveBeenCalledTimes(1);
  });

  it('prevents Citizen B from viewing Citizen A exact SOS details and blocks Citizen from coordinator queue', async () => {
    const tokenB = await loginAs(citizenB.email);
    const incidentId = '99999999-9999-4999-8999-999999999999';

    await request(app.getHttpServer())
      .get(`/api/v1/incidents/${incidentId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/incidents')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);
  });

  it('allows Coordinator to list, verify, and override incident priority with audit trail', async () => {
    const coordToken = await loginAs(coordinator.email);
    const incidentId = '99999999-9999-4999-8999-999999999999';

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/incidents')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(1);

    const verifyRes = await request(app.getHttpServer())
      .post(`/api/v1/incidents/${incidentId}/verify`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ note: 'Confirmed with local ward officer' })
      .expect(201);
    expect(verifyRes.body.data.status).toBe(IncidentStatus.VERIFIED);

    const overrideRes = await request(app.getHttpServer())
      .patch(`/api/v1/incidents/${incidentId}/priority`)
      .set('Authorization', `Bearer ${coordToken}`)
      .send({
        priority: IncidentPriority.HIGH,
        reason: 'Water receding, urgent evacuation still needed but no medical trauma.',
      })
      .expect(200);
    expect(overrideRes.body.data.priority).toBe(IncidentPriority.HIGH);
  });
});
