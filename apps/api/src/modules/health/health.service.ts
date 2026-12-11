import { Injectable } from '@nestjs/common';
import { HealthReadinessDto } from '@resqnet/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  getLiveness() {
    return {
      status: 'ok' as const,
      service: 'resqnet-api',
      version: '1.0.0',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness(): Promise<HealthReadinessDto> {
    const [dbHealth, redisUp] = await Promise.all([
      this.prisma.checkDatabaseHealth(),
      this.redis.ping(),
    ]);

    const allHealthy =
      dbHealth.database === 'up' && dbHealth.postgis === 'up' && redisUp;

    return {
      status: allHealthy ? 'ok' : 'degraded',
      service: 'resqnet-api',
      version: '1.0.0',
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        database: dbHealth.database,
        postgis: dbHealth.postgis,
        redis: redisUp ? 'up' : 'down',
      },
      timestamp: new Date().toISOString(),
    };
  }
}
