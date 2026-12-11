import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentStatus as PrismaAssignmentStatus,
  IncidentStatus as PrismaIncidentStatus,
  Prisma,
  VolunteerAvailability as PrismaVolunteerAvailability,
  VolunteerVerificationStatus as PrismaVolunteerVerificationStatus,
} from '@prisma/client';
import {
  AssignmentDto,
  AssignmentStatus,
  HazardType,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
  REALTIME_EVENTS,
  RoleCode,
} from '@resqnet/shared-types';
import {
  CreateAssignmentInput,
  RespondAssignmentInput,
  UpdateAssignmentProgressInput,
} from '@resqnet/validation';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RequestClientContext } from '../auth/auth.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { MatchingEngineService } from './matching-engine.service';

const ASSIGNMENT_FULL_INCLUDE = {
  volunteerProfile: {
    include: {
      user: { select: { id: true, fullName: true } },
    },
  },
  incident: {
    include: {
      location: true,
    },
  },
} satisfies Prisma.AssignmentInclude;

type AssignmentWithRelations = Prisma.AssignmentGetPayload<{
  include: typeof ASSIGNMENT_FULL_INCLUDE;
}>;

const ACTIVE_ASSIGNMENT_STATUSES: PrismaAssignmentStatus[] = [
  PrismaAssignmentStatus.PENDING_ACCEPTANCE,
  PrismaAssignmentStatus.ACCEPTED,
  PrismaAssignmentStatus.EN_ROUTE,
  PrismaAssignmentStatus.ON_SCENE,
];

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly matchingEngine: MatchingEngineService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  async assignVolunteer(
    actor: AuthenticatedPrincipal,
    input: CreateAssignmentInput,
    ctx: RequestClientContext,
  ): Promise<AssignmentDto> {
    const candidates = await this.matchingEngine.findRankedCandidates(input.incidentId, 100);
    const candidateEval = candidates.find(
      (c) => c.volunteerProfileId === input.volunteerProfileId,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      // Acquire row-level locks to prevent concurrent conflicting assignments
      await tx.$queryRaw`SELECT id FROM incidents WHERE id = ${input.incidentId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM volunteer_profiles WHERE id = ${input.volunteerProfileId}::uuid FOR UPDATE`;

      const incident = await tx.incident.findFirst({
        where: { id: input.incidentId, deletedAt: null },
      });
      if (!incident) {
        throw new NotFoundException({
          code: 'INCIDENT_NOT_FOUND',
          message: 'Incident not found',
        });
      }

      const isSensitive =
        incident.priority === IncidentPriority.CRITICAL ||
        incident.category === IncidentCategory.MEDICAL ||
        incident.category === IncidentCategory.RESCUE;

      if (isSensitive && !input.coordinatorConfirmed) {
        throw new BadRequestException({
          code: 'ASSIGNMENT_CONFIRMATION_REQUIRED',
          message:
            'Sensitive critical, medical, or rescue assignments require explicit coordinator confirmation',
        });
      }

      if (
        ![
          PrismaIncidentStatus.OPEN,
          PrismaIncidentStatus.VERIFIED,
          PrismaIncidentStatus.NEEDS_REVIEW,
          PrismaIncidentStatus.ASSIGNED,
        ].includes(
          incident.status as 'OPEN' | 'VERIFIED' | 'NEEDS_REVIEW' | 'ASSIGNED',
        )
      ) {
        throw new BadRequestException({
          code: 'INCIDENT_NOT_ASSIGNABLE',
          message: `Cannot assign volunteer while incident is in ${incident.status} status`,
        });
      }

      const volunteer = await tx.volunteerProfile.findFirst({
        where: { id: input.volunteerProfileId, deletedAt: null },
      });

      if (!volunteer) {
        throw new NotFoundException({
          code: 'VOLUNTEER_NOT_FOUND',
          message: 'Volunteer profile not found',
        });
      }

      if (
        volunteer.verificationStatus !== PrismaVolunteerVerificationStatus.VERIFIED
      ) {
        throw new BadRequestException({
          code: 'VOLUNTEER_NOT_VERIFIED',
          message: 'Only VERIFIED volunteers may receive incident assignments',
        });
      }

      if (volunteer.availability !== PrismaVolunteerAvailability.AVAILABLE) {
        throw new ConflictException({
          code: 'VOLUNTEER_UNAVAILABLE',
          message: `Volunteer is currently ${volunteer.availability}`,
        });
      }

      const conflicting = await tx.assignment.findFirst({
        where: {
          volunteerProfileId: input.volunteerProfileId,
          status: { in: ACTIVE_ASSIGNMENT_STATUSES },
        },
      });

      if (conflicting) {
        throw new ConflictException({
          code: 'VOLUNTEER_CONFLICTING_ASSIGNMENT',
          message: 'Volunteer already holds an active or pending assignment',
        });
      }

      // Cancel unaccepted pending assignment on this incident if reassigning
      await tx.assignment.updateMany({
        where: {
          incidentId: input.incidentId,
          status: PrismaAssignmentStatus.PENDING_ACCEPTANCE,
        },
        data: { status: PrismaAssignmentStatus.CANCELLED },
      });

      try {
        const assignment = await tx.assignment.create({
          data: {
            incidentId: input.incidentId,
            volunteerProfileId: input.volunteerProfileId,
            assignedByUserId: actor.userId,
            status: PrismaAssignmentStatus.PENDING_ACCEPTANCE,
            matchScore: candidateEval?.totalScore ?? 0,
            coordinatorConfirmed: input.coordinatorConfirmed,
          },
          include: ASSIGNMENT_FULL_INCLUDE,
        });

        await tx.incident.update({
          where: { id: input.incidentId },
          data: {
            status: PrismaIncidentStatus.ASSIGNED,
            assignedAt: new Date(),
            updates: {
              create: {
                actorUserId: actor.userId,
                previousStatus: incident.status,
                newStatus: PrismaIncidentStatus.ASSIGNED,
                note: `Assigned to volunteer ${assignment.volunteerProfile.user.fullName} (score ${Math.round(assignment.matchScore)})`,
              },
            },
          },
        });

        return assignment;
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new ConflictException({
            code: 'VOLUNTEER_CONFLICTING_ASSIGNMENT',
            message: 'Concurrent assignment conflict detected for this volunteer',
          });
        }
        throw err;
      }
    });

    await this.auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.roles.join(','),
      action: 'assignment.created',
      entityType: 'assignment',
      entityId: created.id,
      afterState: {
        incidentId: created.incidentId,
        volunteerProfileId: created.volunteerProfileId,
        matchScore: created.matchScore,
        coordinatorConfirmed: created.coordinatorConfirmed,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    await this.notificationsService.createAndDispatch({
      userId: created.volunteerProfile.userId,
      title: `New Assignment: ${created.incident.referenceCode}`,
      body: `You have been matched to a ${created.incident.priority} ${created.incident.category} emergency. Review requirements and accept or decline.`,
      payload: {
        assignmentId: created.id,
        incidentId: created.incidentId,
      },
    });

    const rtPayload = {
      assignmentId: created.id,
      incidentId: created.incidentId,
      volunteerProfileId: created.volunteerProfileId,
      status: created.status,
      updatedAt: created.updatedAt.toISOString(),
    };
    this.realtimeGateway.emitToUser(
      created.volunteerProfile.userId,
      REALTIME_EVENTS.INCIDENT_ASSIGNED,
      rtPayload,
    );
    this.realtimeGateway.emitToRole(
      RoleCode.COORDINATOR,
      REALTIME_EVENTS.INCIDENT_ASSIGNED,
      rtPayload,
    );
    this.realtimeGateway.emitToIncident(
      created.incidentId,
      REALTIME_EVENTS.INCIDENT_ASSIGNED,
      rtPayload,
    );

    return this.toDto(created);
  }

  async listMyAssignments(userId: string): Promise<AssignmentDto[]> {
    const profile = await this.prisma.volunteerProfile.findFirst({
      where: { userId, deletedAt: null },
      select: { id: true },
    });

    if (!profile) {
      return [];
    }

    const items = await this.prisma.assignment.findMany({
      where: { volunteerProfileId: profile.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: ASSIGNMENT_FULL_INCLUDE,
    });

    return items.map((item) => this.toDto(item));
  }

  async respondToAssignment(
    assignmentId: string,
    principal: AuthenticatedPrincipal,
    input: RespondAssignmentInput,
    ctx: RequestClientContext,
  ): Promise<AssignmentDto> {
    const existing = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: ASSIGNMENT_FULL_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'ASSIGNMENT_NOT_FOUND',
        message: 'Assignment not found',
      });
    }

    if (existing.volunteerProfile.userId !== principal.userId) {
      throw new ForbiddenException({
        code: 'ASSIGNMENT_FORBIDDEN',
        message: 'Only the assigned volunteer can respond to this dispatch',
      });
    }

    if (existing.status !== PrismaAssignmentStatus.PENDING_ACCEPTANCE) {
      throw new BadRequestException({
        code: 'ASSIGNMENT_ALREADY_RESPONDED',
        message: `Cannot respond while assignment is ${existing.status}`,
      });
    }

    if (input.action === 'DECLINE') {
      const declineNote = input.reason?.trim() || 'Volunteer declined assignment';
      const updated = await this.prisma.$transaction(async (tx) => {
        const declined = await tx.assignment.update({
          where: { id: assignmentId },
          data: {
            status: PrismaAssignmentStatus.DECLINED,
            declineReason: declineNote,
          },
          include: ASSIGNMENT_FULL_INCLUDE,
        });

        await tx.incident.update({
          where: { id: existing.incidentId },
          data: {
            status: PrismaIncidentStatus.VERIFIED,
            updates: {
              create: {
                actorUserId: principal.userId,
                previousStatus: existing.incident.status,
                newStatus: PrismaIncidentStatus.VERIFIED,
                note: `Assignment declined by ${existing.volunteerProfile.user.fullName}: ${declineNote}`,
              },
            },
          },
        });

        return declined;
      });

      await this.auditService.record({
        actorUserId: principal.userId,
        actorRole: RoleCode.VOLUNTEER,
        action: 'assignment.declined',
        entityType: 'assignment',
        entityId: updated.id,
        afterState: { reason: declineNote },
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        requestId: ctx.requestId,
      });

      const rtPayload = {
        assignmentId: updated.id,
        incidentId: updated.incidentId,
        volunteerProfileId: updated.volunteerProfileId,
        status: updated.status,
        updatedAt: updated.updatedAt.toISOString(),
      };
      this.realtimeGateway.emitToRole(
        RoleCode.COORDINATOR,
        REALTIME_EVENTS.ASSIGNMENT_DECLINED,
        rtPayload,
      );
      this.realtimeGateway.emitToIncident(
        updated.incidentId,
        REALTIME_EVENTS.ASSIGNMENT_DECLINED,
        rtPayload,
      );

      return this.toDto(updated);
    }

    // ACCEPT flow inside transaction locking volunteer row
    const accepted = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM volunteer_profiles WHERE id = ${existing.volunteerProfileId}::uuid FOR UPDATE`;

      const otherActive = await tx.assignment.findFirst({
        where: {
          volunteerProfileId: existing.volunteerProfileId,
          id: { not: assignmentId },
          status: {
            in: [
              PrismaAssignmentStatus.ACCEPTED,
              PrismaAssignmentStatus.EN_ROUTE,
              PrismaAssignmentStatus.ON_SCENE,
            ],
          },
        },
      });

      if (otherActive) {
        throw new ConflictException({
          code: 'VOLUNTEER_CONFLICTING_ASSIGNMENT',
          message: 'You already have another active assignment in progress',
        });
      }

      const upd = await tx.assignment.update({
        where: { id: assignmentId },
        data: {
          status: PrismaAssignmentStatus.ACCEPTED,
          acceptedAt: new Date(),
        },
        include: ASSIGNMENT_FULL_INCLUDE,
      });

      await tx.volunteerProfile.update({
        where: { id: existing.volunteerProfileId },
        data: { availability: PrismaVolunteerAvailability.BUSY },
      });

      await tx.incidentUpdate.create({
        data: {
          incidentId: existing.incidentId,
          actorUserId: principal.userId,
          note: `Volunteer ${existing.volunteerProfile.user.fullName} accepted the assignment`,
        },
      });

      return upd;
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: RoleCode.VOLUNTEER,
      action: 'assignment.accepted',
      entityType: 'assignment',
      entityId: accepted.id,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    await this.notificationsService.createAndDispatch({
      userId: accepted.incident.reporterUserId,
      title: `Volunteer Assigned (${accepted.incident.referenceCode})`,
      body: `${accepted.volunteerProfile.user.fullName} has accepted your SOS request and is preparing to respond.`,
      payload: { incidentId: accepted.incidentId, assignmentId: accepted.id },
    });

    const rtPayload = {
      assignmentId: accepted.id,
      incidentId: accepted.incidentId,
      volunteerProfileId: accepted.volunteerProfileId,
      status: accepted.status,
      updatedAt: accepted.updatedAt.toISOString(),
    };
    this.realtimeGateway.emitToRole(
      RoleCode.COORDINATOR,
      REALTIME_EVENTS.ASSIGNMENT_ACCEPTED,
      rtPayload,
    );
    this.realtimeGateway.emitToIncident(
      accepted.incidentId,
      REALTIME_EVENTS.ASSIGNMENT_ACCEPTED,
      rtPayload,
    );

    return this.toDto(accepted);
  }

  async updateAssignmentProgress(
    assignmentId: string,
    principal: AuthenticatedPrincipal,
    input: UpdateAssignmentProgressInput,
    ctx: RequestClientContext,
  ): Promise<AssignmentDto> {
    const existing = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: ASSIGNMENT_FULL_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'ASSIGNMENT_NOT_FOUND',
        message: 'Assignment not found',
      });
    }

    if (existing.volunteerProfile.userId !== principal.userId) {
      throw new ForbiddenException({
        code: 'ASSIGNMENT_FORBIDDEN',
        message: 'Only the assigned volunteer can update assignment progress',
      });
    }

    if (
      input.status === 'FAILED' &&
      (!input.safetyConcernNote || input.safetyConcernNote.trim().length < 5)
    ) {
      throw new BadRequestException({
        code: 'SAFETY_CONCERN_NOTE_REQUIRED',
        message:
          'Reporting inability to complete requires a safety or operational reason (min 5 chars)',
      });
    }

    const allowedTargets: Record<string, string[]> = {
      [PrismaAssignmentStatus.ACCEPTED]: ['EN_ROUTE', 'FAILED'],
      [PrismaAssignmentStatus.EN_ROUTE]: ['ON_SCENE', 'COMPLETED', 'FAILED'],
      [PrismaAssignmentStatus.ON_SCENE]: ['COMPLETED', 'FAILED'],
    };

    if (!(allowedTargets[existing.status] ?? []).includes(input.status)) {
      throw new BadRequestException({
        code: 'ASSIGNMENT_INVALID_TRANSITION',
        message: `Cannot move assignment from ${existing.status} to ${input.status}`,
      });
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const nextAssignment = await tx.assignment.update({
        where: { id: assignmentId },
        data: {
          status: input.status as PrismaAssignmentStatus,
          ...(input.status === 'EN_ROUTE' ? { enRouteAt: now } : {}),
          ...(input.status === 'COMPLETED' ? { completedAt: now } : {}),
          ...(input.safetyConcernNote
            ? { safetyConcernNote: input.safetyConcernNote }
            : {}),
        },
        include: ASSIGNMENT_FULL_INCLUDE,
      });

      if (input.status === 'EN_ROUTE') {
        await tx.incident.update({
          where: { id: existing.incidentId },
          data: {
            status: PrismaIncidentStatus.EN_ROUTE,
            updates: {
              create: {
                actorUserId: principal.userId,
                previousStatus: existing.incident.status,
                newStatus: PrismaIncidentStatus.EN_ROUTE,
                note: input.note ?? 'Responder is en route to incident location',
              },
            },
          },
        });
      } else if (input.status === 'ON_SCENE') {
        await tx.incidentUpdate.create({
          data: {
            incidentId: existing.incidentId,
            actorUserId: principal.userId,
            note: input.note ?? 'Responder arrived on scene',
          },
        });
      } else if (input.status === 'COMPLETED') {
        await tx.volunteerProfile.update({
          where: { id: existing.volunteerProfileId },
          data: { availability: PrismaVolunteerAvailability.AVAILABLE },
        });
        await tx.incident.update({
          where: { id: existing.incidentId },
          data: {
            status: PrismaIncidentStatus.ASSISTANCE_PROVIDED,
            updates: {
              create: {
                actorUserId: principal.userId,
                previousStatus: existing.incident.status,
                newStatus: PrismaIncidentStatus.ASSISTANCE_PROVIDED,
                note:
                  input.note ??
                  'Volunteer completed field assistance; awaiting coordinator resolution confirmation',
              },
            },
          },
        });
      } else if (input.status === 'FAILED') {
        await tx.volunteerProfile.update({
          where: { id: existing.volunteerProfileId },
          data: { availability: PrismaVolunteerAvailability.AVAILABLE },
        });
        await tx.incident.update({
          where: { id: existing.incidentId },
          data: {
            status: PrismaIncidentStatus.NEEDS_REVIEW,
            updates: {
              create: {
                actorUserId: principal.userId,
                previousStatus: existing.incident.status,
                newStatus: PrismaIncidentStatus.NEEDS_REVIEW,
                note: `Responder reported safety/completion concern: ${input.safetyConcernNote}`,
              },
            },
          },
        });
      }

      return nextAssignment;
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: RoleCode.VOLUNTEER,
      action: `assignment.${input.status.toLowerCase()}`,
      entityType: 'assignment',
      entityId: updated.id,
      afterState: {
        status: updated.status,
        note: input.note,
        safetyConcernNote: input.safetyConcernNote,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    const rtEvent =
      input.status === 'EN_ROUTE'
        ? REALTIME_EVENTS.ASSIGNMENT_EN_ROUTE
        : REALTIME_EVENTS.INCIDENT_UPDATED;

    const rtPayload = {
      assignmentId: updated.id,
      incidentId: updated.incidentId,
      volunteerProfileId: updated.volunteerProfileId,
      status: updated.status,
      updatedAt: updated.updatedAt.toISOString(),
    };
    this.realtimeGateway.emitToRole(RoleCode.COORDINATOR, rtEvent, rtPayload);
    this.realtimeGateway.emitToIncident(updated.incidentId, rtEvent, rtPayload);

    return this.toDto(updated);
  }

  private toDto(assignment: AssignmentWithRelations): AssignmentDto {
    const revealExact = [
      PrismaAssignmentStatus.ACCEPTED,
      PrismaAssignmentStatus.EN_ROUTE,
      PrismaAssignmentStatus.ON_SCENE,
      PrismaAssignmentStatus.COMPLETED,
    ].includes(
      assignment.status as 'ACCEPTED' | 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED',
    );

    const loc = assignment.incident.location;
    const rawLat = loc ? Number(loc.latitude) : null;
    const rawLng = loc ? Number(loc.longitude) : null;

    return {
      id: assignment.id,
      incidentId: assignment.incidentId,
      volunteerProfileId: assignment.volunteerProfileId,
      volunteerName: assignment.volunteerProfile.user.fullName,
      assignedByUserId: assignment.assignedByUserId,
      status: assignment.status as AssignmentStatus,
      matchScore: assignment.matchScore,
      coordinatorConfirmed: assignment.coordinatorConfirmed,
      declineReason: assignment.declineReason,
      safetyConcernNote: assignment.safetyConcernNote,
      acceptedAt: assignment.acceptedAt?.toISOString() ?? null,
      enRouteAt: assignment.enRouteAt?.toISOString() ?? null,
      completedAt: assignment.completedAt?.toISOString() ?? null,
      createdAt: assignment.createdAt.toISOString(),
      updatedAt: assignment.updatedAt.toISOString(),
      incident: {
        id: assignment.incident.id,
        referenceCode: assignment.incident.referenceCode,
        category: assignment.incident.category as IncidentCategory,
        hazardType: assignment.incident.hazardType as HazardType,
        priority: assignment.incident.priority as IncidentPriority,
        status: assignment.incident.status as IncidentStatus,
        title: assignment.incident.title,
        description: assignment.incident.description,
        affectedPeopleCount: assignment.incident.affectedPeopleCount,
        requiredAssistance: Array.isArray(assignment.incident.requiredAssistance)
          ? (assignment.incident.requiredAssistance as string[])
          : [],
        latitude:
          rawLat === null
            ? null
            : revealExact
              ? rawLat
              : Number((Math.round(rawLat * 200) / 200).toFixed(3)),
        longitude:
          rawLng === null
            ? null
            : revealExact
              ? rawLng
              : Number((Math.round(rawLng * 200) / 200).toFixed(3)),
        isApproximateLocation: !revealExact,
        addressText: revealExact ? (loc?.addressText ?? null) : null,
      },
    };
  }
}
