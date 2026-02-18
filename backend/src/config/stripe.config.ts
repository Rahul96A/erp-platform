import { registerAs } from '@nestjs/config';

export default registerAs('stripe', () => ({
  secretKey: process.env.STRIPE_SECRET_KEY ?? '',
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
  plans: {
    basic: process.env.STRIPE_PLAN_BASIC ?? '',
    pro: process.env.STRIPE_PLAN_PRO ?? '',
    enterprise: process.env.STRIPE_PLAN_ENTERPRISE ?? '',
  },
}));
