import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { PaginationDto, paginate, PaginatedResult } from '../../common/dto/pagination.dto';
import { Lead, Customer, LeadStatus } from '@prisma/client';
import { PartialType } from '@nestjs/mapped-types';

export class UpdateLeadDto extends PartialType(CreateLeadDto) {}
export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {}

@Injectable()
export class CrmService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Leads ───────────────────────────────────

  async createLead(tenantId: string, dto: CreateLeadDto): Promise<Lead> {
    return this.prisma.lead.create({ data: { ...dto, tenantId } });
  }

  async findAllLeads(
    tenantId: string,
    query: PaginationDto & { status?: LeadStatus },
  ): Promise<PaginatedResult<Lead>> {
    const { page = 1, limit = 20, search, status } = query;
    const skip = (page - 1) * limit;

    const where = {
      tenantId,
      deletedAt: null,
      ...(status && { status }),
      ...(search && {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' as const } },
          { lastName: { contains: search, mode: 'insensitive' as const } },
          { email: { contains: search, mode: 'insensitive' as const } },
          { company: { contains: search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [leads, total] = await this.prisma.$transaction([
      this.prisma.lead.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.lead.count({ where }),
    ]);

    return paginate(leads, total, page, limit);
  }

  async findOneLead(tenantId: string, id: string): Promise<Lead> {
    const lead = await this.prisma.lead.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  async updateLead(tenantId: string, id: string, dto: UpdateLeadDto): Promise<Lead> {
    await this.findOneLead(tenantId, id);
    return this.prisma.lead.update({ where: { id }, data: dto });
  }

  async removeLead(tenantId: string, id: string): Promise<void> {
    await this.findOneLead(tenantId, id);
    await this.prisma.lead.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  // ─── Customers ───────────────────────────────

  async createCustomer(tenantId: string, dto: CreateCustomerDto): Promise<Customer> {
    const existing = await this.prisma.customer.findFirst({
      where: { email: dto.email, tenantId, deletedAt: null },
    });
    if (existing) throw new ConflictException('Customer with this email already exists');

    return this.prisma.customer.create({ data: { ...dto, tenantId } });
  }

  async findAllCustomers(tenantId: string, query: PaginationDto): Promise<PaginatedResult<Customer>> {
    const { page = 1, limit = 20, search } = query;
    const skip = (page - 1) * limit;

    const where = {
      tenantId,
      deletedAt: null,
      ...(search && {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' as const } },
          { lastName: { contains: search, mode: 'insensitive' as const } },
          { email: { contains: search, mode: 'insensitive' as const } },
          { company: { contains: search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [customers, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      this.prisma.customer.count({ where }),
    ]);

    return paginate(customers, total, page, limit);
  }

  async findOneCustomer(tenantId: string, id: string): Promise<Customer> {
    const customer = await this.prisma.customer.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async updateCustomer(tenantId: string, id: string, dto: UpdateCustomerDto): Promise<Customer> {
    await this.findOneCustomer(tenantId, id);
    return this.prisma.customer.update({ where: { id }, data: dto });
  }

  async removeCustomer(tenantId: string, id: string): Promise<void> {
    await this.findOneCustomer(tenantId, id);
    await this.prisma.customer.update({ where: { id }, data: { deletedAt: new Date() } });
  }
}
