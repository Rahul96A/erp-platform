import { BadRequestException } from '@nestjs/common';
import { InvoiceStatus } from '@prisma/client';

/**
 * Valid state transitions for invoices.
 *
 * DRAFT → PENDING_APPROVAL  (submit for approval)
 * DRAFT → CANCELED          (abandon)
 * PENDING_APPROVAL → APPROVED   (manager/admin approves)
 * PENDING_APPROVAL → DRAFT      (rejected — sent back for edits)
 * APPROVED → SENT               (emailed to customer)
 * APPROVED → CANCELED
 * SENT → PAID
 * SENT → OVERDUE                (scheduled job marks overdue)
 * SENT → CANCELED
 * OVERDUE → PAID                (late payment)
 * OVERDUE → CANCELED
 * PAID → (terminal)
 * CANCELED → (terminal)
 */
const ALLOWED_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  DRAFT:            ['PENDING_APPROVAL', 'CANCELED'],
  PENDING_APPROVAL: ['APPROVED', 'DRAFT'],
  APPROVED:         ['SENT', 'CANCELED'],
  SENT:             ['PAID', 'OVERDUE', 'CANCELED'],
  OVERDUE:          ['PAID', 'CANCELED'],
  PAID:             [],
  CANCELED:         [],
};

export function assertTransitionAllowed(from: InvoiceStatus, to: InvoiceStatus): void {
  const allowed = ALLOWED_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    throw new BadRequestException(
      `Cannot transition invoice from ${from} to ${to}. ` +
      `Allowed next states: [${allowed.join(', ') || 'none'}]`,
    );
  }
}
