import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RoleCode as PrismaRoleCode } from '@prisma/client';
import {
  PaginationMeta,
  RoleCode,
  VolunteerAvailability,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import {
  PaginationQueryInput,
  UpdateProfileInput,
  UpdateUserRolesInput,
} from '@resqnet/validation';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthService, RequestClientContext } from '../auth/auth.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
  ) {}

  getProfile(userId: string) {
    return this.authService.getMe(userId);
  }

  async updateProfile(
    userId: string,
    input: UpdateProfileInput,
    ctx: RequestClientContext,
  ) {
    const existing = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { citizenProfile: true },
    });

    if (!existing) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.preferredLanguage !== undefined
            ? { preferredLanguage: input.preferredLanguage }
            : {}),
        },
      });

      await tx.citizenProfile.upsert({
        where: { userId },
        update: {
          ...(input.emergencyContactName !== undefined
            ? { emergencyContactName: input.emergencyContactName }
            : {}),
          ...(input.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: input.emergencyContactPhone }
            : {}),
          ...(input.accessibilityNotes !== undefined
            ? { accessibilityNotes: input.accessibilityNotes }
            : {}),
          ...(input.defaultRegion !== undefined
            ? { defaultRegion: input.defaultRegion }
            : {}),
        },
        create: {
          userId,
          emergencyContactName: input.emergencyContactName ?? null,
          emergencyContactPhone: input.emergencyContactPhone ?? null,
          accessibilityNotes: input.accessibilityNotes ?? null,
          defaultRegion: input.defaultRegion ?? null,
        },
      });
    });

    await this.auditService.record({
      actorUserId: userId,
      action: 'user.profile_updated',
      entityType: 'user',
      entityId: userId,
      afterState: input as Record<string, unknown>,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return this.authService.getMe(userId);
  }

  async listUsers(query: PaginationQueryInput) {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          preferredLanguage: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          userRoles: {
            include: { role: { select: { code: true } } },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    const pagination: PaginationMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };

    return {
      items: users.map((u) => ({
        id: u.id,
        email: u.email,
        phone: u.phone,
        fullName: u.fullName,
        preferredLanguage: u.preferredLanguage,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
        roles: u.userRoles.map((ur) => ur.role.code as RoleCode),
      })),
      pagination,
    };
  }

  async updateUserRoles(
    targetUserId: string,
    input: UpdateUserRolesInput,
    actorUserId: string,
    ctx: RequestClientContext,
  ) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
      include: {
        userRoles: { include: { role: true } },
        volunteerProfile: true,
      },
    });

    if (!targetUser) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Target user not found' });
    }

    const previousRoles = targetUser.userRoles.map((ur) => ur.role.code);
    const targetRoleCodes = Array.from(new Set(input.roles)) as PrismaRoleCode[];

    await this.prisma.$transaction(async (tx) => {
      const roles = await tx.role.findMany({
        where: { code: { in: targetRoleCodes } },
      });

      await tx.userRole.deleteMany({
        where: { userId: targetUserId },
      });

      await tx.userRole.createMany({
        data: roles.map((role) => ({
          userId: targetUserId,
          roleId: role.id,
          assignedBy: actorUserId,
        })),
      });

      if (
        targetRoleCodes.includes(PrismaRoleCode.VOLUNTEER) &&
        !targetUser.volunteerProfile
      ) {
        await tx.volunteerProfile.create({
          data: {
            userId: targetUserId,
            verificationStatus: VolunteerVerificationStatus.PENDING,
            availability: VolunteerAvailability.OFFLINE,
          },
        });
      }
    });

    await this.auditService.record({
      actorUserId,
      actorRole: RoleCode.ADMINISTRATOR,
      action: 'rbac.roles_updated',
      entityType: 'user',
      entityId: targetUserId,
      beforeState: { roles: previousRoles },
      afterState: { roles: targetRoleCodes },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return this.authService.getMe(targetUserId);
  }
}
