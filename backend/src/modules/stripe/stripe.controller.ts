import { Controller, Post, Body, Headers, RawBodyRequest, Req, UseGuards, Param } from '@nestjs/common';
import { Request } from 'express';
import { StripeService } from './stripe.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { SubscriptionPlan, UserRole } from '@prisma/client';
import { IsEnum } from 'class-validator';

class CreateSubscriptionDto {
  @IsEnum(SubscriptionPlan)
  plan!: SubscriptionPlan;
}

@Controller('stripe')
export class StripeController {
  constructor(private readonly stripeService: StripeService) {}

  @Post('webhook')
  async handleWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    if (!req.rawBody) throw new Error('No raw body');
    await this.stripeService.handleWebhook(req.rawBody, signature);
    return { received: true };
  }

  @Post('subscriptions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  createSubscription(@CurrentUser() user: JwtPayload, @Body() dto: CreateSubscriptionDto) {
    return this.stripeService.createSubscription(user.tenantId, dto.plan);
  }
}
