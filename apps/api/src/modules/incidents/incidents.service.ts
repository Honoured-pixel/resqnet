import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentStatus as PrismaAssignmentStatus,
  ContactPreference as PrismaContactPreference,
  HazardType as PrismaHazardType,
  IncidentCategory as PrismaIncidentCategory,
  IncidentPriority as PrismaIncidentPriority,
  IncidentStatus as PrismaIncidentStatus,
  LocationSource as PrismaLocationSource,
  Prisma,
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import {
  ContactPreference,
  HazardType,
  IncidentAttachmentDto,
  IncidentCategory,
  IncidentDto,
  IncidentPriority,
  IncidentStatus,
  LocationSource,
  MedicalUrgencyLevel,
  PaginationMeta,
  PriorityFactorBreakdown,
  REALTIME_EVENTS,
  RoleCode,
} from '@resqnet/shared-types';
import {
  CancelIncidentInput,
  CreateSosIncidentInput,
  ListIncidentsQueryInput,
  OverrideIncidentPriorityInput,
  TransitionIncidentStatusInput,
  UpdateSosIncidentInput,
  VerifyIncidentInput,
} from '@resqnet/validation';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RequestClientContext } from '../auth/auth.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { StorageService, StoredFileResult } from '../storage/storage.service';
import { IncidentStateMachineService } from './incident-state-machine.service';
import { PriorityEngineService } from './priority-engine.service';

const INCIDENT_FULL_INCLUDE = {
  reporter: {
    select: { id: true, fullName: true },
  },
  location: true,
  updates: {
    orderBy: { createdAt: 'desc' },
    include: {
      actor: { select: { id: true, fullName: true } },
    },
  },
  assignments: {
    where: {
      status: {
        in: [
          PrismaAssignmentStatus.PENDING_ACCEPTANCE,
          PrismaAssignmentStatus.ACCEPTED,
          PrismaAssignmentStatus.EN_ROUTE,
          PrismaAssignmentStatus.ON_SCENE,
        ],
      },
    },
    take: 1,
    orderBy: { createdAt: 'desc' },
    include: {
      volunteerProfile: {
        include: {
          user: { select: { fullName: true } },
        },
      },
    },
  },
} satisfies Prisma.IncidentInclude;

const PRIORITY_RANK: Record<IncidentPriority, number> = {
  [IncidentPriority.CRITICAL]: 1,
  [IncidentPriority.HIGH]: 2,
  [IncidentPriority.MEDIUM]: 3,
  [IncidentPriority.LOW]: 4,
  [IncidentPriority.UNVERIFIED]: 5,
  [IncidentPriority.RESOLVED]: 6,
};

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly priorityEngine: PriorityEngineService,
    private readonly stateMachine: IncidentStateMachineService,
    private readonly storageService: StorageService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeGateway: RealtimeGateway,
  ) {}

  async createIncident(
    reporterUserId: string,
    input: CreateSosIncidentInput,
    ctx: RequestClientContext,
  ): Promise<IncidentDto> {
    const existing = await this.prisma.incident.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: INCIDENT_FULL_INCLUDE,
    });

    if (existing) {
      if (existing.reporterUserId !== reporterUserId) {
        throw new ConflictException({
          code: 'INCIDENT_IDEMPOTENCY_CONFLICT',
          message: 'Idempotency key belongs to a different account',
        });
      }
      return this.toDto(existing, { idempotentReplay: true });
    }

    const evaluation = this.priorityEngine.evaluate({
      category: input.category,
      hazardType: input.hazardType,
      immediateDanger: input.immediateDanger,
      medicalUrgency: input.medicalUrgency,
      affectedPeopleCount: input.affectedPeopleCount,
      environmentalHazards: input.environmentalHazards,
      vulnerabilityContext: input.vulnerabilityContext,
      waitingMinutes: 0,
      isCoordinatorVerified: false,
    });

    const referenceCode = this.generateReferenceCode();
    const autoTitle =
      input.title ??
      `${input.category.replace(/_/g, ' ')} SOS (${input.affectedPeopleCount} affected)`;

    const created = await this.prisma.$transaction(async (tx) => {
      return tx.incident.create({
        data: {
          referenceCode,
          idempotencyKey: input.idempotencyKey,
          reporterUserId,
          category: input.category as PrismaIncidentCategory,
          hazardType: input.hazardType as PrismaHazardType,
          priority: evaluation.priority as PrismaIncidentPriority,
          calculatedPriorityScore: evaluation.score,
          status: PrismaIncidentStatus.OPEN,
          title: autoTitle,
          description: input.description,
          affectedPeopleCount: input.affectedPeopleCount,
          immediateDanger: input.immediateDanger,
          medicalUrgency: input.medicalUrgency,
          environmentalHazards: input.environmentalHazards as Prisma.InputJsonValue,
          vulnerabilityContext: input.vulnerabilityContext ?? null,
          requiredAssistance: input.requiredAssistance as Prisma.InputJsonValue,
          contactPreference: input.contactPreference as PrismaContactPreference,
          attachmentKeys: [] as Prisma.InputJsonValue,
          location: {
            create: {
              latitude: new Prisma.Decimal(input.location.latitude.toFixed(6)),
              longitude: new Prisma.Decimal(input.location.longitude.toFixed(6)),
              accuracyMeters: input.location.accuracyMeters ?? null,
              addressText: input.location.addressText ?? null,
              landmark: input.location.landmark ?? null,
              source: input.location.source as PrismaLocationSource,
              isExactRestricted: true,
            },
          },
          updates: {
            create: {
              actorUserId: reporterUserId,
              newStatus: PrismaIncidentStatus.OPEN,
              newPriority: evaluation.priority as PrismaIncidentPriority,
              note: 'SOS request submitted by citizen',
              metadata: {
                priorityBreakdown: evaluation.breakdown,
                score: evaluation.score,
              } as unknown as Prisma.InputJsonValue,
            },
          },
        },
        include: INCIDENT_FULL_INCLUDE,
      });
    });

    await this.auditService.record({
      actorUserId: reporterUserId,
      actorRole: RoleCode.CITIZEN,
      action: 'incident.created',
      entityType: 'incident',
      entityId: created.id,
      afterState: {
        referenceCode: created.referenceCode,
        category: created.category,
        priority: created.priority,
        score: created.calculatedPriorityScore,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    await this.notificationsService.createAndDispatch({
      userId: reporterUserId,
      title: `SOS Received (${created.referenceCode})`,
      body: `Your ${created.category.replace(/_/g, ' ').toLowerCase()} SOS has been logged with initial ${created.priority} priority and awaits coordinator review.`,
      payload: { incidentId: created.id, referenceCode: created.referenceCode },
    });

    this.emitIncidentEvent(REALTIME_EVENTS.INCIDENT_CREATED, created);
    return this.toDto(created, { breakdownOverride: evaluation.breakdown });
  }

  async listMyIncidents(userId: string, query: ListIncidentsQueryInput) {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.IncidentWhereInput = {
      reporterUserId: userId,
      deletedAt: null,
      ...(query.status ? { status: query.status as PrismaIncidentStatus } : {}),
      ...(query.priority ? { priority: query.priority as PrismaIncidentPriority } : {}),
      ...(query.category ? { category: query.category as PrismaIncidentCategory } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.incident.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: INCIDENT_FULL_INCLUDE,
      }),
      this.prisma.incident.count({ where }),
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

  async listAllIncidents(query: ListIncidentsQueryInput) {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.IncidentWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status as PrismaIncidentStatus } : {}),
      ...(query.priority ? { priority: query.priority as PrismaIncidentPriority } : {}),
      ...(query.category ? { category: query.category as PrismaIncidentCategory } : {}),
      ...(query.search
        ? {
            OR: [
              { referenceCode: { contains: query.search, mode: 'insensitive' } },
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rawItems, total] = await Promise.all([
      this.prisma.incident.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: [{ calculatedPriorityScore: 'desc' }, { createdAt: 'asc' }],
        include: INCIDENT_FULL_INCLUDE,
      }),
      this.prisma.incident.count({ where }),
    ]);

    // Prioritize urgency first, then score, then wait age
    const sorted = [...rawItems].sort((a, b) => {
      const rankA = PRIORITY_RANK[a.priority as IncidentPriority] ?? 99;
      const rankB = PRIORITY_RANK[b.priority as IncidentPriority] ?? 99;
      if (rankA !== rankB) return rankA - rankB;
      if (b.calculatedPriorityScore !== a.calculatedPriorityScore) {
        return b.calculatedPriorityScore - a.calculatedPriorityScore;
      }
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    const pagination: PaginationMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };

    return {
      items: sorted.map((item) => this.toDto(item)),
      pagination,
    };
  }

  async getIncidentById(
    incidentId: string,
    principal: AuthenticatedPrincipal,
  ): Promise<IncidentDto> {
    const incident = await this.findAuthorizedIncident(incidentId, principal);
    return this.toDto(incident);
  }

  async updateCitizenIncident(
    incidentId: string,
    principal: AuthenticatedPrincipal,
    input: UpdateSosIncidentInput,
    ctx: RequestClientContext,
  ): Promise<IncidentDto> {
    const existing = await this.findAuthorizedIncident(incidentId, principal);
    const isCoordinatorOrAdmin = this.isPrivileged(principal.roles);

    if (existing.reporterUserId !== principal.userId && !isCoordinatorOrAdmin) {
      throw new ForbiddenException({
        code: 'INCIDENT_UPDATE_FORBIDDEN',
        message: 'Only the incident reporter or a coordinator can update details',
      });
    }

    if (
      ![
        PrismaIncidentStatus.OPEN,
        PrismaIncidentStatus.VERIFIED,
        PrismaIncidentStatus.NEEDS_REVIEW,
      ].includes(existing.status as 'OPEN' | 'VERIFIED' | 'NEEDS_REVIEW')
    ) {
      throw new BadRequestException({
        code: 'INCIDENT_NOT_EDITABLE',
        message: `Incident cannot be edited while in ${existing.status} status`,
      });
    }

    const nextAffected = input.affectedPeopleCount ?? existing.affectedPeopleCount;
    const nextImmediateDanger = input.immediateDanger ?? existing.immediateDanger;
    const nextMedical =
      (input.medicalUrgency as MedicalUrgencyLevel | undefined) ??
      (existing.medicalUrgency as MedicalUrgencyLevel);
    const nextHazards =
      input.environmentalHazards ??
      (Array.isArray(existing.environmentalHazards)
        ? (existing.environmentalHazards as string[])
        : []);
    const nextVulnerability =
      input.vulnerabilityContext !== undefined
        ? input.vulnerabilityContext
        : existing.vulnerabilityContext;

    const waitingMinutes = Math.floor(
      (Date.now() - existing.createdAt.getTime()) / 60_000,
    );

    const evaluation = this.priorityEngine.evaluate({
      category: existing.category as IncidentCategory,
      hazardType: existing.hazardType as HazardType,
      immediateDanger: nextImmediateDanger,
      medicalUrgency: nextMedical,
      affectedPeopleCount: nextAffected,
      environmentalHazards: nextHazards,
      vulnerabilityContext: nextVulnerability,
      waitingMinutes,
      isCoordinatorVerified: existing.verifiedAt !== null,
    });

    const shouldUpdatePriority = existing.priorityOverriddenBy === null;
    const nextPriority = shouldUpdatePriority
      ? (evaluation.priority as PrismaIncidentPriority)
      : existing.priority;

    const updated = await this.prisma.incident.update({
      where: { id: incidentId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.affectedPeopleCount !== undefined
          ? { affectedPeopleCount: input.affectedPeopleCount }
          : {}),
        ...(input.immediateDanger !== undefined
          ? { immediateDanger: input.immediateDanger }
          : {}),
        ...(input.medicalUrgency !== undefined
          ? { medicalUrgency: input.medicalUrgency }
          : {}),
        ...(input.environmentalHazards !== undefined
          ? { environmentalHazards: input.environmentalHazards as Prisma.InputJsonValue }
          : {}),
        ...(input.vulnerabilityContext !== undefined
          ? { vulnerabilityContext: input.vulnerabilityContext }
          : {}),
        ...(input.requiredAssistance !== undefined
          ? { requiredAssistance: input.requiredAssistance as Prisma.InputJsonValue }
          : {}),
        ...(input.contactPreference !== undefined
          ? { contactPreference: input.contactPreference as PrismaContactPreference }
          : {}),
        calculatedPriorityScore: evaluation.score,
        priority: nextPriority,
        updates: {
          create: {
            actorUserId: principal.userId,
            previousPriority: existing.priority,
            newPriority: nextPriority,
            note: input.note ?? 'Incident details updated',
            metadata: {
              priorityBreakdown: evaluation.breakdown,
              score: evaluation.score,
            } as unknown as Prisma.InputJsonValue,
          },
        },
      },
      include: INCIDENT_FULL_INCLUDE,
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: principal.roles.join(','),
      action: 'incident.updated',
      entityType: 'incident',
      entityId: updated.id,
      afterState: input as Record<string, unknown>,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    this.emitIncidentEvent(REALTIME_EVENTS.INCIDENT_UPDATED, updated);
    return this.toDto(updated, { breakdownOverride: evaluation.breakdown });
  }

  async cancelIncident(
    incidentId: string,
    principal: AuthenticatedPrincipal,
    input: CancelIncidentInput,
    ctx: RequestClientContext,
  ): Promise<IncidentDto> {
    const existing = await this.findAuthorizedIncident(incidentId, principal);

    this.stateMachine.validateTransition({
      currentStatus: existing.status as IncidentStatus,
      targetStatus: IncidentStatus.CANCELLED,
      actorRoles: principal.roles,
      isReporter: existing.reporterUserId === principal.userId,
      note: input.reason,
    });

    const updated = await this.prisma.incident.update({
      where: { id: incidentId },
      data: {
        status: PrismaIncidentStatus.CANCELLED,
        updates: {
          create: {
            actorUserId: principal.userId,
            previousStatus: existing.status,
            newStatus: PrismaIncidentStatus.CANCELLED,
            note: input.reason,
          },
        },
      },
      include: INCIDENT_FULL_INCLUDE,
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: principal.roles.join(','),
      action: 'incident.cancelled',
      entityType: 'incident',
      entityId: updated.id,
      beforeState: { status: existing.status },
      afterState: { status: updated.status, reason: input.reason },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    this.emitIncidentEvent(REALTIME_EVENTS.INCIDENT_UPDATED, updated);
    return this.toDto(updated);
  }

  async verifyIncident(
    incidentId: string,
    principal: AuthenticatedPrincipal,
    input: VerifyIncidentInput,
    ctx: RequestClientContext,
  ): Promise<IncidentDto> {
    const existing = await this.prisma.incident.findFirst({
      where: { id: incidentId, deletedAt: null },
      include: INCIDENT_FULL_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException({ code: 'INCIDENT_NOT_FOUND', message: 'Incident not found' });
    }

    this.stateMachine.validateTransition({
      currentStatus: existing.status as IncidentStatus,
      targetStatus: IncidentStatus.VERIFIED,
      actorRoles: principal.roles,
      isReporter: false,
      note: input.note,
    });

    const waitingMinutes = Math.floor(
      (Date.now() - existing.createdAt.getTime()) / 60_000,
    );
    const evaluation = this.priorityEngine.evaluate({
      category: existing.category as IncidentCategory,
      hazardType: existing.hazardType as HazardType,
      immediateDanger: existing.immediateDanger,
      medicalUrgency: existing.medicalUrgency as MedicalUrgencyLevel,
      affectedPeopleCount: existing.affectedPeopleCount,
      environmentalHazards: Array.isArray(existing.environmentalHazards)
        ? (existing.environmentalHazards as string[])
        : [],
      vulnerabilityContext: existing.vulnerabilityContext,
      waitingMinutes,
      isCoordinatorVerified: true,
    });

    const nextPriority =
      existing.priorityOverriddenBy === null
        ? (evaluation.priority as PrismaIncidentPriority)
        : existing.priority;

    const updated = await this.prisma.incident.update({
      where: { id: incidentId },
      data: {
        status: PrismaIncidentStatus.VERIFIED,
        verifiedAt: new Date(),
        calculatedPriorityScore: evaluation.score,
        priority: nextPriority,
        updates: {
          create: {
            actorUserId: principal.userId,
            previousStatus: existing.status,
            newStatus: PrismaIncidentStatus.VERIFIED,
            previousPriority: existing.priority,
            newPriority: nextPriority,
            note: input.note ?? 'Verified by emergency coordinator',
          },
        },
      },
      include: INCIDENT_FULL_INCLUDE,
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: principal.roles.join(','),
      action: 'incident.verified',
      entityType: 'incident',
      entityId: updated.id,
      beforeState: { status: existing.status },
      afterState: { status: updated.status, priority: updated.priority },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    await this.notificationsService.createAndDispatch({
      userId: updated.reporterUserId,
      title: `SOS Verified (${updated.referenceCode})`,
      body: 'An emergency coordinator has verified your report and is preparing response coordination.',
      payload: { incidentId: updated.id, referenceCode: updated.referenceCode },
    });

    this.emitIncidentEvent(REALTIME_EVENTS.INCIDENT_VERIFIED, updated);
    return this.toDto(updated, { breakdownOverride: evaluation.breakdown });
  }

  async overridePriority(
    incidentId: string,
    principal: AuthenticatedPrincipal,
    input: OverrideIncidentPriorityInput,
    ctx: RequestClientContext,
  ): Promise<IncidentDto> {
    const existing = await this.prisma.incident.findFirst({
      where: { id: incidentId, deletedAt: null },
      include: INCIDENT_FULL_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException({ code: 'INCIDENT_NOT_FOUND', message: 'Incident not found' });
    }

    const updated = await this.prisma.incident.update({
      where: { id: incidentId },
      data: {
        priority: input.priority as PrismaIncidentPriority,
        priorityOverriddenBy: principal.userId,
        updates: {
          create: {
            actorUserId: principal.userId,
            previousPriority: existing.priority,
            newPriority: input.priority as PrismaIncidentPriority,
            note: `Priority overridden to ${input.priority}: ${input.reason}`,
          },
        },
      },
      include: INCIDENT_FULL_INCLUDE,
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: principal.roles.join(','),
      action: 'incident.priority_overridden',
      entityType: 'incident',
      entityId: updated.id,
      beforeState: { priority: existing.priority },
      afterState: { priority: updated.priority, reason: input.reason },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    this.emitIncidentEvent(REALTIME_EVENTS.INCIDENT_PRIORITY_CHANGED, updated);
    return this.toDto(updated);
  }

  async transitionStatus(
    incidentId: string,
    principal: AuthenticatedPrincipal,
    input: TransitionIncidentStatusInput,
    ctx: RequestClientContext,
  ): Promise<IncidentDto> {
    const existing = await this.prisma.incident.findFirst({
      where: { id: incidentId, deletedAt: null },
      include: INCIDENT_FULL_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException({ code: 'INCIDENT_NOT_FOUND', message: 'Incident not found' });
    }

    this.stateMachine.validateTransition({
      currentStatus: existing.status as IncidentStatus,
      targetStatus: input.status,
      actorRoles: principal.roles,
      isReporter: existing.reporterUserId === principal.userId,
      note: input.note,
      evidenceKeys: input.evidenceKeys,
    });

    const now = new Date();
    const updated = await this.prisma.incident.update({
      where: { id: incidentId },
      data: {
        status: input.status as PrismaIncidentStatus,
        ...(input.status === IncidentStatus.VERIFIED && !existing.verifiedAt
          ? { verifiedAt: now }
          : {}),
        ...(input.status === IncidentStatus.ASSIGNED && !existing.assignedAt
          ? { assignedAt: now }
          : {}),
        ...(input.status === IncidentStatus.RESOLVED
          ? { resolvedAt: now, priority: PrismaIncidentPriority.RESOLVED }
          : {}),
        updates: {
          create: {
            actorUserId: principal.userId,
            previousStatus: existing.status,
            newStatus: input.status as PrismaIncidentStatus,
            previousPriority: existing.priority,
            newPriority:
              input.status === IncidentStatus.RESOLVED
                ? PrismaIncidentPriority.RESOLVED
                : existing.priority,
            note: input.note ?? `Status changed to ${input.status}`,
            evidenceKeys: (input.evidenceKeys ?? undefined) as Prisma.InputJsonValue | undefined,
          },
        },
      },
      include: INCIDENT_FULL_INCLUDE,
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: principal.roles.join(','),
      action: 'incident.status_changed',
      entityType: 'incident',
      entityId: updated.id,
      beforeState: { status: existing.status },
      afterState: { status: updated.status, note: input.note },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    const event =
      input.status === IncidentStatus.RESOLVED
        ? REALTIME_EVENTS.INCIDENT_RESOLVED
        : REALTIME_EVENTS.INCIDENT_UPDATED;
    this.emitIncidentEvent(event, updated);
    return this.toDto(updated);
  }

  async uploadAttachment(
    incidentId: string,
    principal: AuthenticatedPrincipal,
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
    ctx: RequestClientContext,
  ): Promise<IncidentAttachmentDto> {
    const incident = await this.findAuthorizedIncident(incidentId, principal);
    if (incident.reporterUserId !== principal.userId && !this.isPrivileged(principal.roles)) {
      throw new ForbiddenException({
        code: 'INCIDENT_ATTACHMENT_FORBIDDEN',
        message: 'Only the reporter or coordinator may attach evidence photos',
      });
    }

    const existingList = this.parseAttachmentList(incident.attachmentKeys);
    if (existingList.length >= 3) {
      throw new BadRequestException({
        code: 'INCIDENT_ATTACHMENT_LIMIT',
        message: 'Maximum of 3 photographs per incident allowed',
      });
    }

    const saved = await this.storageService.saveIncidentAttachment(incidentId, file);
    const nextList = [...existingList, saved];

    await this.prisma.incident.update({
      where: { id: incidentId },
      data: {
        attachmentKeys: nextList as unknown as Prisma.InputJsonValue,
      },
    });

    await this.auditService.record({
      actorUserId: principal.userId,
      actorRole: principal.roles.join(','),
      action: 'incident.attachment_added',
      entityType: 'incident',
      entityId: incidentId,
      afterState: { key: saved.key, mimeType: saved.mimeType, sizeBytes: saved.sizeBytes },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return saved;
  }

  async downloadAttachment(
    incidentId: string,
    fileName: string,
    principal: AuthenticatedPrincipal,
  ): Promise<{ buffer: Buffer; mimeType: string; originalName: string }> {
    const incident = await this.findAuthorizedIncident(incidentId, principal);
    const attachments = this.parseAttachmentList(incident.attachmentKeys);
    const expectedKey = `${incidentId}/${fileName}`;
    const meta = attachments.find((a) => a.key === expectedKey);

    if (!meta) {
      throw new NotFoundException({
        code: 'ATTACHMENT_NOT_FOUND',
        message: 'Attachment does not exist on this incident',
      });
    }

    const buffer = await this.storageService.readIncidentAttachment(meta.key);
    return { buffer, mimeType: meta.mimeType, originalName: meta.originalName };
  }

  private async findAuthorizedIncident(
    incidentId: string,
    principal: AuthenticatedPrincipal,
  ) {
    const incident = await this.prisma.incident.findFirst({
      where: { id: incidentId, deletedAt: null },
      include: INCIDENT_FULL_INCLUDE,
    });

    if (!incident) {
      throw new NotFoundException({
        code: 'INCIDENT_NOT_FOUND',
        message: 'Incident not found',
      });
    }

    if (this.isPrivileged(principal.roles)) {
      return incident;
    }

    if (incident.reporterUserId === principal.userId) {
      return incident;
    }

    const isAssignedVolunteer = await this.prisma.assignment.findFirst({
      where: {
        incidentId,
        volunteerProfile: { userId: principal.userId },
        status: { in: ['PENDING_ACCEPTANCE', 'ACCEPTED', 'EN_ROUTE', 'ON_SCENE', 'COMPLETED'] },
      },
      select: { id: true },
    });

    if (!isAssignedVolunteer) {
      throw new ForbiddenException({
        code: 'INCIDENT_ACCESS_DENIED',
        message: 'You are not authorized to access this incident',
      });
    }

    return incident;
  }

  private isPrivileged(roles: RoleCode[]): boolean {
    return (
      roles.includes(RoleCode.COORDINATOR) ||
      roles.includes(RoleCode.ADMINISTRATOR)
    );
  }

  private generateReferenceCode(): string {
    const year = new Date().getUTCFullYear();
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    return `RQ-${year}-${suffix}`;
  }

  private emitIncidentEvent(
    event: (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS],
    incident: IncidentWithRelations,
  ): void {
    const payload = {
      incidentId: incident.id,
      referenceCode: incident.referenceCode,
      category: incident.category as IncidentCategory,
      priority: incident.priority as IncidentPriority,
      status: incident.status as IncidentStatus,
      ...(incident.location
        ? {
            approximateLocation: {
              latitude: Number(Number(incident.location.latitude).toFixed(2)),
              longitude: Number(Number(incident.location.longitude).toFixed(2)),
            },
          }
        : {}),
      updatedAt: incident.updatedAt.toISOString(),
    };

    this.realtimeGateway.emitToRole(RoleCode.COORDINATOR, event, payload);
    this.realtimeGateway.emitToRole(RoleCode.ADMINISTRATOR, event, payload);
    this.realtimeGateway.emitToUser(incident.reporterUserId, event, payload);
    this.realtimeGateway.emitToIncident(incident.id, event, payload);
  }

  private parseAttachmentList(raw: Prisma.JsonValue | null): StoredFileResult[] {
    if (!Array.isArray(raw)) return [];
    const items: StoredFileResult[] = [];
    for (const item of raw) {
      if (typeof item === 'object' && item !== null && 'key' in item) {
        items.push(item as unknown as StoredFileResult);
      }
    }
    return items;
  }

  private toDto(
    incident: IncidentWithRelations,
    opts?: { idempotentReplay?: boolean; breakdownOverride?: PriorityFactorBreakdown[] },
  ): IncidentDto {
    const latestUpdateWithBreakdown = incident.updates?.find((u) => {
      const meta = u.metadata as Record<string, unknown> | null;
      return Boolean(meta && Array.isArray(meta.priorityBreakdown));
    });
    const storedBreakdown = latestUpdateWithBreakdown
      ? ((latestUpdateWithBreakdown.metadata as Record<string, unknown>)
          .priorityBreakdown as PriorityFactorBreakdown[])
      : undefined;

    const activeAssignment = incident.assignments?.[0];

    return {
      id: incident.id,
      referenceCode: incident.referenceCode,
      idempotencyKey: incident.idempotencyKey,
      reporterUserId: incident.reporterUserId,
      reporterName: incident.reporter?.fullName ?? null,
      category: incident.category as IncidentCategory,
      hazardType: incident.hazardType as HazardType,
      priority: incident.priority as IncidentPriority,
      calculatedPriorityScore: incident.calculatedPriorityScore,
      priorityBreakdown: opts?.breakdownOverride ?? storedBreakdown,
      priorityOverriddenBy: incident.priorityOverriddenBy,
      status: incident.status as IncidentStatus,
      title: incident.title,
      description: incident.description,
      affectedPeopleCount: incident.affectedPeopleCount,
      immediateDanger: incident.immediateDanger,
      medicalUrgency: incident.medicalUrgency as MedicalUrgencyLevel,
      environmentalHazards: Array.isArray(incident.environmentalHazards)
        ? (incident.environmentalHazards as string[])
        : [],
      vulnerabilityContext: incident.vulnerabilityContext,
      requiredAssistance: Array.isArray(incident.requiredAssistance)
        ? (incident.requiredAssistance as string[])
        : [],
      contactPreference: incident.contactPreference as ContactPreference,
      attachments: this.parseAttachmentList(incident.attachmentKeys),
      location: incident.location
        ? {
            latitude: Number(incident.location.latitude),
            longitude: Number(incident.location.longitude),
            accuracyMeters: incident.location.accuracyMeters,
            addressText: incident.location.addressText,
            landmark: incident.location.landmark,
            source: incident.location.source as LocationSource,
            isExactRestricted: incident.location.isExactRestricted,
          }
        : null,
      updates: incident.updates?.map((u) => ({
        id: u.id,
        actorUserId: u.actorUserId,
        actorName: u.actor?.fullName ?? null,
        previousStatus: (u.previousStatus as IncidentStatus | null) ?? null,
        newStatus: (u.newStatus as IncidentStatus | null) ?? null,
        previousPriority: (u.previousPriority as IncidentPriority | null) ?? null,
        newPriority: (u.newPriority as IncidentPriority | null) ?? null,
        note: u.note,
        createdAt: u.createdAt.toISOString(),
      })),
      activeAssignment: activeAssignment
        ? {
            id: activeAssignment.id,
            volunteerProfileId: activeAssignment.volunteerProfileId,
            volunteerName: activeAssignment.volunteerProfile.user.fullName,
            status: activeAssignment.status,
            acceptedAt: activeAssignment.acceptedAt?.toISOString() ?? null,
            enRouteAt: activeAssignment.enRouteAt?.toISOString() ?? null,
          }
        : null,
      ...(opts?.idempotentReplay ? { idempotentReplay: true } : {}),
      verifiedAt: incident.verifiedAt?.toISOString() ?? null,
      assignedAt: incident.assignedAt?.toISOString() ?? null,
      resolvedAt: incident.resolvedAt?.toISOString() ?? null,
      createdAt: incident.createdAt.toISOString(),
      updatedAt: incident.updatedAt.toISOString(),
    };
  }
}

type IncidentWithRelations = Prisma.IncidentGetPayload<{
  include: typeof INCIDENT_FULL_INCLUDE;
}>;
