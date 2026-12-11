import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { RoleCode as PrismaRoleCode } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  AuthSessionResponseDto,
  AuthUserDto,
  RoleCode,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import { LoginInput, RegisterInput } from '@resqnet/validation';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';

export interface RequestClientContext {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

const USER_AUTH_INCLUDE = {
  userRoles: {
    include: {
      role: {
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
      },
    },
  },
  citizenProfile: true,
  volunteerProfile: true,
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  async register(
    input: RegisterInput,
    ctx: RequestClientContext,
  ): Promise<AuthSessionResponseDto & { refreshToken: string }> {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: input.email },
          ...(input.phone ? [{ phone: input.phone }] : []),
        ],
      },
    });

    if (existing) {
      throw new ConflictException({
        code: 'AUTH_ACCOUNT_EXISTS',
        message: 'An account with this email or phone number already exists',
      });
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });

    const targetRoleCodes: PrismaRoleCode[] =
      input.accountType === 'VOLUNTEER'
        ? [PrismaRoleCode.CITIZEN, PrismaRoleCode.VOLUNTEER]
        : [PrismaRoleCode.CITIZEN];

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const roles = await tx.role.findMany({
        where: { code: { in: targetRoleCodes } },
      });

      // Ensure baseline roles exist if DB hasn't been seeded yet
      const ensuredRoles = [...roles];
      for (const code of targetRoleCodes) {
        if (!ensuredRoles.some((r) => r.code === code)) {
          const created = await tx.role.create({
            data: { code, name: code },
          });
          ensuredRoles.push(created);
        }
      }

      const user = await tx.user.create({
        data: {
          email: input.email,
          phone: input.phone ?? null,
          passwordHash,
          fullName: input.fullName,
          preferredLanguage: input.preferredLanguage,
          isActive: true,
          lastLoginAt: new Date(),
          userRoles: {
            create: ensuredRoles.map((r) => ({ roleId: r.id })),
          },
          citizenProfile: {
            create: {
              preferredContactMethod: 'ANY',
            },
          },
          ...(input.accountType === 'VOLUNTEER'
            ? {
                volunteerProfile: {
                  create: {
                    verificationStatus: VolunteerVerificationStatus.PENDING,
                    availability: VolunteerAvailability.OFFLINE,
                  },
                },
              }
            : {}),
        },
        include: USER_AUTH_INCLUDE,
      });

      return user;
    });

    await this.auditService.record({
      actorUserId: createdUser.id,
      actorRole: input.accountType,
      action: 'auth.register',
      entityType: 'user',
      entityId: createdUser.id,
      afterState: { email: createdUser.email, accountType: input.accountType },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return this.issueSessionTokens(createdUser, undefined, ctx);
  }

  async login(
    input: LoginInput,
    ctx: RequestClientContext,
  ): Promise<AuthSessionResponseDto & { refreshToken: string }> {
    const user = await this.prisma.user.findFirst({
      where: {
        email: input.email,
        deletedAt: null,
      },
      include: USER_AUTH_INCLUDE,
    });

    if (!user) {
      await this.auditService.record({
        action: 'auth.login_failed',
        entityType: 'user',
        afterState: { email: input.email, reason: 'user_not_found' },
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        requestId: ctx.requestId,
      });
      throw new UnauthorizedException({
        code: 'AUTH_INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (!user.isActive) {
      throw new UnauthorizedException({
        code: 'AUTH_ACCOUNT_DISABLED',
        message: 'This account has been deactivated',
      });
    }

    const passwordMatches = await argon2.verify(user.passwordHash, input.password);
    if (!passwordMatches) {
      await this.auditService.record({
        actorUserId: user.id,
        action: 'auth.login_failed',
        entityType: 'user',
        entityId: user.id,
        afterState: { reason: 'invalid_password' },
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        requestId: ctx.requestId,
      });
      throw new UnauthorizedException({
        code: 'AUTH_INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.auditService.record({
      actorUserId: user.id,
      actorRole: user.userRoles.map((r) => r.role.code).join(','),
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return this.issueSessionTokens(user, undefined, ctx);
  }

  async refresh(
    rawRefreshToken: string | undefined,
    ctx: RequestClientContext,
  ): Promise<AuthSessionResponseDto & { refreshToken: string }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        code: 'AUTH_REFRESH_TOKEN_MISSING',
        message: 'Refresh token is required',
      });
    }

    const tokenHash = this.hashRefreshToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: USER_AUTH_INCLUDE,
        },
      },
    });

    if (!existing) {
      throw new UnauthorizedException({
        code: 'AUTH_INVALID_REFRESH_TOKEN',
        message: 'Invalid refresh token',
      });
    }

    // Reuse detection: if an already-revoked token is replayed, revoke entire family
    if (existing.revokedAt !== null) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record({
        actorUserId: existing.userId,
        action: 'auth.refresh_token_reuse_detected',
        entityType: 'refresh_token',
        entityId: existing.id,
        afterState: { familyId: existing.familyId },
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        requestId: ctx.requestId,
      });

      throw new UnauthorizedException({
        code: 'AUTH_REFRESH_TOKEN_REUSED',
        message: 'Session security alert: refresh token reuse detected',
      });
    }

    if (existing.expiresAt <= new Date()) {
      throw new UnauthorizedException({
        code: 'AUTH_REFRESH_TOKEN_EXPIRED',
        message: 'Refresh token has expired',
      });
    }

    if (!existing.user.isActive || existing.user.deletedAt !== null) {
      throw new UnauthorizedException({
        code: 'AUTH_ACCOUNT_INACTIVE',
        message: 'Account is inactive',
      });
    }

    return this.rotateRefreshToken(existing.id, existing.familyId, existing.user, ctx);
  }

  async logout(
    rawRefreshToken: string | undefined,
    userId: string | undefined,
    ctx: RequestClientContext,
  ): Promise<{ loggedOut: true }> {
    if (rawRefreshToken) {
      const tokenHash = this.hashRefreshToken(rawRefreshToken);
      const token = await this.prisma.refreshToken.findUnique({
        where: { tokenHash },
      });
      if (token) {
        await this.prisma.refreshToken.updateMany({
          where: { familyId: token.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await this.auditService.record({
          actorUserId: token.userId,
          action: 'auth.logout',
          entityType: 'refresh_token',
          entityId: token.id,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          requestId: ctx.requestId,
        });
      }
    } else if (userId) {
      await this.auditService.record({
        actorUserId: userId,
        action: 'auth.logout',
        entityType: 'user',
        entityId: userId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        requestId: ctx.requestId,
      });
    }

    return { loggedOut: true };
  }

  async logoutAll(userId: string, ctx: RequestClientContext): Promise<{ revokedCount: number }> {
    const result = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.record({
      actorUserId: userId,
      action: 'auth.logout_all',
      entityType: 'user',
      entityId: userId,
      afterState: { revokedCount: result.count },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return { revokedCount: result.count };
  }

  async getMe(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: USER_AUTH_INCLUDE,
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'AUTH_USER_NOT_FOUND',
        message: 'Authenticated user no longer exists',
      });
    }

    return this.toAuthUserDto(user);
  }

  private async issueSessionTokens(
    user: UserWithAuthRelations,
    familyIdOverride: string | undefined,
    ctx: RequestClientContext,
  ): Promise<AuthSessionResponseDto & { refreshToken: string }> {
    const userDto = this.toAuthUserDto(user);
    const accessTokenExpiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m');
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d');

    const accessToken = await this.jwtService.signAsync({
      sub: userDto.id,
      email: userDto.email,
      roles: userDto.roles,
      permissions: userDto.permissions,
      jti: randomUUID(),
    });

    const rawRefreshToken = randomBytes(48).toString('hex');
    const tokenHash = this.hashRefreshToken(rawRefreshToken);
    const familyId = familyIdOverride ?? randomUUID();

    await this.prisma.refreshToken.create({
      data: {
        userId: userDto.id,
        tokenHash,
        familyId,
        deviceInfo: ctx.userAgent?.slice(0, 250) ?? null,
        ipAddress: ctx.ipAddress ?? null,
        expiresAt: new Date(Date.now() + this.parseDurationMs(refreshExpiresIn)),
      },
    });

    return {
      user: userDto,
      accessToken,
      accessTokenExpiresIn,
      refreshToken: rawRefreshToken,
    };
  }

  private async rotateRefreshToken(
    oldTokenId: string,
    familyId: string,
    user: UserWithAuthRelations,
    ctx: RequestClientContext,
  ): Promise<AuthSessionResponseDto & { refreshToken: string }> {
    const userDto = this.toAuthUserDto(user);
    const accessTokenExpiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m');
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d');

    const accessToken = await this.jwtService.signAsync({
      sub: userDto.id,
      email: userDto.email,
      roles: userDto.roles,
      permissions: userDto.permissions,
      jti: randomUUID(),
    });

    const rawRefreshToken = randomBytes(48).toString('hex');
    const tokenHash = this.hashRefreshToken(rawRefreshToken);

    await this.prisma.$transaction(async (tx) => {
      const nextToken = await tx.refreshToken.create({
        data: {
          userId: userDto.id,
          tokenHash,
          familyId,
          deviceInfo: ctx.userAgent?.slice(0, 250) ?? null,
          ipAddress: ctx.ipAddress ?? null,
          expiresAt: new Date(Date.now() + this.parseDurationMs(refreshExpiresIn)),
        },
      });

      await tx.refreshToken.update({
        where: { id: oldTokenId },
        data: {
          revokedAt: new Date(),
          replacedById: nextToken.id,
        },
      });
    });

    return {
      user: userDto,
      accessToken,
      accessTokenExpiresIn,
      refreshToken: rawRefreshToken,
    };
  }

  private toAuthUserDto(user: UserWithAuthRelations): AuthUserDto {
    const roles = user.userRoles.map((ur) => ur.role.code as RoleCode);
    const permissions = Array.from(
      new Set(
        user.userRoles.flatMap((ur) =>
          ur.role.rolePermissions.map((rp) => rp.permission.code),
        ),
      ),
    );

    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      preferredLanguage: user.preferredLanguage,
      isActive: user.isActive,
      roles,
      permissions,
      citizenProfile: user.citizenProfile
        ? {
            id: user.citizenProfile.id,
            emergencyContactName: user.citizenProfile.emergencyContactName,
            emergencyContactPhone: user.citizenProfile.emergencyContactPhone,
            accessibilityNotes: user.citizenProfile.accessibilityNotes,
            preferredContactMethod: user.citizenProfile.preferredContactMethod,
            defaultRegion: user.citizenProfile.defaultRegion,
          }
        : null,
      volunteerProfile: user.volunteerProfile
        ? {
            id: user.volunteerProfile.id,
            verificationStatus: user.volunteerProfile
              .verificationStatus as VolunteerVerificationStatus,
            availability: user.volunteerProfile.availability as VolunteerAvailability,
            locationSharingConsent: user.volunteerProfile.locationSharingConsent,
            city: user.volunteerProfile.city,
            region: user.volunteerProfile.region,
            maxRadiusKm: user.volunteerProfile.maxRadiusKm,
          }
        : null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  private hashRefreshToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private parseDurationMs(expr: string): number {
    const match = /^(\d+)([smhd])$/.exec(expr.trim());
    if (!match) {
      return 7 * 24 * 60 * 60 * 1000;
    }
    const value = Number(match[1]);
    const unit = match[2] ?? 'd';
    const multipliers: Record<string, number> = {
      s: 1000,
      m: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
    };
    return value * (multipliers[unit] ?? 1000);
  }
}

type UserWithAuthRelations = NonNullable<
  Awaited<ReturnType<PrismaService['user']['findFirst']>>
> & {
  userRoles: Array<{
    role: {
      code: PrismaRoleCode;
      rolePermissions: Array<{ permission: { code: string } }>;
    };
  }>;
  citizenProfile: {
    id: string;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    accessibilityNotes: string | null;
    preferredContactMethod: string | null;
    defaultRegion: string | null;
  } | null;
  volunteerProfile: {
    id: string;
    verificationStatus: string;
    availability: string;
    locationSharingConsent: boolean;
    city: string | null;
    region: string | null;
    maxRadiusKm: number;
  } | null;
};
