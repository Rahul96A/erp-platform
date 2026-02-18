import { Processor, Process } from '@nestjs/bull';
import { Job } from 'bull';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { MailService } from '../../mail/mail.service';

interface InvoiceEmailJob {
  invoiceId: string;
  tenantId: string;
}

@Processor('invoices')
export class InvoiceProcessor {
  private readonly logger = new Logger(InvoiceProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  @Process('send-invoice-email')
  async handleSendInvoiceEmail(job: Job<InvoiceEmailJob>): Promise<void> {
    const { invoiceId, tenantId } = job.data;

    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, tenantId, deletedAt: null },
      include: {
        customer: { select: { firstName: true, lastName: true, email: true } },
        tenant: { select: { name: true } },
      },
    });

    if (!invoice) {
      this.logger.warn(`Invoice ${invoiceId} not found for tenant ${tenantId}`);
      return;
    }

    const dueDateStr = new Date(invoice.dueDate).toLocaleDateString('en-US', {
      year: 'numeric', month: 'long', day: 'numeric',
    });

    await this.mail.sendInvoice({
      to: invoice.customer.email,
      customerName: `${invoice.customer.firstName} ${invoice.customer.lastName}`,
      invoiceNumber: invoice.number,
      // invoice.total is stored as BigInt cents (e.g. 9999 = $99.99).
      // Divide by 100 to convert cents → dollars before formatting.
      total: `$${(Number(invoice.total) / 100).toFixed(2)}`,
      dueDate: dueDateStr,
      tenantName: invoice.tenant.name,
    });

    this.logger.log(`Invoice email dispatched: ${invoice.number} → ${invoice.customer.email}`);
  }
}
