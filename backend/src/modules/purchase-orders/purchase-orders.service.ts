import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { PaginationDto, paginate, PaginatedResult } from '../../common/dto/pagination.dto';
import { toCents, applyTax } from '../../common/utils/money';
import { PurchaseOrder, PurchaseOrderStatus, Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { PartialType } from '@nestjs/mapped-types';
import { assertPoTransitionAllowed } from './purchase-order-state-machine';

export class UpdatePurchaseOrderDto extends PartialType(CreatePurchaseOrderDto) {}

@Injectable()
export class PurchaseOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreatePurchaseOrderDto): Promise<PurchaseOrder> {
    const number = await this.generatePoNumber();
    const taxRatePct = dto.taxRate ?? 0;

    const linesCents = dto.lineItems.map((li) => ({
      description: li.description,
      quantity: new Decimal(li.quantity),
      unitPriceCents: toCents(li.unitPrice),
      amountCents: BigInt(Math.round(li.quantity * toCents(li.unitPrice))),
      productId: li.productId ?? null,
    }));

    const subtotalCents = linesCents.reduce((s, li) => s + Number(li.amountCents), 0);
    const { taxCents, totalCents } = applyTax(subtotalCents, taxRatePct);

    return this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        number,
        supplierName: dto.supplierName,
        supplierEmail: dto.supplierEmail,
        expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
        taxRate: new Decimal(taxRatePct),
        subtotal: BigInt(subtotalCents),
        taxAmount: BigInt(taxCents),
        total: BigInt(totalCents),
        notes: dto.notes,
        lineItems: {
          create: linesCents.map((li) => ({
            description: li.description,
            quantity: li.quantity,
            unitPrice: BigInt(li.unitPriceCents),
            amount: li.amountCents,
            productId: li.productId,
          })),
        },
      },
      include: { lineItems: true },
    });
  }

  async findAll(
    tenantId: string,
    query: PaginationDto & { status?: PurchaseOrderStatus },
  ): Promise<PaginatedResult<PurchaseOrder>> {
    const { page = 1, limit = 20, search, status } = query;
    const skip = (page - 1) * limit;

    const where = {
      tenantId,
      deletedAt: null,
      ...(status && { status }),
      ...(search && {
        OR: [
          { number: { contains: search, mode: 'insensitive' as const } },
          { supplierName: { contains: search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [orders, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { lineItems: true },
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return paginate(orders, total, page, limit);
  }

  async findOne(tenantId: string, id: string): Promise<PurchaseOrder> {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { lineItems: true },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    return po;
  }

  async updateStatus(
    tenantId: string,
    id: string,
    toStatus: PurchaseOrderStatus,
    actorId?: string,
    rejectionReason?: string,
  ): Promise<PurchaseOrder> {
    const po = await this.findOne(tenantId, id);

    assertPoTransitionAllowed(po.status, toStatus);

    const data: Record<string, unknown> = { status: toStatus };

    if (toStatus === 'APPROVED') {
      data['approvedAt'] = new Date();
      data['approvedBy'] = actorId ?? null;
      data['rejectionReason'] = null;
    }

    if (toStatus === 'DRAFT' && po.status === 'PENDING_APPROVAL') {
      data['rejectionReason'] = rejectionReason ?? 'Rejected by approver';
    }

    if (toStatus === 'ORDERED') {
      data['orderedAt'] = new Date();
    }

    if (toStatus === 'RECEIVED') {
      data['receivedAt'] = new Date();
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Row-level lock prevents concurrent transitions from racing each other
      await tx.$executeRaw`
        SELECT id FROM purchase_orders WHERE id = ${id}::uuid FOR UPDATE
      `;

      const updated = await tx.purchaseOrder.update({ where: { id }, data });

      // ── GL entries on ORDERED: debit Inventory, credit Accounts Payable ──
      // idempotencyKey = "<poId>:ORDERED:<accountCode>"
      if (toStatus === 'ORDERED') {
        await tx.generalLedgerEntry.createMany({
          skipDuplicates: true,
          data: [
            {
              tenantId,
              accountCode: '1300',
              accountName: 'Inventory / Prepaid Purchases',
              type: 'DEBIT',
              amountCents: BigInt(po.total),
              description: `PO ordered — ${po.number}`,
              purchaseOrderId: id,
              idempotencyKey: `${id}:ORDERED:1300`,
            },
            {
              tenantId,
              accountCode: '2100',
              accountName: 'Accounts Payable',
              type: 'CREDIT',
              amountCents: BigInt(po.total),
              description: `PO ordered — ${po.number}`,
              purchaseOrderId: id,
              idempotencyKey: `${id}:ORDERED:2100`,
            },
          ],
        });
      }

      // ── GL entries on RECEIVED: debit A/P (clears liability), credit Cash ──
      if (toStatus === 'RECEIVED') {
        await tx.generalLedgerEntry.createMany({
          skipDuplicates: true,
          data: [
            {
              tenantId,
              accountCode: '2100',
              accountName: 'Accounts Payable',
              type: 'DEBIT',
              amountCents: BigInt(po.total),
              description: `PO received & paid — ${po.number}`,
              purchaseOrderId: id,
              idempotencyKey: `${id}:RECEIVED:2100`,
            },
            {
              tenantId,
              accountCode: '1010',
              accountName: 'Cash and Cash Equivalents',
              type: 'CREDIT',
              amountCents: BigInt(po.total),
              description: `PO received & paid — ${po.number}`,
              purchaseOrderId: id,
              idempotencyKey: `${id}:RECEIVED:1010`,
            },
          ],
        });
      }

      return updated;
    });
  }

  async submit(tenantId: string, id: string, actorId: string): Promise<PurchaseOrder> {
    return this.updateStatus(tenantId, id, 'PENDING_APPROVAL', actorId);
  }

  async approve(tenantId: string, id: string, actorId: string): Promise<PurchaseOrder> {
    return this.updateStatus(tenantId, id, 'APPROVED', actorId);
  }

  async reject(
    tenantId: string,
    id: string,
    actorId: string,
    reason: string,
  ): Promise<PurchaseOrder> {
    if (!reason?.trim()) throw new BadRequestException('Rejection reason is required');
    return this.updateStatus(tenantId, id, 'DRAFT', actorId, reason);
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const po = await this.findOne(tenantId, id);
    if (!['DRAFT', 'CANCELED'].includes(po.status)) {
      throw new ForbiddenException('Only DRAFT or CANCELED purchase orders can be deleted');
    }
    await this.prisma.purchaseOrder.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private async generatePoNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const result = await this.prisma
      .$queryRaw<[{ next_doc_number: string }]>`SELECT next_doc_number('PO', ${year}::int)`;
    return result[0].next_doc_number;
  }
}
