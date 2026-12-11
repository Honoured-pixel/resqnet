import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    if (process.env.SKIP_DB_CONNECT === 'true') {
      this.logger.warn('SKIP_DB_CONNECT=true — skipping initial Prisma connect');
      return;
    }
    try {
      await this.$connect();
      this.logger.log('Connected to PostgreSQL');
    } catch (error) {
      this.logger.error(
        'Initial PostgreSQL connection failed; readiness check will report degraded',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async checkDatabaseHealth(): Promise<{ database: 'up' | 'down'; postgis: 'up' | 'down' }> {
    try {
      await this.$queryRaw`SELECT 1`;
    } catch {
      return { database: 'down', postgis: 'down' };
    }

    try {
      await this.$queryRaw`SELECT PostGIS_Version()`;
      return { database: 'up', postgis: 'up' };
    } catch {
      return { database: 'up', postgis: 'down' };
    }
  }
}
