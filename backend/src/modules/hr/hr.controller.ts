import { Controller, Get, Post, Body, Patch, Param, Delete, Query, UseGuards } from '@nestjs/common';
import { HrService, UpdateEmployeeDto } from './hr.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Audit } from '../../common/decorators/audit.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { UserRole, EmployeeStatus } from '@prisma/client';

@Controller('hr/employees')
@UseGuards(JwtAuthGuard, RolesGuard)
export class HrController {
  constructor(private readonly hrService: HrService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('CREATE', 'employee')
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateEmployeeDto) {
    return this.hrService.create(user.tenantId, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationDto,
    @Query('status') status?: EmployeeStatus,
  ) {
    return this.hrService.findAll(user.tenantId, { ...query, status });
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.hrService.findOne(user.tenantId, id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Audit('UPDATE', 'employee')
  update(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() dto: UpdateEmployeeDto) {
    return this.hrService.update(user.tenantId, id, dto);
  }

  @Patch(':id/terminate')
  @Roles(UserRole.ADMIN)
  @Audit('UPDATE', 'employee')
  terminate(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.hrService.terminate(user.tenantId, id);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @Audit('DELETE', 'employee')
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.hrService.remove(user.tenantId, id);
  }
}
