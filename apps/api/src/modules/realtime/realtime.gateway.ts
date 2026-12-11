import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  NotificationRealtimePayload,
  REALTIME_EVENTS,
  RealtimeEventName,
  RoleCode,
} from '@resqnet/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { AccessTokenPayload } from '../auth/strategies/jwt.strategy';

interface AuthenticatedSocketData {
  user?: {
    userId: string;
    email: string;
    roles: RoleCode[];
  };
}

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token) {
        this.logger.warn(`Socket ${client.id} rejected: missing JWT`);
        client.disconnect(true);
        return;
      }

      const secret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret,
      });

      const user = await this.prisma.user.findFirst({
        where: { id: payload.sub, isActive: true, deletedAt: null },
        include: { userRoles: { include: { role: true } } },
      });

      if (!user) {
        client.disconnect(true);
        return;
      }

      const roles = user.userRoles.map((ur) => ur.role.code as RoleCode);
      (client.data as AuthenticatedSocketData).user = {
        userId: user.id,
        email: user.email,
        roles,
      };

      await client.join(`user:${user.id}`);
      for (const role of roles) {
        await client.join(`role:${role}`);
      }

      client.emit('realtime.connected', {
        userId: user.id,
        roles,
        connectedAt: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.warn(
        `Socket ${client.id} auth error: ${(error as Error).message}`,
      );
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const userId = (client.data as AuthenticatedSocketData)?.user?.userId;
    if (userId) {
      this.logger.debug(`Socket ${client.id} disconnected (user=${userId})`);
    }
  }

  @SubscribeMessage('incident:subscribe')
  async handleIncidentSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { incidentId?: string },
  ) {
    const user = (client.data as AuthenticatedSocketData).user;
    if (!user || !payload?.incidentId) {
      throw new WsException('Unauthorized or missing incidentId');
    }

    const isPrivileged =
      user.roles.includes(RoleCode.COORDINATOR) ||
      user.roles.includes(RoleCode.ADMINISTRATOR);

    if (!isPrivileged) {
      const incident = await this.prisma.incident.findFirst({
        where: {
          id: payload.incidentId,
          deletedAt: null,
          OR: [
            { reporterUserId: user.userId },
            {
              assignments: {
                some: {
                  volunteerProfile: { userId: user.userId },
                },
              },
            },
          ],
        },
        select: { id: true },
      });

      if (!incident) {
        throw new WsException('Forbidden incident room subscription');
      }
    }

    await client.join(`incident:${payload.incidentId}`);
    return { subscribed: payload.incidentId };
  }

  emitToUser<T>(userId: string, event: RealtimeEventName, payload: T): void {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToRole<T>(role: RoleCode, event: RealtimeEventName, payload: T): void {
    this.server?.to(`role:${role}`).emit(event, payload);
  }

  emitToIncident<T>(incidentId: string, event: RealtimeEventName, payload: T): void {
    this.server?.to(`incident:${incidentId}`).emit(event, payload);
  }

  emitNotificationCreated(userId: string, notification: NotificationRealtimePayload): void {
    this.emitToUser(userId, REALTIME_EVENTS.NOTIFICATION_CREATED, notification);
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const header = client.handshake.headers?.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }
    return null;
  }
}
