import { SetMetadata } from '@nestjs/common';
import { AuditAction } from '@prisma/client';

export const AUDIT_KEY = 'audit_meta';

export interface AuditMeta {
  action: AuditAction;
  resource: string;
}

/**
 * Mark a controller method for automatic audit logging.
 *
 * @example
 * @Audit('CREATE', 'lead')
 * @Post()
 * create(...) {}
 */
export const Audit = (action: AuditAction, resource: string): MethodDecorator =>
  SetMetadata(AUDIT_KEY, { action, resource } satisfies AuditMeta);
