import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditAction, Prisma } from '@prisma/client';
import { PaginationDto, paginate, PaginatedResult } from '../../common/dto/pagination.dto';

export interface AuditLogEntry {
  tenantId: string;
  actorId?: string;
  actorEmail?: string;
  action: AuditAction;
  resource: string;
  resourceId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Financial resources that require a hard audit guarantee.
 * If the audit write fails for these resources, the entire operation fails —
 * we cannot allow financial mutations without a corresponding audit trail.
 *
 * For non-financial resources (CRM, HR, etc.) the audit is best-effort:
 * failures are logged but do NOT propagate to the caller.
 */
const FINANCIAL_RESOURCES: ReadonlySet<string> = new Set([
  'invoice',
  'purchase_order',
  'payment',
  'general_ledger',
  'subscription',
]);

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Write one audit record.
   *
   * Behaviour by resource type:
   * - FINANCIAL resources → fail-closed: throws InternalServerErrorException
   *   if the write fails.  The caller's transaction should already have
   *   committed by this point, so we rely on the interceptor catching this
   *   and returning a 500 — which is preferable to a silent gap in the ledger.
   * - Non-financial resources → best-effort / fire-and-forget: errors are
   *   logged but never propagated so the user-facing response is unaffected.
   */
  async log(entry: AuditLogEntry): Promise<void> {
    const isFinancial = FINANCIAL_RESOURCES.has(entry.resource.toLowerCase());

    try {
      await this.prisma.auditLog.create({
        data: {
          ...entry,
          before: entry.before as Prisma.InputJsonValue ?? Prisma.JsonNull,
          after: entry.after as Prisma.InputJsonValue ?? Prisma.JsonNull,
        },
      });
    } catch (err) {
      this.logger.error(
        `Failed to write audit log [resource=${entry.resource} action=${entry.action} ` +
          `resourceId=${entry.resourceId} tenant=${entry.tenantId}]`,
        err,
      );

      if (isFinancial) {
        // Fail-closed: a financial operation without an audit trail is a
        // compliance and forensic risk — surface the error immediately.
        throw new InternalServerErrorException(
          'Audit log write failed for a financial operation. ' +
            'Please retry or contact support if the issue persists.',
        );
      }
      // Non-financial: swallow and continue — best-effort audit
    }
  }

  async findAll(
    tenantId: string,
    query: PaginationDto & { resource?: string; actorId?: string },
  ): Promise<PaginatedResult<unknown>> {
    const { page = 1, limit = 50, resource, actorId } = query;
    const skip = (page - 1) * limit;

    const where = {
      tenantId,
      ...(resource && { resource }),
      ...(actorId && { actorId }),
    };

    const [logs, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return paginate(logs, total, page, limit);
  }
}
