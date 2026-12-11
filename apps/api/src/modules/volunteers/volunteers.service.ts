import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  RoleCode as PrismaRoleCode,
  VolunteerAvailability as PrismaVolunteerAvailability,
  VolunteerVerificationStatus as PrismaVolunteerVerificationStatus,
} from '@prisma/client';
import {
  PaginationMeta,
  REALTIME_EVENTS,
  RoleCode,
  SkillDto,
  VolunteerAvailability,
  VolunteerProfileDetailDto,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import {
  PaginationQueryInput,
  RecordVolunteerLocationInput,
  ReviewVolunteerVerificationInput,
  UpdateVolunteerAvailabilityInput,
  VolunteerOnboardingInput,
} from '@resqnet/validation';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RequestClientContext } from '../auth/auth.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { StorageService } from '../storage/storage.service';

const VOLUNTEER_DETAIL_INCLUDE = {
  user: {
    select: { id: true, fullName: true, email: true, phone: true },
  },
  skills: {
    include: { skill: true },
  },
  verifications: {
    orderBy: { submittedAt: 'desc' },
  },
} satisfies Prisma.VolunteerProfileInclude;

type VolunteerDetailWithRelations = Prisma.VolunteerProfileGetPayload<{
  include: typeof VOLUNTEER_DETAIL_INCLUDE;
}>;

@Injectable()
export class VolunteersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  async listSkills(): Promise<SkillDto[]> {
    const skills = await this.prisma.skill.findMany({
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
    return skills.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      category: s.category,
      requiresCertification: s.requiresCertification,
      description: s.description,
    }));
  }

  async getMyProfile(userId: string): Promise<VolunteerProfileDetailDto> {
    const existing = await this.prisma.volunteerProfile.findFirst({
      where: { userId, deletedAt: null },
      include: VOLUNTEER_DETAIL_INCLUDE,
    });

    if (existing) {
      return this.toDto(existing);
    }

    const created = await this.prisma.volunteerProfile.create({
      data: {
        userId,
        verificationStatus: PrismaVolunteerVerificationStatus.PENDING,
        availability: PrismaVolunteerAvailability.OFFLINE,
      },
      include: VOLUNTEER_DETAIL_INCLUDE,
    });

    return this.toDto(created);
  }

  async completeOnboarding(
    userId: string,
    input: VolunteerOnboardingInput,
    ctx: RequestClientContext,
  ): Promise<VolunteerProfileDetailDto> {
    const requestedSkillIds = input.skills.map((s) => s.skillId);
    const validSkills = await this.prisma.skill.findMany({
      where: { id: { in: requestedSkillIds } },
    });

    if (validSkills.length !== requestedSkillIds.length) {
      throw new BadRequestException({
        code: 'VOLUNTEER_INVALID_SKILL',
        message: 'One or more selected skills do not exist',
      });
    }

    const profile = await this.prisma.$transaction(async (tx) => {
      const volunteerRole = await tx.role.findUnique({
        where: { code: PrismaRoleCode.VOLUNTEER },
      });

      if (volunteerRole) {
        await tx.userRole.upsert({
          where: { userId_roleId: { userId, roleId: volunteerRole.id } },
          update: {},
          create: { userId, roleId: volunteerRole.id },
        });
      }

      const upserted = await tx.volunteerProfile.upsert({
        where: { userId },
        update: {
          city: input.city,
          region: input.region,
          baseLatitude: new Prisma.Decimal(input.baseLatitude.toFixed(6)),
          baseLongitude: new Prisma.Decimal(input.baseLongitude.toFixed(6)),
          maxRadiusKm: input.maxRadiusKm,
          bio: input.bio ?? null,
          availableResources: input.availableResources as Prisma.InputJsonValue,
          locationSharingConsent: input.locationSharingConsent,
        },
        create: {
          userId,
          city: input.city,
          region: input.region,
          baseLatitude: new Prisma.Decimal(input.baseLatitude.toFixed(6)),
          baseLongitude: new Prisma.Decimal(input.baseLongitude.toFixed(6)),
          maxRadiusKm: input.maxRadiusKm,
          bio: input.bio ?? null,
          availableResources: input.availableResources as Prisma.InputJsonValue,
          locationSharingConsent: input.locationSharingConsent,
          verificationStatus: PrismaVolunteerVerificationStatus.PENDING,
          availability: PrismaVolunteerAvailability.OFFLINE,
        },
      });

      await tx.volunteerSkill.deleteMany({
        where: { volunteerProfileId: upserted.id },
      });

      await tx.volunteerSkill.createMany({
        data: input.skills.map((skill) => ({
          volunteerProfileId: upserted.id,
          skillId: skill.skillId,
          certificationRef: skill.certificationRef ?? null,
          yearsExperience: skill.yearsExperience,
        })),
      });

      return tx.volunteerProfile.findUniqueOrThrow({
        where: { id: upserted.id },
        include: VOLUNTEER_DETAIL_INCLUDE,
      });
    });

    await this.auditService.record({
      actorUserId: userId,
      actorRole: RoleCode.VOLUNTEER,
      action: 'volunteer.onboarding_updated',
      entityType: 'volunteer_profile',
      entityId: profile.id,
      afterState: {
        city: profile.city,
        region: profile.region,
        skillsCount: profile.skills.length,
        locationSharingConsent: profile.locationSharingConsent,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return this.toDto(profile);
  }

  async updateAvailability(
    userId: string,
    input: UpdateVolunteerAvailabilityInput,
    ctx: RequestClientContext,
  ): Promise<VolunteerProfileDetailDto> {
    const profile = await this.prisma.volunteerProfile.findFirst({
      where: { userId, deletedAt: null },
    });

    if (!profile) {
      throw new NotFoundException({
        code: 'VOLUNTEER_PROFILE_NOT_FOUND',
        message: 'Complete volunteer onboarding first',
      });
    }

    if (
      profile.verificationStatus === PrismaVolunteerVerificationStatus.SUSPENDED &&
      input.availability === VolunteerAvailability.AVAILABLE
    ) {
      throw new ForbiddenException({
        code: 'VOLUNTEER_SUSPENDED',
        message: 'Suspended volunteer accounts cannot enter AVAILABLE duty status',
      });
    }

    const updated = await this.prisma.volunteerProfile.update({
      where: { id: profile.id },
      data: {
        availability: input.availability as PrismaVolunteerAvailability,
        ...(input.locationSharingConsent !== undefined
          ? { locationSharingConsent: input.locationSharingConsent }
          : {}),
      },
      include: VOLUNTEER_DETAIL_INCLUDE,
    });

    await this.auditService.record({
      actorUserId: userId,
      actorRole: RoleCode.VOLUNTEER,
      action: 'volunteer.availability_updated',
      entityType: 'volunteer_profile',
      entityId: updated.id,
      beforeState: { availability: profile.availability },
      afterState: {
        availability: updated.availability,
        locationSharingConsent: updated.locationSharingConsent,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return this.toDto(updated);
  }

  async recordLocation(userId: string, input: RecordVolunteerLocationInput) {
    const profile = await this.prisma.volunteerProfile.findFirst({
      where: { userId, deletedAt: null },
    });

    if (!profile) {
      throw new NotFoundException({
        code: 'VOLUNTEER_PROFILE_NOT_FOUND',
        message: 'Volunteer profile not found',
      });
    }

    if (!profile.locationSharingConsent) {
      throw new ForbiddenException({
        code: 'VOLUNTEER_LOCATION_CONSENT_REQUIRED',
        message:
          'Explicit location sharing consent must be enabled before broadcasting duty location',
      });
    }

    const location = await this.prisma.volunteerLocation.create({
      data: {
        volunteerProfileId: profile.id,
        latitude: new Prisma.Decimal(input.latitude.toFixed(6)),
        longitude: new Prisma.Decimal(input.longitude.toFixed(6)),
        accuracyMeters: input.accuracyMeters ?? null,
        heading: input.heading ?? null,
        speedMps: input.speedMps ?? null,
      },
    });

    const payload = {
      volunteerProfileId: profile.id,
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
      recordedAt: location.recordedAt.toISOString(),
    };

    // Broadcast only to operational coordinators & administrators
    this.realtimeGateway.emitToRole(
      RoleCode.COORDINATOR,
      REALTIME_EVENTS.VOLUNTEER_LOCATION_UPDATED,
      payload,
    );
    this.realtimeGateway.emitToRole(
      RoleCode.ADMINISTRATOR,
      REALTIME_EVENTS.VOLUNTEER_LOCATION_UPDATED,
      payload,
    );

    return payload;
  }

  async uploadVerificationDocument(
    userId: string,
    documentType: string,
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
    ctx: RequestClientContext,
  ) {
    const profile = await this.prisma.volunteerProfile.findFirst({
      where: { userId, deletedAt: null },
    });

    if (!profile) {
      throw new NotFoundException({
        code: 'VOLUNTEER_PROFILE_NOT_FOUND',
        message: 'Initialize volunteer onboarding before submitting verification documents',
      });
    }

    const stored = await this.storageService.saveVolunteerVerificationDoc(profile.id, file);

    const record = await this.prisma.volunteerVerification.create({
      data: {
        volunteerProfileId: profile.id,
        documentType: documentType.trim().slice(0, 64) || 'GOVERNMENT_ID',
        documentStorageKey: stored.key,
        status: PrismaVolunteerVerificationStatus.PENDING,
      },
    });

    await this.auditService.record({
      actorUserId: userId,
      actorRole: RoleCode.VOLUNTEER,
      action: 'volunteer.verification_submitted',
      entityType: 'volunteer_verification',
      entityId: record.id,
      afterState: { documentType: record.documentType },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return {
      id: record.id,
      documentType: record.documentType,
      status: record.status as VolunteerVerificationStatus,
      reviewNotes: record.reviewNotes,
      submittedAt: record.submittedAt.toISOString(),
      reviewedAt: null,
    };
  }

  async listVolunteers(
    query: PaginationQueryInput & {
      verificationStatus?: VolunteerVerificationStatus;
      availability?: VolunteerAvailability;
    },
  ) {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.VolunteerProfileWhereInput = {
      deletedAt: null,
      ...(query.verificationStatus
        ? {
            verificationStatus:
              query.verificationStatus as PrismaVolunteerVerificationStatus,
          }
        : {}),
      ...(query.availability
        ? { availability: query.availability as PrismaVolunteerAvailability }
        : {}),
      ...(query.search
        ? {
            OR: [
              { city: { contains: query.search, mode: 'insensitive' } },
              { region: { contains: query.search, mode: 'insensitive' } },
              {
                user: {
                  fullName: { contains: query.search, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.volunteerProfile.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: VOLUNTEER_DETAIL_INCLUDE,
      }),
      this.prisma.volunteerProfile.count({ where }),
    ]);

    const pagination: PaginationMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };

    return {
      items: items.map((item) => this.toDto(item)),
      pagination,
    };
  }

  async reviewVerification(
    volunteerProfileId: string,
    reviewer: AuthenticatedPrincipal,
    input: ReviewVolunteerVerificationInput,
    ctx: RequestClientContext,
  ): Promise<VolunteerProfileDetailDto> {
    const existing = await this.prisma.volunteerProfile.findFirst({
      where: { id: volunteerProfileId, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'VOLUNTEER_PROFILE_NOT_FOUND',
        message: 'Volunteer profile not found',
      });
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.volunteerVerification.updateMany({
        where: {
          volunteerProfileId,
          status: PrismaVolunteerVerificationStatus.PENDING,
        },
        data: {
          status: input.status as PrismaVolunteerVerificationStatus,
          reviewedByUserId: reviewer.userId,
          reviewNotes: input.reviewNotes ?? null,
          reviewedAt: now,
        },
      });

      if (input.status === VolunteerVerificationStatus.VERIFIED) {
        await tx.volunteerSkill.updateMany({
          where: { volunteerProfileId },
          data: { verifiedByCoordinator: true },
        });
      }

      return tx.volunteerProfile.update({
        where: { id: volunteerProfileId },
        data: {
          verificationStatus: input.status as PrismaVolunteerVerificationStatus,
          ...(input.status === VolunteerVerificationStatus.VERIFIED
            ? { verifiedAt: now }
            : {}),
          ...(input.status === VolunteerVerificationStatus.SUSPENDED
            ? { availability: PrismaVolunteerAvailability.UNAVAILABLE }
            : {}),
        },
        include: VOLUNTEER_DETAIL_INCLUDE,
      });
    });

    await this.auditService.record({
      actorUserId: reviewer.userId,
      actorRole: reviewer.roles.join(','),
      action: 'volunteer.verification_reviewed',
      entityType: 'volunteer_profile',
      entityId: volunteerProfileId,
      beforeState: { verificationStatus: existing.verificationStatus },
      afterState: {
        verificationStatus: updated.verificationStatus,
        reviewNotes: input.reviewNotes,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    await this.notificationsService.createAndDispatch({
      userId: updated.userId,
      title: `Volunteer Verification: ${updated.verificationStatus}`,
      body:
        updated.verificationStatus === VolunteerVerificationStatus.VERIFIED
          ? 'Your volunteer credentials have been verified. You can now set your availability to receive emergency assignments.'
          : `Your verification status was updated to ${updated.verificationStatus}.${input.reviewNotes ? ` Note: ${input.reviewNotes}` : ''}`,
      payload: { volunteerProfileId: updated.id, status: updated.verificationStatus },
    });

    return this.toDto(updated);
  }

  async downloadVerificationDocument(verificationId: string) {
    const verification = await this.prisma.volunteerVerification.findUnique({
      where: { id: verificationId },
    });

    if (!verification) {
      throw new NotFoundException({
        code: 'VERIFICATION_NOT_FOUND',
        message: 'Verification record not found',
      });
    }

    const buffer = await this.storageService.readVolunteerVerificationDoc(
      verification.documentStorageKey,
    );
    const ext = verification.documentStorageKey.split('.').pop()?.toLowerCase();
    const mimeType =
      ext === 'pdf'
        ? 'application/pdf'
        : ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : 'image/jpeg';

    return { buffer, mimeType, fileName: `verification-${verification.id}.${ext ?? 'bin'}` };
  }

  private toDto(profile: VolunteerDetailWithRelations): VolunteerProfileDetailDto {
    return {
      id: profile.id,
      userId: profile.userId,
      fullName: profile.user.fullName,
      email: profile.user.email,
      phone: profile.user.phone,
      verificationStatus: profile.verificationStatus as VolunteerVerificationStatus,
      availability: profile.availability as VolunteerAvailability,
      locationSharingConsent: profile.locationSharingConsent,
      baseLatitude:
        profile.baseLatitude !== null ? Number(profile.baseLatitude) : null,
      baseLongitude:
        profile.baseLongitude !== null ? Number(profile.baseLongitude) : null,
      city: profile.city,
      region: profile.region,
      maxRadiusKm: profile.maxRadiusKm,
      availableResources: Array.isArray(profile.availableResources)
        ? (profile.availableResources as string[])
        : [],
      bio: profile.bio,
      verifiedAt: profile.verifiedAt?.toISOString() ?? null,
      skills: profile.skills.map((vs) => ({
        id: vs.id,
        skillId: vs.skillId,
        code: vs.skill.code,
        name: vs.skill.name,
        category: vs.skill.category,
        certificationRef: vs.certificationRef,
        yearsExperience: vs.yearsExperience,
        verifiedByCoordinator: vs.verifiedByCoordinator,
      })),
      verifications: profile.verifications.map((v) => ({
        id: v.id,
        documentType: v.documentType,
        status: v.status as VolunteerVerificationStatus,
        reviewNotes: v.reviewNotes,
        submittedAt: v.submittedAt.toISOString(),
        reviewedAt: v.reviewedAt?.toISOString() ?? null,
      })),
      createdAt: profile.createdAt.toISOString(),
      updatedAt: profile.updatedAt.toISOString(),
    };
  }
}
