import { Processor, Process } from '@nestjs/bull';
import { Job } from 'bull';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { MailService } from '../../mail/mail.service';

interface LowStockAlertJob {
  productId: string;
  tenantId: string;
}

@Processor('inventory')
export class InventoryProcessor {
  private readonly logger = new Logger(InventoryProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  @Process('low-stock-alert')
  async handleLowStockAlert(job: Job<LowStockAlertJob>): Promise<void> {
    const { productId, tenantId } = job.data;

    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId, deletedAt: null },
      include: { tenant: { select: { name: true } } },
    });

    if (!product) {
      this.logger.warn(`Product ${productId} not found for tenant ${tenantId}`);
      return;
    }

    // Fetch all ADMIN + MANAGER emails for this tenant to notify
    const managers = await this.prisma.user.findMany({
      where: {
        tenantId,
        deletedAt: null,
        isActive: true,
        role: { in: ['ADMIN', 'MANAGER'] },
      },
      select: { email: true },
    });

    if (managers.length === 0) {
      this.logger.warn(`No managers found for tenant ${tenantId} to alert`);
      return;
    }

    await this.mail.sendLowStockAlert({
      to: managers.map((m) => m.email),
      productName: product.name,
      sku: product.sku,
      currentStock: String(product.stockQuantity),
      threshold: String(product.lowStockAlert),
      tenantName: product.tenant.name,
    });

    this.logger.warn(
      `Low stock alert sent: "${product.name}" (${product.sku}) qty=${product.stockQuantity} threshold=${product.lowStockAlert}`,
    );
  }
}
