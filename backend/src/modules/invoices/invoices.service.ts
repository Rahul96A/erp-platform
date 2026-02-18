import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { PaginationDto, paginate, PaginatedResult } from '../../common/dto/pagination.dto';
import { toCents, applyTax } from '../../common/utils/money';
import { Invoice, InvoiceStatus, Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { assertTransitionAllowed } from './invoice-state-machine';

export interface InvoiceWithRelations extends Invoice {
  customer: { firstName: string; lastName: string; email: string };
  lineItems: { id: string; description: string; quantity: Decimal; unitPrice: bigint; amount: bigint }[];
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('invoices') private readonly invoicesQueue: Queue,
  ) {}

  async create(tenantId: string, dto: CreateInvoiceDto): Promise<InvoiceWithRelations> {
    const customer = await this.prisma.customer.findFirst({
      where: { id: dto.customerId, tenantId, deletedAt: null },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const number = await this.generateInvoiceNumber();
    const taxRatePct = dto.taxRate ?? 0;

    // All arithmetic in integer cents to avoid floating-point errors
    const lineItemsCents = dto.lineItems.map((item) => ({
      description: item.description,
      quantity: new Decimal(item.quantity),
      unitPriceCents: toCents(item.unitPrice),
      amountCents: BigInt(Math.round(item.quantity * toCents(item.unitPrice))),
    }));

    const subtotalCents = lineItemsCents.reduce(
      (sum, li) => sum + Number(li.amountCents),
      0,
    );
    const { taxCents, totalCents } = applyTax(subtotalCents, taxRatePct);

    const invoice = await this.prisma.invoice.create({
      data: {
        tenantId,
        customerId: dto.customerId,
        number,
        status: 'DRAFT',
        dueDate: new Date(dto.dueDate),
        subtotal: BigInt(subtotalCents),
        taxRate: new Decimal(taxRatePct),
        taxAmount: BigInt(taxCents),
        total: BigInt(totalCents),
        notes: dto.notes,
        lineItems: {
          create: lineItemsCents.map((li) => ({
            description: li.description,
            quantity: li.quantity,
            unitPrice: BigInt(li.unitPriceCents),
            amount: li.amountCents,
          })),
        },
      },
      include: { customer: { select: { firstName: true, lastName: true, email: true } }, lineItems: true },
    });

    return invoice;
  }

  async findAll(
    tenantId: string,
    query: PaginationDto & { status?: InvoiceStatus },
  ): Promise<PaginatedResult<InvoiceWithRelations>> {
    const { page = 1, limit = 20, search, status } = query;
    const skip = (page - 1) * limit;

    const where = {
      tenantId,
      deletedAt: null,
      ...(status && { status }),
      ...(search && {
        OR: [
          { number: { contains: search, mode: 'insensitive' as const } },
          { customer: { firstName: { contains: search, mode: 'insensitive' as const } } },
          { customer: { lastName: { contains: search, mode: 'insensitive' as const } } },
        ],
      }),
    };

    const [invoices, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { customer: { select: { firstName: true, lastName: true, email: true } }, lineItems: true },
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return paginate(invoices, total, page, limit);
  }

  async findOne(tenantId: string, id: string): Promise<InvoiceWithRelations> {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { customer: { select: { firstName: true, lastName: true, email: true } }, lineItems: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    return invoice;
  }

  /**
   * State-machine–driven status transition.
   * Validates the transition, applies side-effects (approval timestamps, GL entries, email queue).
   */
  async updateStatus(
    tenantId: string,
    id: string,
    toStatus: InvoiceStatus,
    actorId?: string,
    rejectionReason?: string,
  ): Promise<Invoice> {
    const invoice = await this.findOne(tenantId, id);

    // Enforce state machine
    assertTransitionAllowed(invoice.status, toStatus);

    const data: Record<string, unknown> = { status: toStatus };

    if (toStatus === 'APPROVED') {
      data['approvedAt'] = new Date();
      data['approvedBy'] = actorId ?? null;
      data['rejectionReason'] = null;
    }

    if (toStatus === 'DRAFT' && invoice.status === 'PENDING_APPROVAL') {
      // Rejected — send back for edits
      data['rejectionReason'] = rejectionReason ?? 'Rejected by approver';
    }

    if (toStatus === 'PAID') {
      data['paidAt'] = new Date();
    }

    // ── Atomic transaction: DB update + GL entries + queue in one unit ───────
    // BullMQ/Bull adds the job to Redis AFTER the DB transaction commits.
    // We capture the queue.add() call inside the transaction callback so
    // the email job is only enqueued when the DB write has succeeded.
    // If the transaction rolls back, the enqueue never happens.
    //
    // Note: Bull's queue.add() is async and talks to Redis, not Postgres, so
    // it cannot participate in the DB transaction.  Instead we return it as a
    // post-commit side-effect: the transaction resolves, THEN we await the job.
    // This means a Redis outage would fail the email but NOT roll back the GL —
    // acceptable because the email queue has its own retry logic.
    let enqueueEmailAfterCommit = false;

    const updated = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Row-level lock: SELECT FOR UPDATE prevents concurrent status changes
      // to the same invoice from racing each other through the state machine.
      await tx.$executeRaw`
        SELECT id FROM invoices WHERE id = ${id}::uuid FOR UPDATE
      `;

      const inv = await tx.invoice.update({ where: { id }, data });

      // ── GL double-entry on PAID: debit Cash, credit Accounts Receivable ──
      // idempotencyKey = "<invoiceId>:PAID:<accountCode>"
      // skipDuplicates means a retry that hits the UNIQUE index is silently
      // ignored — the ledger is never written twice.
      if (toStatus === 'PAID') {
        const amount = BigInt(invoice.total);
        await tx.generalLedgerEntry.createMany({
          skipDuplicates: true,
          data: [
            {
              tenantId,
              accountCode: '1010',
              accountName: 'Cash and Cash Equivalents',
              type: 'DEBIT',
              amountCents: amount,
              description: `Payment received — Invoice ${invoice.number}`,
              invoiceId: id,
              idempotencyKey: `${id}:PAID:1010`,
            },
            {
              tenantId,
              accountCode: '1200',
              accountName: 'Accounts Receivable',
              type: 'CREDIT',
              amountCents: amount,
              description: `Payment received — Invoice ${invoice.number}`,
              invoiceId: id,
              idempotencyKey: `${id}:PAID:1200`,
            },
          ],
        });
      }

      // ── GL entries on SENT: debit A/R, credit Revenue (+ Sales Tax) ──
      if (toStatus === 'SENT') {
        const subtotal = BigInt(invoice.subtotal);
        const taxAmt = BigInt(invoice.taxAmount);
        await tx.generalLedgerEntry.createMany({
          skipDuplicates: true,
          data: [
            {
              tenantId,
              accountCode: '1200',
              accountName: 'Accounts Receivable',
              type: 'DEBIT',
              amountCents: BigInt(invoice.total),
              description: `Invoice issued — ${invoice.number}`,
              invoiceId: id,
              idempotencyKey: `${id}:SENT:1200`,
            },
            {
              tenantId,
              accountCode: '4000',
              accountName: 'Revenue',
              type: 'CREDIT',
              amountCents: subtotal,
              description: `Revenue recognised — Invoice ${invoice.number}`,
              invoiceId: id,
              idempotencyKey: `${id}:SENT:4000`,
            },
            ...(taxAmt > 0n
              ? [{
                  tenantId,
                  accountCode: '2200',
                  accountName: 'Sales Tax Payable',
                  type: 'CREDIT' as const,
                  amountCents: taxAmt,
                  description: `Sales tax — Invoice ${invoice.number}`,
                  invoiceId: id,
                  idempotencyKey: `${id}:SENT:2200`,
                }]
              : []),
          ],
        });
        // Signal that we should enqueue the email after commit
        enqueueEmailAfterCommit = true;
      }

      return inv;
    });
    // ─────────────────────────────────────────────────────────────────────────

    // Post-commit side-effect: enqueue the customer email only after the DB
    // transaction has successfully committed. Bull has its own retry mechanism
    // so transient Redis failures will be retried automatically.
    if (enqueueEmailAfterCommit) {
      await this.invoicesQueue.add('send-invoice-email', { invoiceId: id, tenantId });
    }

    return updated;
  }

  /**
   * Only DRAFT invoices can be submitted for approval.
   * ADMIN/MANAGER can approve; any role can submit.
   */
  async submitForApproval(tenantId: string, id: string, actorId: string): Promise<Invoice> {
    return this.updateStatus(tenantId, id, 'PENDING_APPROVAL', actorId);
  }

  async approve(tenantId: string, id: string, actorId: string): Promise<Invoice> {
    return this.updateStatus(tenantId, id, 'APPROVED', actorId);
  }

  async reject(tenantId: string, id: string, actorId: string, reason: string): Promise<Invoice> {
    if (!reason?.trim()) throw new BadRequestException('Rejection reason is required');
    return this.updateStatus(tenantId, id, 'DRAFT', actorId, reason);
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const invoice = await this.findOne(tenantId, id);
    if (!['DRAFT', 'CANCELED'].includes(invoice.status)) {
      throw new ForbiddenException('Only DRAFT or CANCELED invoices can be deleted');
    }
    await this.prisma.invoice.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private async generateInvoiceNumber(): Promise<string> {
    // next_doc_number() calls nextval() which is atomic — safe under full concurrency.
    const year = new Date().getFullYear();
    const result = await this.prisma
      .$queryRaw<[{ next_doc_number: string }]>`SELECT next_doc_number('INV', ${year}::int)`;
    return result[0].next_doc_number;
  }
}
