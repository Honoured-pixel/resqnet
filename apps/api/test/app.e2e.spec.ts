import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as argon2 from 'argon2';
import { PERMISSIONS, RoleCode } from '@resqnet/shared-types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('ResQNet API Integration (e2e)', () => {
  let app: INestApplication;

  const citizenUser = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'citizen@resqnet.local',
    phone: '+919999999999',
    fullName: 'Priya Patel',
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
    citizenProfile: {
      id: 'cp-1',
      emergencyContactName: null,
      emergencyContactPhone: null,
      accessibilityNotes: null,
      preferredContactMethod: 'ANY',
      defaultRegion: 'Central',
    },
    volunteerProfile: null,
  };

  const mockPrisma = {
    $connect: vi.fn().mockResolvedValue(undefined),
    $disconnect: vi.fn().mockResolvedValue(undefined),
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    checkDatabaseHealth: vi.fn().mockResolvedValue({ database: 'up', postgis: 'up' }),
    user: {
      findFirst: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
        if (where.email === citizenUser.email || where.id === citizenUser.id) {
          return citizenUser;
        }
        return null;
      }),
      update: vi.fn().mockResolvedValue(citizenUser),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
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
    citizenUser.passwordHash = await argon2.hash('CitizenPass1', { type: argon2.argon2id });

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
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns wrapped liveness response', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.service).toBe('resqnet-api');
  });

  it('GET /api/v1/health/ready verifies database, PostGIS, and Redis', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.checks).toEqual({
      database: 'up',
      postgis: 'up',
      redis: 'up',
    });
  });

  it('blocks unauthenticated access to /api/v1/auth/me', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AUTH_UNAUTHORIZED');
  });

  it('logs in citizen, returns JWT access token + HttpOnly refresh cookie, and enforces RBAC on admin endpoints', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'citizen@resqnet.local', password: 'CitizenPass1' })
      .expect(200);

    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.accessToken).toBeTruthy();
    expect(loginRes.body.data.refreshToken).toBeUndefined();
    const rawCookies = loginRes.headers['set-cookie'];
    const cookies = Array.isArray(rawCookies)
      ? rawCookies
      : rawCookies
        ? [rawCookies]
        : [];
    expect(cookies.some((c: string) => c.startsWith('resqnet_refresh_token='))).toBe(true);

    const token = loginRes.body.data.accessToken as string;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(meRes.body.data.email).toBe('citizen@resqnet.local');
    expect(meRes.body.data.roles).toEqual([RoleCode.CITIZEN]);

    // Backend RBAC must reject citizen trying to access admin user management
    const adminRes = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    expect(adminRes.body.success).toBe(false);
    expect(adminRes.body.error.code).toBe('FORBIDDEN_ROLE');
  });
});
