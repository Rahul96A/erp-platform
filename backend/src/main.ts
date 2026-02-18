import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

const logger = new Logger('Bootstrap');

/**
 * Every variable listed here MUST be present and non-empty at startup.
 * The app crashes immediately with a clear message if any are missing.
 * This prevents silent runtime failures (e.g. JWT signed with empty secret,
 * Stripe webhooks accepted without verification).
 */
const REQUIRED_ENV: string[] = [
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'REDIS_HOST',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'MAIL_HOST',
  'MAIL_FROM',
];

function validateEnv(): void {
  const missing = REQUIRED_ENV.filter((k) => !process.env[k]?.trim());
  if (missing.length > 0) {
    for (const k of missing) logger.error(`Missing required environment variable: ${k}`);
    throw new Error(`Cannot start — ${missing.length} required env var(s) not set. See errors above.`);
  }
  logger.log('Environment variables validated ✓');
}

async function bootstrap(): Promise<void> {
  // Validate BEFORE any module initialises. A module that reads an env var
  // during construction (e.g. JwtStrategy, StripeService) would silently
  // receive an empty string and make the app appear to start correctly.
  validateEnv();

  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'],
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('app.port', 3001);

  // ── Security ──────────────────────────────────────────────────────
  app.use(helmet());

  // Support multiple allowed origins via comma-separated APP_CLIENT_URL env var.
  // Example: "https://app.example.com,https://admin.example.com"
  const rawOrigins = config.get<string>('app.clientUrl', 'http://localhost:3000');
  const allowedOrigins = rawOrigins.split(',').map((o) => o.trim()).filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      // Allow server-to-server requests (no Origin header) and whitelisted origins
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin '${origin}' is not allowed`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-slug'],
  });

  // ── Pipes / filters / interceptors ────────────────────────────────
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor(), new TransformInterceptor());

  // ── Graceful shutdown ─────────────────────────────────────────────
  // enableShutdownHooks() makes NestJS listen for SIGTERM/SIGINT and call
  // onModuleDestroy() on every provider before the process exits.
  // This ensures:
  //   • PrismaService disconnects cleanly (no abrupt connection drops)
  //   • ioredis closes its connection (no dangling sockets)
  //   • BullMQ workers finish their in-flight jobs before exit
  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(`ERP API running on port ${port}`);
}

bootstrap().catch((err: Error) => {
  logger.error('Fatal bootstrap error', err.message);
  process.exit(1);
});
