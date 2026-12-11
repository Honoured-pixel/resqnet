import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import {
  NotificationChannel,
  NotificationStatus,
  Prisma,
  RoleCode as PrismaRoleCode,
} from '@prisma/client';
import { NotificationDto } from '@resqnet/shared-types';
import {
  BroadcastNotificationInput,
  RegisterDeviceTokenInput,
} from '@resqnet/validation';
import { AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RequestClientContext } from '../auth/auth.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

export interface CreateNotificationInput {
  userId: string;
  title: string;
  body: string;
  channel?: NotificationChannel;
  payload?: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeGateway: RealtimeGateway,
    private readonly auditService: AuditService,
    @Optional()
    @InjectQueue('notifications')
    private readonly notificationQueue?: Queue,
  ) {}

  async createAndDispatch(input: CreateNotificationInput): Promise<NotificationDto> {
    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        channel: input.channel ?? NotificationChannel.IN_APP,
        status: NotificationStatus.SENT,
        title: input.title,
        body: input.body,
        payload: (input.payload ?? undefined) as Prisma.InputJsonValue | undefined,
        sentAt: new Date(),
      },
    });

    this.realtimeGateway.emitNotificationCreated(input.userId, {
      id: notification.id,
      title: notification.title,
      body: notification.body,
      createdAt: notification.createdAt.toISOString(),
    });

    if (this.notificationQueue) {
      try {
        await this.notificationQueue.add(
          'dispatch-external',
          {
            notificationId: notification.id,
            userId: input.userId,
            channel: notification.channel,
            title: notification.title,
            body: notification.body,
            payload: input.payload,
          },
          { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
        );
      } catch (err) {
        this.logger.warn(
          `Queue dispatch skipped (${notification.id}): ${(err as Error).message}`,
        );
      }
    }

    return this.toDto(notification);
  }

  async broadcast(
    actor: AuthenticatedPrincipal,
    input: BroadcastNotificationInput,
    ctx: RequestClientContext,
  ): Promise<{ sentCount: number }> {
    if (!input.targetRoles?.length && !input.targetUserIds?.length) {
      throw new BadRequestException({
        code: 'BROADCAST_TARGETS_REQUIRED',
        message: 'Specify at least one targetRole or targetUserId',
      });
    }

    const recipients = await this.prisma.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        OR: [
          ...(input.targetUserIds?.length ? [{ id: { in: input.targetUserIds } }] : []),
          ...(input.targetRoles?.length
            ? [
                {
                  userRoles: {
                    some: {
                      role: {
                        code: { in: input.targetRoles as PrismaRoleCode[] },
                      },
                    },
                  },
                },
              ]
            : []),
        ],
      },
      select: { id: true },
    });

    const uniqueUserIds = Array.from(new Set(recipients.map((r) => r.id)));
    const primaryChannel =
      (input.channels[0] as NotificationChannel | undefined) ??
      NotificationChannel.IN_APP;

    for (const userId of uniqueUserIds) {
      await this.createAndDispatch({
        userId,
        title: input.title,
        body: input.body,
        channel: primaryChannel,
        payload: { broadcastBy: actor.userId, channels: input.channels },
      });
    }

    await this.auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.roles.join(','),
      action: 'notification.broadcast',
      entityType: 'notification',
      afterState: {
        title: input.title,
        targetRoles: input.targetRoles ?? [],
        recipientCount: uniqueUserIds.length,
      },
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      requestId: ctx.requestId,
    });

    return { sentCount: uniqueUserIds.length };
  }

  async registerDeviceToken(userId: string, input: RegisterDeviceTokenInput) {
    const token = await this.prisma.deviceToken.upsert({
      where: { token: input.token },
      update: {
        userId,
        platform: input.platform,
        provider: input.provider,
        lastSeenAt: new Date(),
      },
      create: {
        userId,
        platform: input.platform,
        provider: input.provider,
        token: input.token,
        lastSeenAt: new Date(),
      },
    });

    return {
      id: token.id,
      platform: token.platform,
      provider: token.provider,
      lastSeenAt: token.lastSeenAt.toISOString(),
    };
  }

  async removeDeviceToken(userId: string, rawToken: string) {
    await this.prisma.deviceToken.deleteMany({
      where: { userId, token: rawToken },
    });
    return { removed: true };
  }

  async listForUser(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);

    return {
      items: items.map((n) => this.toDto(n)),
      unreadCount,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async markAsRead(userId: string, notificationId: string): Promise<NotificationDto> {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOTIFICATION_NOT_FOUND',
        message: 'Notification not found',
      });
    }

    const updated = await this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        readAt: existing.readAt ?? new Date(),
        status: NotificationStatus.READ,
      },
    });

    return this.toDto(updated);
  }

  async markAllAsRead(userId: string): Promise<{ updatedCount: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date(), status: NotificationStatus.READ },
    });
    return { updatedCount: result.count };
  }

  private toDto(n: {
    id: string;
    title: string;
    body: string;
    channel: string;
    status: string;
    payload: Prisma.JsonValue | null;
    readAt: Date | null;
    createdAt: Date;
  }): NotificationDto {
    return {
      id: n.id,
      title: n.title,
      body: n.body,
      channel: n.channel,
      status: n.status,
      payload: (n.payload as Record<string, unknown> | null) ?? null,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    };
  }
}
