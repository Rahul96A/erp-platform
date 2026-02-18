import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { Transporter } from 'nodemailer';

export interface SendMailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private transporter!: Transporter;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    this.transporter = nodemailer.createTransport({
      host: this.config.get<string>('mail.host'),
      port: this.config.get<number>('mail.port'),
      secure: this.config.get<boolean>('mail.secure'),
      auth: {
        user: this.config.get<string>('mail.user'),
        pass: this.config.get<string>('mail.pass'),
      },
    });
  }

  async send(options: SendMailOptions): Promise<void> {
    const from = this.config.get<string>('mail.from');
    try {
      const info = await this.transporter.sendMail({
        from,
        to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
        subject: options.subject,
        html: options.html,
        text: options.text ?? this.stripHtml(options.html),
      });
      this.logger.log(`Email sent → ${options.to} | messageId: ${info.messageId}`);
    } catch (err) {
      this.logger.error(`Failed to send email to ${options.to}`, err);
      // Never throw — email failure must not crash a business transaction
    }
  }

  // ── Typed email helpers ─────────────────────────────────────

  async sendInvoice(opts: {
    to: string;
    customerName: string;
    invoiceNumber: string;
    total: string;
    dueDate: string;
    tenantName: string;
  }): Promise<void> {
    await this.send({
      to: opts.to,
      subject: `Invoice ${opts.invoiceNumber} from ${opts.tenantName}`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:auto">
          <h2 style="color:#1d4ed8">Invoice ${opts.invoiceNumber}</h2>
          <p>Dear ${opts.customerName},</p>
          <p>Please find your invoice details below:</p>
          <table style="width:100%;border-collapse:collapse">
            <tr>
              <td style="padding:8px;border:1px solid #e5e7eb"><strong>Invoice #</strong></td>
              <td style="padding:8px;border:1px solid #e5e7eb">${opts.invoiceNumber}</td>
            </tr>
            <tr>
              <td style="padding:8px;border:1px solid #e5e7eb"><strong>Amount Due</strong></td>
              <td style="padding:8px;border:1px solid #e5e7eb"><strong style="color:#16a34a">${opts.total}</strong></td>
            </tr>
            <tr>
              <td style="padding:8px;border:1px solid #e5e7eb"><strong>Due Date</strong></td>
              <td style="padding:8px;border:1px solid #e5e7eb">${opts.dueDate}</td>
            </tr>
          </table>
          <p style="margin-top:24px;color:#6b7280;font-size:12px">
            Sent by ${opts.tenantName} via ERP Platform
          </p>
        </div>`,
    });
  }

  async sendLowStockAlert(opts: {
    to: string[];
    productName: string;
    sku: string;
    currentStock: string;
    threshold: string;
    tenantName: string;
  }): Promise<void> {
    await this.send({
      to: opts.to,
      subject: `⚠️ Low Stock Alert: ${opts.productName}`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:auto">
          <h2 style="color:#dc2626">⚠️ Low Stock Alert</h2>
          <p>The following product is below its stock threshold:</p>
          <table style="width:100%;border-collapse:collapse">
            <tr>
              <td style="padding:8px;border:1px solid #e5e7eb"><strong>Product</strong></td>
              <td style="padding:8px;border:1px solid #e5e7eb">${opts.productName}</td>
            </tr>
            <tr>
              <td style="padding:8px;border:1px solid #e5e7eb"><strong>SKU</strong></td>
              <td style="padding:8px;border:1px solid #e5e7eb">${opts.sku}</td>
            </tr>
            <tr>
              <td style="padding:8px;border:1px solid #e5e7eb"><strong>Current Stock</strong></td>
              <td style="padding:8px;border:1px solid #e5e7eb;color:#dc2626"><strong>${opts.currentStock}</strong></td>
            </tr>
            <tr>
              <td style="padding:8px;border:1px solid #e5e7eb"><strong>Alert Threshold</strong></td>
              <td style="padding:8px;border:1px solid #e5e7eb">${opts.threshold}</td>
            </tr>
          </table>
          <p style="margin-top:16px">Please restock as soon as possible.</p>
          <p style="color:#6b7280;font-size:12px">${opts.tenantName} · ERP Platform</p>
        </div>`,
    });
  }

  async sendWelcome(opts: {
    to: string;
    firstName: string;
    tenantName: string;
    tenantSlug: string;
  }): Promise<void> {
    await this.send({
      to: opts.to,
      subject: `Welcome to ${opts.tenantName} on ERP Platform`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:auto">
          <h2 style="color:#1d4ed8">Welcome, ${opts.firstName}!</h2>
          <p>Your account on <strong>${opts.tenantName}</strong> has been created.</p>
          <p>Company slug: <code style="background:#f3f4f6;padding:2px 6px;border-radius:4px">${opts.tenantSlug}</code></p>
          <p>You can log in using this slug and your email address.</p>
          <p style="color:#6b7280;font-size:12px">ERP Platform</p>
        </div>`,
    });
  }

  async sendPaymentFailed(opts: {
    to: string;
    tenantName: string;
    amount: string;
    retryDate?: string;
  }): Promise<void> {
    await this.send({
      to: opts.to,
      subject: `Action required: Payment failed for ${opts.tenantName}`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:auto">
          <h2 style="color:#dc2626">Payment Failed</h2>
          <p>We were unable to process your subscription payment of <strong>${opts.amount}</strong>.</p>
          ${opts.retryDate ? `<p>We will retry on <strong>${opts.retryDate}</strong>.</p>` : ''}
          <p>Please update your payment method to avoid service interruption.</p>
          <p style="color:#6b7280;font-size:12px">${opts.tenantName} · ERP Platform</p>
        </div>`,
    });
  }

  private stripHtml(html: string): string {
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  }
}
