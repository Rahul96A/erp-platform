import { Controller, Get, Query, UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditService } from './audit.service';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { RequestWithTenant } from '../../common/middleware/tenant.middleware';

class AuditQueryDto extends PaginationDto {
  resource?: string;
  actorId?: string;
}

@Controller('api/v1/audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  findAll(@Req() req: RequestWithTenant, @Query() query: AuditQueryDto) {
    return this.auditService.findAll(req.tenantId, query);
  }
}
