import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Shared ioredis client — injected wherever a direct Redis connection is
 * needed (e.g. Stripe webhook idempotency, future cache layer).
 *
 * BullMQ manages its own pool internally; this is a separate, lightweight
 * client so Bull queue behaviour is never affected by application-level ops.
 */
export const REDIS_CLIENT = 'REDIS_CLIENT';

export const RedisProvider: Provider = {
  provide: REDIS_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService): Redis => {
    const client = new Redis({
      host: config.get<string>('redis.host', 'localhost'),
      port: config.get<number>('redis.port', 6379),
      password: config.get<string>('redis.password') || undefined,
      // Fail fast on startup if Redis is unreachable — don't silently fall back
      lazyConnect: false,
      maxRetriesPerRequest: 3,
    });

    client.on('error', (err) => {
      // Log but don't crash — ioredis will auto-reconnect
      console.error('[Redis] connection error', err.message);
    });

    return client;
  },
};
