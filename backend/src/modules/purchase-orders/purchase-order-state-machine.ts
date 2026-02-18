import { BadRequestException } from '@nestjs/common';
import { PurchaseOrderStatus } from '@prisma/client';

/**
 * Purchase Order state transitions:
 *
 * DRAFT → PENDING_APPROVAL | CANCELED
 * PENDING_APPROVAL → APPROVED | DRAFT (rejected)
 * APPROVED → ORDERED | CANCELED
 * ORDERED → PARTIALLY_RECEIVED | RECEIVED | CANCELED
 * PARTIALLY_RECEIVED → RECEIVED | CANCELED
 * RECEIVED → (terminal)
 * CANCELED → (terminal)
 */
const ALLOWED_TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  DRAFT:              ['PENDING_APPROVAL', 'CANCELED'],
  PENDING_APPROVAL:   ['APPROVED', 'DRAFT'],
  APPROVED:           ['ORDERED', 'CANCELED'],
  ORDERED:            ['PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELED'],
  PARTIALLY_RECEIVED: ['RECEIVED', 'CANCELED'],
  RECEIVED:           [],
  CANCELED:           [],
};

export function assertPoTransitionAllowed(
  from: PurchaseOrderStatus,
  to: PurchaseOrderStatus,
): void {
  const allowed = ALLOWED_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    throw new BadRequestException(
      `Cannot transition PO from ${from} to ${to}. ` +
      `Allowed next states: [${allowed.join(', ') || 'none'}]`,
    );
  }
}
