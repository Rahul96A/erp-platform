import { Controller, Get, Post, Body, Patch, Param, Delete, Query, UseGuards } from '@nestjs/common';
import { InvoicesService } from './invoices.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Audit } from '../../common/decorators/audit.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { UserRole, InvoiceStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';

class UpdateStatusDto {
  @IsEnum(InvoiceStatus)
  status!: InvoiceStatus;
}

class RejectInvoiceDto {
  @IsString()
  reason!: string;
}

class ApproveStatusDto {
  @IsEnum(InvoiceStatus)
  @IsOptional()
  status?: InvoiceStatus;
}

@Controller('invoices')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('CREATE', 'invoice')
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateInvoiceDto) {
    return this.invoicesService.create(user.tenantId, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationDto,
    @Query('status') status?: InvoiceStatus,
  ) {
    return this.invoicesService.findAll(user.tenantId, { ...query, status });
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.invoicesService.findOne(user.tenantId, id);
  }

  /** Generic status transition — for SENT, OVERDUE, CANCELED etc. */
  @Patch(':id/status')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('UPDATE', 'invoice')
  updateStatus(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() dto: UpdateStatusDto) {
    return this.invoicesService.updateStatus(user.tenantId, id, dto.status, user.sub);
  }

  /** Submit a DRAFT invoice for approval. Available to all authenticated users. */
  @Post(':id/submit')
  @Audit('UPDATE', 'invoice')
  submit(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.invoicesService.submitForApproval(user.tenantId, id, user.sub);
  }

  /** Approve a PENDING_APPROVAL invoice. ADMIN or MANAGER only. */
  @Post(':id/approve')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('UPDATE', 'invoice')
  approve(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.invoicesService.approve(user.tenantId, id, user.sub);
  }

  /** Reject a PENDING_APPROVAL invoice (sends it back to DRAFT). ADMIN or MANAGER only. */
  @Post(':id/reject')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('UPDATE', 'invoice')
  reject(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() dto: RejectInvoiceDto) {
    return this.invoicesService.reject(user.tenantId, id, user.sub, dto.reason);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @Audit('DELETE', 'invoice')
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.invoicesService.remove(user.tenantId, id);
  }
}
