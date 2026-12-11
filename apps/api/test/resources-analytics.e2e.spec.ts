import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  PERMISSIONS,
  ResourceAvailability,
  ResourceType,
  RoleCode,
} from '@resqnet/shared-types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Resources, Analytics & Broadcast Phase 5 Integration (e2e)', () => {
  let app: INestApplication;

  const citizenUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'cit5@resqnet.local',
    phone: null,
    fullName: 'Citizen 5',
    preferredLanguage: 'en',
    isActive: true,
    deletedAt: null,
    passwordHash: '',
    createdAt: new Date(),
    userRoles: [
      {
        role: {
          code: RoleCode.CITIZEN,
          rolePermissions: [{ permission: { code: PERMISSIONS.RESOURCE_READ } }],
        },
      },
    ],
    citizenProfile: null,
    volunteerProfile: null,
  };

  const coordUser = {
    ...citizenUser,
    id: '22222222-2222-4222-8222-222222222222',
    email: 'coord5@resqnet.local',
    fullName: 'Coordinator 5',
    userRoles: [
      {
        role: {
          code: RoleCode.COORDINATOR,
          rolePermissions: [
            { permission: { code: PERMISSIONS.RESOURCE_READ } },
            { permission: { code: PERMISSIONS.RESOURCE_MANAGE } },
            { permission: { code: PERMISSIONS.ANALYTICS_READ } },
          ],
        },
      },
    ],
  };

  const users = [citizenUser, coordUser];
  const resourceId = '33333333-3333-4333-8333-333333333333';
  const inventoryId = '44444444-4444-4444-8444-444444444444';

  const mockPrisma = {
    $connect: vi.fn().mockResolvedValue(undefined),
    $disconnect: vi.fn().mockResolvedValue(undefined),
    checkDatabaseHealth: vi.fn().mockResolvedValue({ database: 'up', postgis: 'up' }),
    $queryRaw: vi.fn(async (sqlObj: { strings?: string[] }) => {
      const joined = (sqlObj?.strings ?? []).join(' ');
      if (joined.includes('FROM resource_inventory ri')) {
        return [
          {
            id: inventoryId,
            resource_id: resourceId,
            resource_code: 'DRINKING_WATER',
            resource_name: 'Potable Drinking Water',
            resource_type: ResourceType.DRINKING_WATER,
            unit: 'liters',
            disaster_zone_id: null,
            disaster_zone_name: null,
            owner_user_id: coordUser.id,
            organization_name: 'Relief Depot A',
            quantity: 500,
            availability: ResourceAvailability.AVAILABLE,
            location_name: 'Ward 4 Hub',
            latitude: 19.076,
            longitude: 72.8777,
            distance_meters: 1500,
            last_restocked_at: new Date(),
            updated_at: new Date(),
          },
        ];
      }
      if (joined.includes('avg_ack_minutes')) {
        return [{ avg_ack_minutes: 3.2, avg_assign_minutes: 7.4 }];
      }
      if (joined.includes('region_name')) {
        return [{ region_name: 'Unassigned Region', incident_count: 2n }];
      }
      if (joined.includes('low_or_depleted_count')) {
        return [
          {
            resource_type: ResourceType.DRINKING_WATER,
            total_quantity: 500n,
            locations_count: 1n,
            low_or_depleted_count: 0n,
          },
        ];
      }
      if (joined.includes('unresolved_count')) {
        return [];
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
      findMany: vi.fn().mockResolvedValue([{ id: citizenUser.id }]),
      update: vi.fn().mockResolvedValue(citizenUser),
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
    deviceToken: {
      upsert: vi.fn().mockResolvedValue({
        id: 'dt-1',
        platform: 'WEB',
        provider: 'FCM',
        lastSeenAt: new Date(),
      }),
    },
    resource: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: resourceId,
          code: 'DRINKING_WATER',
          name: 'Potable Drinking Water',
          resourceType: ResourceType.DRINKING_WATER,
          unit: 'liters',
          description: null,
        },
      ]),
      findFirst: vi.fn().mockResolvedValue({
        id: resourceId,
        code: 'DRINKING_WATER',
        name: 'Potable Drinking Water',
        resourceType: ResourceType.DRINKING_WATER,
        unit: 'liters',
      }),
    },
    resourceInventory: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({
        id: inventoryId,
        resourceId,
        disasterZoneId: null,
        ownerUserId: coordUser.id,
        organizationName: 'Relief Depot A',
        quantity: 500,
        availability: ResourceAvailability.AVAILABLE,
        locationName: 'Ward 4 Hub',
        latitude: 19.076,
        longitude: 72.8777,
        lastRestockedAt: new Date(),
        updatedAt: new Date(),
        resource: {
          code: 'DRINKING_WATER',
          name: 'Potable Drinking Water',
          resourceType: ResourceType.DRINKING_WATER,
          unit: 'liters',
        },
        disasterZone: null,
      }),
    },
    incident: {
      count: vi.fn().mockResolvedValue(2),
      groupBy: vi.fn().mockResolvedValue([]),
      findMany: vi.fn().mockResolvedValue([
        {
          referenceCode: 'RQ-2026-RPT1',
          category: 'RESCUE',
          hazardType: 'FLOOD',
          priority: 'HIGH',
          status: 'OPEN',
          affectedPeopleCount: 3,
          disasterZone: null,
          location: { addressText: 'Ward 4' },
          createdAt: new Date('2026-12-11T10:00:00Z'),
          verifiedAt: null,
          assignedAt: null,
          resolvedAt: null,
        },
      ]),
    },
    volunteerProfile: { count: vi.fn().mockResolvedValue(3) },
    assignment: { count: vi.fn().mockResolvedValue(1) },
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
    const hash = await argon2.hash('Phase5Pass!', { type: argon2.argon2id });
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
      .send({ email, password: 'Phase5Pass!' })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  it('enforces RBAC on resource management and queries nearby resources via PostGIS', async () => {
    const citToken = await login(citizenUser.email);
    const coordToken = await login(coordUser.email);

    await request(app.getHttpServer())
      .post('/api/v1/resources/inventory')
      .set('Authorization', `Bearer ${citToken}`)
      .send({
        resourceId,
        organizationName: 'Relief Depot A',
        quantity: 500,
        locationName: 'Ward 4 Hub',
      })
      .expect(403);

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/resources/inventory')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({
        resourceId,
        organizationName: 'Relief Depot A',
        quantity: 500,
        locationName: 'Ward 4 Hub',
        latitude: 19.076,
        longitude: 72.8777,
      })
      .expect(201);
    expect(createRes.body.data.quantity).toBe(500);

    const nearbyRes = await request(app.getHttpServer())
      .get('/api/v1/resources/nearby?lat=19.07&lng=72.87&radiusKm=25')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(nearbyRes.body.data[0].distanceKm).toBe(1.5);
  });

  it('enforces RBAC on analytics & CSV export, and broadcasts notifications', async () => {
    const citToken = await login(citizenUser.email);
    const coordToken = await login(coordUser.email);

    await request(app.getHttpServer())
      .get('/api/v1/analytics/overview')
      .set('Authorization', `Bearer ${citToken}`)
      .expect(403);

    const analyticsRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/overview')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(analyticsRes.body.data.headerStats.totalIncidents).toBe(2);

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/export?format=csv')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(csvRes.text).toContain('RQ-2026-RPT1');

    await request(app.getHttpServer())
      .post('/api/v1/notifications/broadcast')
      .set('Authorization', `Bearer ${citToken}`)
      .send({ title: 'Test', body: 'Blocked alert', targetRoles: ['CITIZEN'] })
      .expect(403);

    const bcRes = await request(app.getHttpServer())
      .post('/api/v1/notifications/broadcast')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({
        title: 'Flood Shelter Open',
        body: 'Municipal school #4 is open for evacuees.',
        targetRoles: ['CITIZEN'],
      })
      .expect(201);
    expect(bcRes.body.data.sentCount).toBe(1);
  });
});
