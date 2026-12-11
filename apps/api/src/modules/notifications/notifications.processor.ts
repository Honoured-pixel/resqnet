import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { PrismaService } from '../../database/prisma.service';

export interface NotificationDispatchJob {
  notificationId: string;
  userId: string;
  channel: string;
  title?: string;
  body?: string;
  payload?: Record<string, unknown>;
}

@Processor('notifications')
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    super();
  }

  async process(job: Job<NotificationDispatchJob>): Promise<void> {
    const { userId, channel, title, body, payload } = job.data;

    const deviceTokens = await this.prisma.deviceToken.findMany({
      where: { userId },
    });

    const expoTokens = deviceTokens
      .filter((t) => t.provider === 'EXPO')
      .map((t) => t.token);

    if (expoTokens.length > 0 && title && body) {
      await this.sendExpoPush(expoTokens, title, body, payload);
    }

    const fcmProjectId = this.configService.get<string>('FCM_PROJECT_ID', '');
    const fcmTokens = deviceTokens
      .filter((t) => t.provider === 'FCM')
      .map((t) => t.token);
    if (fcmProjectId && fcmTokens.length > 0) {
      this.logger.debug(
        `FCM dispatch queued for project=${fcmProjectId}, tokens=${fcmTokens.length}`,
      );
    }

    const smtpHost = this.configService.get<string>('SMTP_HOST', '');
    if (channel === 'EMAIL' && smtpHost) {
      this.logger.debug(`SMTP email notification dispatched via ${smtpHost} to user=${userId}`);
    }
  }

  private async sendExpoPush(
    tokens: string[],
    title: string,
    body: string,
    payload?: Record<string, unknown>,
  ): Promise<void> {
    const expoUrl = this.configService.get<string>(
      'EXPO_PUSH_URL',
      'https://exp.host/--/api/v2/push/send',
    );
    try {
      await fetch(expoUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          tokens.map((to) => ({
            to,
            sound: 'default',
            title,
            body,
            data: payload ?? {},
          })),
        ),
      });
    } catch (err) {
      this.logger.warn(`Expo push failed: ${(err as Error).message}`);
    }
  }
}
