import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

export interface RecordAuditParams {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(params: RecordAuditParams): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: params.actorUserId ?? null,
          actorRole: params.actorRole ?? null,
          action: params.action,
          entityType: params.entityType,
          entityId: params.entityId ?? null,
          beforeState: (params.beforeState ?? undefined) as Prisma.InputJsonValue | undefined,
          afterState: (params.afterState ?? undefined) as Prisma.InputJsonValue | undefined,
          ipAddress: params.ipAddress ?? null,
          userAgent: params.userAgent ?? null,
          requestId: params.requestId ?? null,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to persist audit log (${params.action}): ${(error as Error).message}`,
      );
    }
  }

  async findPaginated(params: { page: number; limit: number; action?: string }) {
    const skip = (params.page - 1) * params.limit;
    const where: Prisma.AuditLogWhereInput = params.action
      ? { action: { contains: params.action, mode: 'insensitive' } }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: params.limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / params.limit)),
      },
    };
  }
}
