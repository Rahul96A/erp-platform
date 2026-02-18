import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'stdout', level: 'error' },
        { emit: 'stdout', level: 'warn' },
      ],
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Prisma connected');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Returns a Prisma transaction client pre-configured with the tenant RLS
   * session variable.  Every service that touches business data MUST use this
   * instead of raw this.$transaction so that PostgreSQL RLS is enforced at the
   * DB level in addition to the application-layer tenantId filter.
   */
  async withTenant<T>(
    tenantId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      return fn(tx);
    });
  }

  /**
   * Set the RLS session variable on a bare connection for read-only queries
   * that do not need a full transaction.
   */
  async setTenantContext(tenantId: string): Promise<void> {
    await this.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, false)`;
  }

  /**
   * Clear tenant context (call after request completes if using connection pool).
   */
  async clearTenantContext(): Promise<void> {
    await this.$executeRaw`SELECT set_config('app.current_tenant_id', '', false)`;
  }

  async softDelete<T>(
    model: { update: (args: object) => Promise<T> },
    id: string,
  ): Promise<T> {
    return model.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }
}
