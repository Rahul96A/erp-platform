import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { CreateStockMovementDto } from './dto/stock-movement.dto';
import { PaginationDto, paginate, PaginatedResult } from '../../common/dto/pagination.dto';
import { Product, StockMovement, Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { PartialType } from '@nestjs/mapped-types';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';

export class UpdateProductDto extends PartialType(CreateProductDto) {}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('inventory') private readonly inventoryQueue: Queue,
  ) {}

  async createProduct(tenantId: string, dto: CreateProductDto): Promise<Product> {
    const existing = await this.prisma.product.findFirst({
      where: { sku: dto.sku, tenantId, deletedAt: null },
    });
    if (existing) throw new ConflictException('SKU already exists');

    return this.prisma.product.create({
      data: {
        tenantId,
        sku: dto.sku,
        name: dto.name,
        description: dto.description,
        unit: dto.unit,
        isActive: dto.isActive,
        unitPrice: BigInt(Math.round(dto.unitPrice)),
        stockQuantity: new Decimal(dto.stockQuantity ?? 0),
        lowStockAlert: new Decimal(dto.lowStockAlert ?? 10),
      },
    });
  }

  async findAllProducts(tenantId: string, query: PaginationDto): Promise<PaginatedResult<Product>> {
    const { page = 1, limit = 20, search } = query;
    const skip = (page - 1) * limit;

    const where = {
      tenantId,
      deletedAt: null,
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' as const } },
          { sku: { contains: search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [products, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.product.count({ where }),
    ]);

    return paginate(products, total, page, limit);
  }

  async findOneProduct(tenantId: string, id: string): Promise<Product> {
    const product = await this.prisma.product.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async updateProduct(tenantId: string, id: string, dto: UpdateProductDto): Promise<Product> {
    await this.findOneProduct(tenantId, id);
    const data: Record<string, unknown> = { ...dto };
    if (dto.unitPrice !== undefined) data['unitPrice'] = BigInt(Math.round(dto.unitPrice));
    if (dto.stockQuantity !== undefined) data['stockQuantity'] = new Decimal(dto.stockQuantity);
    if (dto.lowStockAlert !== undefined) data['lowStockAlert'] = new Decimal(dto.lowStockAlert);
    return this.prisma.product.update({ where: { id }, data });
  }

  async removeProduct(tenantId: string, id: string): Promise<void> {
    await this.findOneProduct(tenantId, id);
    await this.prisma.product.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async createStockMovement(
    tenantId: string,
    dto: CreateStockMovementDto,
  ): Promise<StockMovement> {
    const product = await this.findOneProduct(tenantId, dto.productId);
    const qty = new Decimal(dto.quantity);

    if (dto.type === 'OUT') {
      if (product.stockQuantity.lessThan(qty)) {
        throw new BadRequestException('Insufficient stock');
      }
    }

    const movement = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const stockDelta = dto.type === 'OUT' ? qty.negated() : qty;
      await tx.product.update({
        where: { id: product.id },
        data: { stockQuantity: { increment: stockDelta } },
      });

      return tx.stockMovement.create({
        data: {
          tenantId,
          productId: dto.productId,
          type: dto.type,
          quantity: qty,
          reference: dto.reference,
          notes: dto.notes,
        },
      });
    });

    // Check low stock threshold
    const updated = await this.findOneProduct(tenantId, dto.productId);
    if (updated.stockQuantity.lessThanOrEqualTo(updated.lowStockAlert)) {
      await this.inventoryQueue.add('low-stock-alert', { productId: product.id, tenantId });
    }

    return movement;
  }

  async findStockMovements(
    tenantId: string,
    productId: string,
    query: PaginationDto,
  ): Promise<PaginatedResult<StockMovement>> {
    await this.findOneProduct(tenantId, productId);
    const { page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;
    const where = { tenantId, productId };

    const [movements, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.stockMovement.count({ where }),
    ]);

    return paginate(movements, total, page, limit);
  }
}
