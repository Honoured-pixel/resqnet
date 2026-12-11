import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  PERMISSIONS,
  RoleCode,
} from '@resqnet/shared-types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Geospatial Map Phase 3 Integration (e2e)', () => {
  let app: INestApplication;

  const citizen = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'citizen-geo@resqnet.local',
    phone: null,
    fullName: 'Citizen Geo',
    preferredLanguage: 'en',
    isActive: true,
    deletedAt: null,
    passwordHash: '',
    createdAt: new Date(),
    userRoles: [
      {
        role: {
          code: RoleCode.CITIZEN,
          rolePermissions: [{ permission: { code: PERMISSIONS.INCIDENT_CREATE } }],
        },
      },
    ],
    citizenProfile: null,
    volunteerProfile: null,
  };

  const coordinator = {
    ...citizen,
    id: '44444444-4444-4444-8444-444444444444',
    email: 'coord-geo@resqnet.local',
    fullName: 'Coordinator Geo',
    userRoles: [
      {
        role: {
          code: RoleCode.COORDINATOR,
          rolePermissions: [
            { permission: { code: PERMISSIONS.VOLUNTEER_READ_ALL } },
            { permission: { code: PERMISSIONS.ZONE_MANAGE } },
          ],
        },
      },
    ],
  };

  const users = [citizen, coordinator];

  const mockPrisma = {
    $connect: vi.fn().mockResolvedValue(undefined),
    $disconnect: vi.fn().mockResolvedValue(undefined),
    checkDatabaseHealth: vi.fn().mockResolvedValue({ database: 'up', postgis: 'up' }),
    $queryRaw: vi.fn(async (sqlObj: { strings?: string[] }) => {
      const joined = (sqlObj?.strings ?? []).join(' ');
      if (joined.includes('INSERT INTO disaster_zones')) {
        return [
          {
            id: 'zone-1',
            name: 'Lower River Flood Zone',
            hazard_type: HazardType.FLOOD,
            severity: IncidentPriority.HIGH,
            description: 'Severe flooding along riverbank',
            center_latitude: 19.076,
            center_longitude: 72.8777,
            radius_meters: 3000,
            geojson: null,
            is_active: true,
            created_at: new Date(),
          },
        ];
      }
      if (joined.includes('FROM disaster_zones')) {
        return [];
      }
      if (joined.includes('FROM volunteer_profiles')) {
        return [
          {
            volunteer_profile_id: 'vp-1',
            full_name: 'Verified Volunteer',
            availability: 'AVAILABLE',
            verification_status: 'VERIFIED',
            latitude: 19.08,
            longitude: 72.88,
            recorded_at: new Date(),
          },
        ];
      }
      if (joined.includes('ST_SnapToGrid')) {
        return [{ latitude: 19.08, longitude: 72.88, incident_count: 4n }];
      }
      if (joined.includes('FROM incidents i')) {
        return [
          {
            id: 'inc-1',
            reference_code: 'RQ-2026-MAP001',
            category: IncidentCategory.RESCUE,
            hazard_type: HazardType.FLOOD,
            priority: IncidentPriority.CRITICAL,
            status: IncidentStatus.VERIFIED,
            affected_people_count: 5,
            verified_at: new Date(),
            priority_overridden_by: null,
            latitude: 19.076123,
            longitude: 72.877456,
            distance_meters: 500,
            assigned_volunteer_name: 'Verified Volunteer',
            created_at: new Date(),
            updated_at: new Date(),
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
      update: vi.fn().mockResolvedValue(citizen),
    },
    refreshToken: {
      create: vi.fn().mockResolvedValue({ id: 'rt-1' }),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: 'al-1' }),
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
    const hash = await argon2.hash('GeoPass123', { type: argon2.argon2id });
    citizen.passwordHash = hash;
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

  async function login(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'GeoPass123' })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  it('GET /api/v1/map/incidents returns public approximate data without auth and exact operational data to coordinators', async () => {
    const publicRes = await request(app.getHttpServer())
      .get('/api/v1/map/incidents?lat=19.07&lng=72.87&radiusKm=25')
      .expect(200);

    expect(publicRes.body.data.privacyMode).toBe('PUBLIC_APPROXIMATE');
    expect(publicRes.body.data.volunteers).toEqual([]);
    expect(publicRes.body.data.incidents[0].assignedVolunteerName).toBeNull();
    expect(publicRes.body.data.incidents[0].isExactCoordinates).toBe(false);

    const coordToken = await login(coordinator.email);
    const coordRes = await request(app.getHttpServer())
      .get('/api/v1/map/incidents?lat=19.07&lng=72.87&radiusKm=25')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);

    expect(coordRes.body.data.privacyMode).toBe('OPERATIONAL_EXACT');
    expect(coordRes.body.data.volunteers).toHaveLength(1);
    expect(coordRes.body.data.incidents[0].assignedVolunteerName).toBe(
      'Verified Volunteer',
    );
    expect(coordRes.body.data.incidents[0].isExactCoordinates).toBe(true);
  });

  it('enforces RBAC on /api/v1/map/volunteers and /api/v1/map/zones creation', async () => {
    const citizenToken = await login(citizen.email);
    const coordToken = await login(coordinator.email);

    await request(app.getHttpServer())
      .get('/api/v1/map/volunteers')
      .set('Authorization', `Bearer ${citizenToken}`)
      .expect(403);

    const volRes = await request(app.getHttpServer())
      .get('/api/v1/map/volunteers')
      .set('Authorization', `Bearer ${coordToken}`)
      .expect(200);
    expect(volRes.body.data).toHaveLength(1);

    await request(app.getHttpServer())
      .post('/api/v1/map/zones')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        name: 'Unauthorized Zone',
        hazardType: HazardType.FLOOD,
        centerLatitude: 19.076,
        centerLongitude: 72.8777,
      })
      .expect(403);

    const zoneRes = await request(app.getHttpServer())
      .post('/api/v1/map/zones')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({
        name: 'Lower River Flood Zone',
        hazardType: HazardType.FLOOD,
        severity: IncidentPriority.HIGH,
        centerLatitude: 19.076,
        centerLongitude: 72.8777,
        radiusMeters: 3000,
      })
      .expect(201);
    expect(zoneRes.body.data.name).toBe('Lower River Flood Zone');
  });

  it('serves privacy-safe aggregated heatmap cells', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/map/heatmap')
      .expect(200);

    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].count).toBe(4);
    expect(res.body.data[0].intensity).toBe(1);
  });
});
