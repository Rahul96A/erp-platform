import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface DashboardMetrics {
  revenue: {
    total: number;
    thisMonth: number;
    lastMonth: number;
    growth: number;
  };
  invoices: {
    total: number;
    paid: number;
    overdue: number;
    draft: number;
  };
  customers: {
    total: number;
    newThisMonth: number;
  };
  leads: {
    total: number;
    byStatus: Record<string, number>;
  };
  inventory: {
    totalProducts: number;
    lowStockCount: number;
  };
  employees: {
    total: number;
    active: number;
  };
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getMetrics(tenantId: string): Promise<DashboardMetrics> {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);

    const [
      totalRevenue,
      thisMonthRevenue,
      lastMonthRevenue,
      totalCustomers,
      newCustomers,
      totalProducts,
      totalEmployees,
      activeEmployees,
    ] = await this.prisma.$transaction([
      this.prisma.invoice.aggregate({
        where: { tenantId, status: 'PAID', deletedAt: null },
        _sum: { total: true },
      }),
      this.prisma.invoice.aggregate({
        where: { tenantId, status: 'PAID', deletedAt: null, paidAt: { gte: startOfMonth } },
        _sum: { total: true },
      }),
      this.prisma.invoice.aggregate({
        where: {
          tenantId,
          status: 'PAID',
          deletedAt: null,
          paidAt: { gte: startOfLastMonth, lte: endOfLastMonth },
        },
        _sum: { total: true },
      }),
      this.prisma.customer.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.customer.count({
        where: { tenantId, deletedAt: null, createdAt: { gte: startOfMonth } },
      }),
      this.prisma.product.count({ where: { tenantId, deletedAt: null, isActive: true } }),
      this.prisma.employee.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.employee.count({ where: { tenantId, deletedAt: null, status: 'ACTIVE' } }),
    ]);

    const thisMonth = Number(thisMonthRevenue._sum.total ?? 0);
    const lastMonth = Number(lastMonthRevenue._sum.total ?? 0);
    const growth = lastMonth === 0 ? 0 : ((thisMonth - lastMonth) / lastMonth) * 100;

    const invoiceStatuses = await this.prisma.$queryRaw<{ status: string; cnt: bigint }[]>`
      SELECT status, COUNT(*) as cnt FROM invoices
      WHERE tenant_id = ${tenantId} AND deleted_at IS NULL
      GROUP BY status
    `;

    const leadStatuses = await this.prisma.$queryRaw<{ status: string; cnt: bigint }[]>`
      SELECT status, COUNT(*) as cnt FROM leads
      WHERE tenant_id = ${tenantId} AND deleted_at IS NULL
      GROUP BY status
    `;

    const invoiceMap = invoiceStatuses.reduce<Record<string, number>>(
      (acc, s) => ({ ...acc, [s.status]: Number(s.cnt) }),
      {},
    );

    const leadMap = leadStatuses.reduce<Record<string, number>>(
      (acc, s) => ({ ...acc, [s.status]: Number(s.cnt) }),
      {},
    );

    // Count low stock products
    const lowStockProducts = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) as count FROM products
      WHERE tenant_id = ${tenantId}
        AND deleted_at IS NULL
        AND is_active = true
        AND stock_quantity <= low_stock_alert
    `;
    const lowStockCount = Number(lowStockProducts[0]?.count ?? 0);

    return {
      revenue: {
        total: Number(totalRevenue._sum.total ?? 0),
        thisMonth,
        lastMonth,
        growth: Math.round(growth * 100) / 100,
      },
      invoices: {
        total: invoiceStatuses.reduce((s, i) => s + Number(i.cnt), 0),
        paid: invoiceMap['PAID'] ?? 0,
        overdue: invoiceMap['OVERDUE'] ?? 0,
        draft: invoiceMap['DRAFT'] ?? 0,
      },
      customers: {
        total: totalCustomers,
        newThisMonth: newCustomers,
      },
      leads: {
        total: leadStatuses.reduce((s, i) => s + Number(i.cnt), 0),
        byStatus: leadMap,
      },
      inventory: {
        totalProducts,
        lowStockCount,
      },
      employees: {
        total: totalEmployees,
        active: activeEmployees,
      },
    };
  }
}
