import { Controller, Get, Post, Body, Patch, Param, Delete, Query, UseGuards } from '@nestjs/common';
import { CrmService, UpdateLeadDto, UpdateCustomerDto } from './crm.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Audit } from '../../common/decorators/audit.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { UserRole, LeadStatus } from '@prisma/client';

@Controller('crm')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CrmController {
  constructor(private readonly crmService: CrmService) {}

  // ─── Leads ───────────────────────────────────

  @Post('leads')
  @Audit('CREATE', 'lead')
  createLead(@CurrentUser() user: JwtPayload, @Body() dto: CreateLeadDto) {
    return this.crmService.createLead(user.tenantId, dto);
  }

  @Get('leads')
  findAllLeads(
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationDto,
    @Query('status') status?: LeadStatus,
  ) {
    return this.crmService.findAllLeads(user.tenantId, { ...query, status });
  }

  @Get('leads/:id')
  findOneLead(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.crmService.findOneLead(user.tenantId, id);
  }

  @Patch('leads/:id')
  @Audit('UPDATE', 'lead')
  updateLead(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() dto: UpdateLeadDto) {
    return this.crmService.updateLead(user.tenantId, id, dto);
  }

  @Delete('leads/:id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('DELETE', 'lead')
  removeLead(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.crmService.removeLead(user.tenantId, id);
  }

  // ─── Customers ───────────────────────────────

  @Post('customers')
  @Audit('CREATE', 'customer')
  createCustomer(@CurrentUser() user: JwtPayload, @Body() dto: CreateCustomerDto) {
    return this.crmService.createCustomer(user.tenantId, dto);
  }

  @Get('customers')
  findAllCustomers(@CurrentUser() user: JwtPayload, @Query() query: PaginationDto) {
    return this.crmService.findAllCustomers(user.tenantId, query);
  }

  @Get('customers/:id')
  findOneCustomer(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.crmService.findOneCustomer(user.tenantId, id);
  }

  @Patch('customers/:id')
  @Audit('UPDATE', 'customer')
  updateCustomer(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.crmService.updateCustomer(user.tenantId, id, dto);
  }

  @Delete('customers/:id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('DELETE', 'customer')
  removeCustomer(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.crmService.removeCustomer(user.tenantId, id);
  }
}
