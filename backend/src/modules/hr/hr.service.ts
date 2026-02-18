import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { PaginationDto, paginate, PaginatedResult } from '../../common/dto/pagination.dto';
import { Employee, EmployeeStatus } from '@prisma/client';
import { PartialType } from '@nestjs/mapped-types';

export class UpdateEmployeeDto extends PartialType(CreateEmployeeDto) {}

@Injectable()
export class HrService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateEmployeeDto): Promise<Employee> {
    const existing = await this.prisma.employee.findFirst({
      where: { email: dto.email, tenantId, deletedAt: null },
    });
    if (existing) throw new ConflictException('Employee with this email already exists');

    if (dto.managerId) {
      const manager = await this.prisma.employee.findFirst({
        where: { id: dto.managerId, tenantId, deletedAt: null },
      });
      if (!manager) throw new NotFoundException('Manager not found');
    }

    return this.prisma.employee.create({
      data: {
        tenantId,
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email,
        phone: dto.phone,
        jobTitle: dto.jobTitle,
        department: dto.department,
        employmentType: dto.employmentType,
        status: dto.status,
        managerId: dto.managerId,
        hireDate: new Date(dto.hireDate),
        salary: dto.salary !== undefined ? BigInt(Math.round(dto.salary)) : null,
      },
    });
  }

  async findAll(
    tenantId: string,
    query: PaginationDto & { status?: EmployeeStatus },
  ): Promise<PaginatedResult<Employee>> {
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
          { jobTitle: { contains: search, mode: 'insensitive' as const } },
          { department: { contains: search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [employees, total] = await this.prisma.$transaction([
      this.prisma.employee.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { manager: { select: { id: true, firstName: true, lastName: true } } },
      }),
      this.prisma.employee.count({ where }),
    ]);

    return paginate(employees, total, page, limit);
  }

  async findOne(tenantId: string, id: string): Promise<Employee> {
    const employee = await this.prisma.employee.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        manager: { select: { id: true, firstName: true, lastName: true } },
        reports: { where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (!employee) throw new NotFoundException('Employee not found');
    return employee;
  }

  async update(tenantId: string, id: string, dto: UpdateEmployeeDto): Promise<Employee> {
    await this.findOne(tenantId, id);

    const data: Record<string, unknown> = { ...dto };
    if (dto.hireDate) data['hireDate'] = new Date(dto.hireDate);
    if (dto.salary !== undefined) data['salary'] = BigInt(Math.round(dto.salary));

    return this.prisma.employee.update({ where: { id }, data });
  }

  async terminate(tenantId: string, id: string): Promise<Employee> {
    await this.findOne(tenantId, id);
    return this.prisma.employee.update({
      where: { id },
      data: { status: 'TERMINATED', terminatedAt: new Date() },
    });
  }

  async remove(tenantId: string, id: string): Promise<void> {
    await this.findOne(tenantId, id);
    await this.prisma.employee.update({ where: { id }, data: { deletedAt: new Date() } });
  }
}
