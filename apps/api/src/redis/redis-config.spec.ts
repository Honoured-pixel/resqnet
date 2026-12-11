import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { buildRedisConnectionOptions } from './redis-config';

describe('buildRedisConnectionOptions', () => {
  it('parses rediss:// TLS URL with password, port, and db index', () => {
    const config = new ConfigService({
      REDIS_URL: 'rediss://default:s3cr%23t@render-redis.internal:6380/2',
      REDIS_HOST: 'localhost',
      REDIS_PORT: 6379,
    });

    const opts = buildRedisConnectionOptions(config, { lazyConnect: true });

    expect(opts).toEqual({
      host: 'render-redis.internal',
      port: 6380,
      username: 'default',
      password: 's3cr#t',
      db: 2,
      tls: {},
      lazyConnect: true,
    });
  });

  it('parses plain redis:// URL without TLS', () => {
    const config = new ConfigService({
      REDIS_URL: 'redis://red-abc123:6379',
    });

    const opts = buildRedisConnectionOptions(config);

    expect(opts).toEqual({
      host: 'red-abc123',
      port: 6379,
    });
  });

  it('falls back to REDIS_HOST, REDIS_PORT, and REDIS_PASSWORD when REDIS_URL is empty', () => {
    const config = new ConfigService({
      REDIS_URL: '',
      REDIS_HOST: 'redis',
      REDIS_PORT: 6381,
      REDIS_PASSWORD: 'local-password',
    });

    const opts = buildRedisConnectionOptions(config, { maxRetriesPerRequest: 1 });

    expect(opts).toEqual({
      host: 'redis',
      port: 6381,
      password: 'local-password',
      maxRetriesPerRequest: 1,
    });
  });
});
