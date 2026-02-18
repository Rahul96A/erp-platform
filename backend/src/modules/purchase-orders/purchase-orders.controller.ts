import { Controller, Get, Post, Body, Patch, Param, Delete, Query, UseGuards } from '@nestjs/common';
import { PurchaseOrdersService, UpdatePurchaseOrderDto } from './purchase-orders.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Audit } from '../../common/decorators/audit.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { UserRole, PurchaseOrderStatus } from '@prisma/client';
import { IsEnum, IsString } from 'class-validator';

class UpdatePoStatusDto {
  @IsEnum(PurchaseOrderStatus)
  status!: PurchaseOrderStatus;
}

class RejectPoDto {
  @IsString()
  reason!: string;
}

@Controller('purchase-orders')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PurchaseOrdersController {
  constructor(private readonly service: PurchaseOrdersService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('CREATE', 'purchase_order')
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreatePurchaseOrderDto) {
    return this.service.create(user.tenantId, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationDto,
    @Query('status') status?: PurchaseOrderStatus,
  ) {
    return this.service.findAll(user.tenantId, { ...query, status });
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.findOne(user.tenantId, id);
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('UPDATE', 'purchase_order')
  updateStatus(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() dto: UpdatePoStatusDto) {
    return this.service.updateStatus(user.tenantId, id, dto.status, user.sub);
  }

  @Post(':id/submit')
  @Audit('UPDATE', 'purchase_order')
  submit(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.submit(user.tenantId, id, user.sub);
  }

  @Post(':id/approve')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('UPDATE', 'purchase_order')
  approve(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.approve(user.tenantId, id, user.sub);
  }

  @Post(':id/reject')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('UPDATE', 'purchase_order')
  reject(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() dto: RejectPoDto) {
    return this.service.reject(user.tenantId, id, user.sub, dto.reason);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @Audit('DELETE', 'purchase_order')
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.remove(user.tenantId, id);
  }
}
