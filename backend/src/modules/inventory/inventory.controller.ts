import { Controller, Get, Post, Body, Patch, Param, Delete, Query, UseGuards } from '@nestjs/common';
import { InventoryService, UpdateProductDto } from './inventory.service';
import { CreateProductDto } from './dto/create-product.dto';
import { CreateStockMovementDto } from './dto/stock-movement.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Audit } from '../../common/decorators/audit.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { UserRole } from '@prisma/client';

@Controller('inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post('products')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('CREATE', 'product')
  createProduct(@CurrentUser() user: JwtPayload, @Body() dto: CreateProductDto) {
    return this.inventoryService.createProduct(user.tenantId, dto);
  }

  @Get('products')
  findAllProducts(@CurrentUser() user: JwtPayload, @Query() query: PaginationDto) {
    return this.inventoryService.findAllProducts(user.tenantId, query);
  }

  @Get('products/:id')
  findOneProduct(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.inventoryService.findOneProduct(user.tenantId, id);
  }

  @Patch('products/:id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('UPDATE', 'product')
  updateProduct(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.inventoryService.updateProduct(user.tenantId, id, dto);
  }

  @Delete('products/:id')
  @Roles(UserRole.ADMIN)
  @Audit('DELETE', 'product')
  removeProduct(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.inventoryService.removeProduct(user.tenantId, id);
  }

  @Post('stock-movements')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('CREATE', 'stock_movement')
  createMovement(@CurrentUser() user: JwtPayload, @Body() dto: CreateStockMovementDto) {
    return this.inventoryService.createStockMovement(user.tenantId, dto);
  }

  @Get('products/:id/movements')
  findMovements(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Query() query: PaginationDto) {
    return this.inventoryService.findStockMovements(user.tenantId, id, query);
  }
}
