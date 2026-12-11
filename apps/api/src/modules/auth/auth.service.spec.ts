import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { describe, expect, it, vi } from 'vitest';
import { RoleCode } from '@resqnet/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const createMocks = () => {
    const prisma = {
      user: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      role: {
        findMany: vi.fn(),
        create: vi.fn(),
      },
      refreshToken: {
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      $transaction: vi.fn(),
    } as unknown as PrismaService;

    const jwtService = {
      signAsync: vi.fn().mockResolvedValue('mock-jwt-access-token'),
    } as unknown as JwtService;

    const configService = {
      get: vi.fn((_k: string, def?: unknown) => def),
    } as unknown as ConfigService;

    const auditService = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    const service = new AuthService(prisma, jwtService, configService, auditService);
    return { service, prisma, jwtService, auditService };
  };

  it('rejects registration when email already exists', async () => {
    const { service, prisma } = createMocks();
    vi.mocked(prisma.user.findFirst).mockResolvedValueOnce({ id: 'u1' } as never);

    await expect(
      service.register(
        {
          fullName: 'Priya Patel',
          email: 'priya@example.com',
          password: 'Password123',
          accountType: 'CITIZEN',
          preferredLanguage: 'en',
        },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('registers a citizen user, hashes password with Argon2id, and issues session tokens', async () => {
    const { service, prisma, auditService } = createMocks();
    vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(null);

    const mockCreatedUser = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'priya@example.com',
      phone: null,
      fullName: 'Priya Patel',
      preferredLanguage: 'en',
      isActive: true,
      createdAt: new Date('2026-12-11T10:00:00Z'),
      userRoles: [
        {
          role: {
            code: RoleCode.CITIZEN,
            rolePermissions: [{ permission: { code: 'incident:create' } }],
          },
        },
      ],
      citizenProfile: {
        id: 'cp-1',
        emergencyContactName: null,
        emergencyContactPhone: null,
        accessibilityNotes: null,
        preferredContactMethod: 'ANY',
        defaultRegion: null,
      },
      volunteerProfile: null,
    };

    vi.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => {
      const tx = {
        role: {
          findMany: vi.fn().mockResolvedValue([{ id: 'r1', code: RoleCode.CITIZEN }]),
          create: vi.fn(),
        },
        user: {
          create: vi.fn().mockResolvedValue(mockCreatedUser),
        },
      };
      return cb(tx as never);
    });
    vi.mocked(prisma.refreshToken.create).mockResolvedValueOnce({ id: 'rt-1' } as never);

    const result = await service.register(
      {
        fullName: 'Priya Patel',
        email: 'priya@example.com',
        password: 'Password123',
        accountType: 'CITIZEN',
        preferredLanguage: 'en',
      },
      { ipAddress: '127.0.0.1' },
    );

    expect(result.accessToken).toBe('mock-jwt-access-token');
    expect(result.refreshToken).toHaveLength(96);
    expect(result.user.roles).toEqual([RoleCode.CITIZEN]);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.register', entityType: 'user' }),
    );
  });

  it('detects refresh token reuse and revokes the entire token family', async () => {
    const { service, prisma, auditService } = createMocks();
    vi.mocked(prisma.refreshToken.findUnique).mockResolvedValueOnce({
      id: 'rt-old',
      userId: 'u1',
      familyId: 'fam-1',
      revokedAt: new Date('2026-12-10T10:00:00Z'),
      expiresAt: new Date('2026-12-20T10:00:00Z'),
      user: { isActive: true, deletedAt: null },
    } as never);
    vi.mocked(prisma.refreshToken.updateMany).mockResolvedValueOnce({ count: 2 } as never);

    await expect(service.refresh('replayed-raw-token', {})).rejects.toThrow(
      UnauthorizedException,
    );

    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'fam-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.refresh_token_reuse_detected' }),
    );
  });

  it('rejects invalid login password and logs failure audit event', async () => {
    const { service, prisma, auditService } = createMocks();
    const realHash = await argon2.hash('CorrectPassword1', { type: argon2.argon2id });

    vi.mocked(prisma.user.findFirst).mockResolvedValueOnce({
      id: 'u1',
      email: 'user@example.com',
      passwordHash: realHash,
      isActive: true,
      deletedAt: null,
      userRoles: [],
    } as never);

    await expect(
      service.login({ email: 'user@example.com', password: 'WrongPassword1' }, {}),
    ).rejects.toThrow(UnauthorizedException);

    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.login_failed' }),
    );
  });
});
