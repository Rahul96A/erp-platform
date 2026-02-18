import { Controller, Get, Query, UseGuards, Req } from '@nestjs/common';
import { GeneralLedgerService } from './general-ledger.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { RequestWithTenant } from '../../common/middleware/tenant.middleware';
import { IsOptional, IsString, IsUUID } from 'class-validator';

class GlQueryDto extends PaginationDto {
  @IsString()
  @IsOptional()
  accountCode?: string;

  @IsUUID()
  @IsOptional()
  invoiceId?: string;

  @IsUUID()
  @IsOptional()
  purchaseOrderId?: string;
}

@Controller('api/v1/general-ledger')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'MANAGER')
export class GeneralLedgerController {
  constructor(private readonly glService: GeneralLedgerService) {}

  @Get('entries')
  findEntries(@Req() req: RequestWithTenant, @Query() query: GlQueryDto) {
    return this.glService.findEntries(req.tenantId, query);
  }

  @Get('trial-balance')
  getTrialBalance(@Req() req: RequestWithTenant) {
    return this.glService.getTrialBalance(req.tenantId);
  }
}
