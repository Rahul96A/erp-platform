import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_INTERCEPTOR, APP_GUARD, Reflector } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TenantThrottlerGuard } from './common/guards/tenant-throttler.guard';
import appConfig from './config/app.config';
import databaseConfig from './config/database.config';
import jwtConfig from './config/jwt.config';
import redisConfig from './config/redis.config';
import stripeConfig from './config/stripe.config';
import mailConfig from './config/mail.config';
import { PrismaModule } from './common/prisma/prisma.module';
import { RedisModule } from './common/redis/redis.module';
import { MailModule } from './modules/mail/mail.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuditService } from './modules/audit/audit.service';
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { AuthModule } from './modules/auth/auth.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { CrmModule } from './modules/crm/crm.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { HrModule } from './modules/hr/hr.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { StripeModule } from './modules/stripe/stripe.module';
import { QueuesModule } from './modules/queues/queues.module';
import { HealthModule } from './modules/health/health.module';
import { PurchaseOrdersModule } from './modules/purchase-orders/purchase-orders.module';
import { GeneralLedgerModule } from './modules/general-ledger/general-ledger.module';
import { TenantMiddleware } from './common/middleware/tenant.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, databaseConfig, jwtConfig, redisConfig, stripeConfig, mailConfig],
      envFilePath: ['.env'],
    }),
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 1000, limit: 20 },
      { name: 'long', ttl: 60000, limit: 200 },
    ]),
    PrismaModule,
    RedisModule,
    MailModule,
    AuditModule,
    AuthModule,
    TenantsModule,
    UsersModule,
    CrmModule,
    InvoicesModule,
    InventoryModule,
    HrModule,
    DashboardModule,
    StripeModule,
    QueuesModule,
    HealthModule,
    PurchaseOrdersModule,
    GeneralLedgerModule,
  ],
  providers: [
    // Per-tenant rate limiting (keys on tenantId:userId, falls back to IP)
    { provide: APP_GUARD, useClass: TenantThrottlerGuard },
    {
      provide: APP_INTERCEPTOR,
      useFactory: (reflector: Reflector, auditService: AuditService) =>
        new AuditInterceptor(reflector, auditService),
      inject: [Reflector, AuditService],
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TenantMiddleware).exclude('api/v1/auth/(.*)', 'api/v1/health(.*)').forRoutes('*');
  }
}
