import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  async findOne(id: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id, deletedAt: null },
      include: { subscription: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return tenant;
  }

  async updateSubscription(tenantId: string, stripeSubscriptionId: string, plan: string, status: string) {
    return this.prisma.subscription.update({
      where: { tenantId },
      data: {
        stripeSubscriptionId,
        plan: plan as never,
        status: status as never,
      },
    });
  }
}
