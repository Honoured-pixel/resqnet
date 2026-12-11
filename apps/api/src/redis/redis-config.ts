import { ConfigService } from '@nestjs/config';

export interface SharedRedisConnectionOptions {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, unknown>;
  lazyConnect?: boolean;
  maxRetriesPerRequest?: number | null;
  enableOfflineQueue?: boolean;
  retryStrategy?: (times: number) => number | null;
}

/**
 * Builds shared ioredis/BullMQ connection options, preferring REDIS_URL (including
 * rediss:// TLS used by managed Render Key Value / Upstash) over host/port settings.
 */
export function buildRedisConnectionOptions(
  configService: ConfigService,
  overrides: Partial<SharedRedisConnectionOptions> = {},
): SharedRedisConnectionOptions {
  const redisUrl = configService.get<string>('REDIS_URL')?.trim();

  if (redisUrl) {
    const parsed = new URL(redisUrl);
    const dbMatch = /^\/(\d+)$/.exec(parsed.pathname);

    return {
      host: parsed.hostname.replace(/^\[|\]$/g, ''),
      port: parsed.port ? Number(parsed.port) : 6379,
      ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
      ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
      ...(dbMatch ? { db: Number(dbMatch[1]) } : {}),
      ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
      ...overrides,
    };
  }

  const password = configService.get<string>('REDIS_PASSWORD')?.trim();
  return {
    host: configService.get<string>('REDIS_HOST', 'localhost'),
    port: configService.get<number>('REDIS_PORT', 6379),
    ...(password ? { password } : {}),
    ...overrides,
  };
}
