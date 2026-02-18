import { Injectable, Logger, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../prisma/prisma.service';

export interface RequestWithTenant extends Request {
  tenantId: string;
  tenantSlug: string;
}

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TenantMiddleware.name);

  constructor(private readonly prisma: PrismaService) {}

  async use(req: RequestWithTenant, res: Response, next: NextFunction): Promise<void> {
    const tenantSlug = req.headers['x-tenant-slug'] as string | undefined;

    if (!tenantSlug) {
      // JWT guard will enforce auth; allow through without a slug header
      next();
      return;
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: tenantSlug, deletedAt: null },
      select: { id: true, slug: true },
    });

    if (!tenant) {
      throw new UnauthorizedException('Invalid tenant');
    }

    req.tenantId = tenant.id;
    req.tenantSlug = tenant.slug;

    // Set PostgreSQL RLS session variable so DB-level policies are enforced
    // even if application code accidentally omits a tenantId filter.
    await this.prisma.setTenantContext(tenant.id);

    // Clear RLS context when the response finishes so pooled connections
    // are not reused with a stale tenant context.
    //
    // SAFETY: If clearTenantContext() fails the connection is potentially
    // tainted — it still has the previous tenant's RLS variable set.
    // Force $disconnect() so Prisma removes it from the pool entirely,
    // preventing cross-tenant data leakage on the next request.
    res.on('finish', () => {
      this.prisma.clearTenantContext().catch((err: Error) => {
        this.logger.error(
          `Failed to clear RLS tenant context — forcing disconnect to prevent cross-tenant data leakage (tenant=${tenant.id})`,
          err.stack,
        );
        // Intentionally fire-and-forget: we cannot await inside 'finish'
        // but we must not silently swallow the error. The disconnect
        // removes the tainted connection from the pool.
        void this.prisma.$disconnect().catch((disconnectErr: Error) => {
          this.logger.error('Prisma $disconnect also failed', disconnectErr.stack);
        });
      });
    });

    next();
  }
}
