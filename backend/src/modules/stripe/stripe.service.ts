import { Injectable, Logger, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import Redis from 'ioredis';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { SubscriptionPlan, SubscriptionStatus } from '@prisma/client';
import { REDIS_CLIENT } from '../../common/redis/redis.provider';

/** Redis TTL for processed Stripe event IDs — matches Stripe's retry window. */
const STRIPE_EVENT_TTL_SECONDS = 86_400; // 24 hours

@Injectable()
export class StripeService {
  private readonly stripe: Stripe;
  private readonly logger = new Logger(StripeService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    this.stripe = new Stripe(this.config.get<string>('stripe.secretKey', ''), {
      apiVersion: '2023-10-16',
    });
  }

  async createCustomer(tenantId: string, email: string, name: string): Promise<string> {
    const customer = await this.stripe.customers.create({ email, name, metadata: { tenantId } });
    await this.prisma.tenant.update({ where: { id: tenantId }, data: { stripeCustomerId: customer.id } });
    return customer.id;
  }

  async createSubscription(tenantId: string, plan: SubscriptionPlan): Promise<Stripe.Subscription> {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id: tenantId },
      include: { subscription: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    if (!tenant.stripeCustomerId) throw new BadRequestException('No Stripe customer attached');

    const priceId = this.getPriceIdForPlan(plan);
    const subscription = await this.stripe.subscriptions.create({
      customer: tenant.stripeCustomerId,
      items: [{ price: priceId }],
      metadata: { tenantId }, // critical for webhook → tenant correlation
      expand: ['latest_invoice.payment_intent'],
    });

    await this.prisma.subscription.update({
      where: { tenantId },
      data: {
        stripeSubscriptionId: subscription.id,
        plan,
        status: this.mapStripeStatus(subscription.status),
        currentPeriodStart: new Date(subscription.current_period_start * 1000),
        currentPeriodEnd: new Date(subscription.current_period_end * 1000),
      },
    });

    return subscription;
  }

  async handleWebhook(rawBody: Buffer, signature: string): Promise<void> {
    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.config.get<string>('stripe.webhookSecret', ''),
      );
    } catch (err) {
      this.logger.error('Webhook signature verification failed', err);
      throw new BadRequestException('Invalid webhook signature');
    }

    // ── Redis idempotency guard ───────────────────────────────────────────
    // SET NX (set-if-not-exists) is atomic even across multiple server pods.
    // Returns 'OK' on first call, null on every subsequent call for same ID.
    // Key expires after 24 h — matching Stripe's maximum retry window.
    //
    // RESILIENCE: wrap the Redis call in a 2-second timeout.  If Redis is
    // unavailable we throw a 503 so Stripe will retry later — far safer than
    // silently processing an event that may already be in flight on another pod.
    const redisKey = `stripe:event:${event.id}`;

    let acquired: string | null;
    try {
      acquired = await Promise.race<string | null>([
        this.redis.set(redisKey, '1', 'EX', STRIPE_EVENT_TTL_SECONDS, 'NX'),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Redis SET NX timeout (2 s)')), 2_000),
        ),
      ]);
    } catch (redisErr) {
      this.logger.error(
        `Stripe webhook: Redis unavailable for idempotency check on event ${event.id} — returning 503 so Stripe retries`,
        redisErr,
      );
      // Re-throw as a standard error; the controller will surface it as 500/503.
      // Stripe treats any non-2xx response as a delivery failure and will retry.
      throw redisErr;
    }

    if (acquired === null) {
      // Another pod (or a previous run) already processed this event
      this.logger.debug(`Duplicate Stripe webhook ignored: ${event.id}`);
      return;
    }
    // ─────────────────────────────────────────────────────────────────────

    this.logger.log(`Stripe webhook: ${event.type} (${event.id})`);

    try {
      switch (event.type) {
        case 'customer.subscription.created':
        case 'customer.subscription.updated':
        case 'customer.subscription.deleted':
          await this.syncSubscription(event.data.object as Stripe.Subscription);
          break;

        case 'invoice.payment_succeeded':
          this.logger.log(`Payment succeeded: ${(event.data.object as Stripe.Invoice).id}`);
          break;

        case 'invoice.payment_failed':
          await this.handlePaymentFailed(event.data.object as Stripe.Invoice);
          break;

        case 'customer.subscription.trial_will_end':
          await this.handleTrialWillEnd(event.data.object as Stripe.Subscription);
          break;

        default:
          this.logger.debug(`Unhandled Stripe event: ${event.type}`);
      }
    } catch (err) {
      // If processing fails, delete the Redis key so Stripe's retry can reprocess.
      // This is intentional: we only want to skip duplicates of *successful* processing.
      await this.redis.del(redisKey);
      throw err;
    }
  }

  private async syncSubscription(subscription: Stripe.Subscription): Promise<void> {
    const tenantId =
      subscription.metadata['tenantId'] ??
      (await this.getTenantIdFromCustomer(subscription.customer as string));

    if (!tenantId) {
      this.logger.warn(`syncSubscription: no tenantId for subscription ${subscription.id}`);
      return;
    }

    const plan = this.getPlanFromPriceId(subscription.items.data[0]?.price.id ?? '');

    await this.prisma.subscription.upsert({
      where: { tenantId },
      create: {
        tenantId,
        stripeSubscriptionId: subscription.id,
        plan,
        status: this.mapStripeStatus(subscription.status),
        currentPeriodStart: new Date(subscription.current_period_start * 1000),
        currentPeriodEnd: new Date(subscription.current_period_end * 1000),
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
      },
      update: {
        stripeSubscriptionId: subscription.id,
        plan,
        status: this.mapStripeStatus(subscription.status),
        currentPeriodStart: new Date(subscription.current_period_start * 1000),
        currentPeriodEnd: new Date(subscription.current_period_end * 1000),
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
      },
    });

    this.logger.log(
      `Subscription synced: tenant=${tenantId} plan=${plan} status=${subscription.status}`,
    );
  }

  private async handlePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
    const customerId =
      typeof invoice.customer === 'string' ? invoice.customer : (invoice.customer?.id ?? '');

    const tenantId = await this.getTenantIdFromCustomer(customerId);
    if (!tenantId) {
      this.logger.warn(`handlePaymentFailed: no tenant for customer ${customerId}`);
      return;
    }

    await this.prisma.subscription.update({
      where: { tenantId },
      data: { status: SubscriptionStatus.PAST_DUE },
    });

    const admin = await this.prisma.user.findFirst({
      where: { tenantId, role: 'ADMIN', deletedAt: null, isActive: true },
      include: { tenant: true },
      orderBy: { createdAt: 'asc' },
    });

    if (admin) {
      const amount = invoice.amount_due
        ? `$${(invoice.amount_due / 100).toFixed(2)}`
        : 'unknown amount';
      const nextRetry = invoice.next_payment_attempt
        ? new Date(invoice.next_payment_attempt * 1000).toLocaleDateString()
        : undefined;

      await this.mail.sendPaymentFailed({
        to: admin.email,
        tenantName: admin.tenant.name,
        amount,
        retryDate: nextRetry,
      });
    }

    this.logger.warn(`Payment failed: tenant=${tenantId} invoice=${invoice.id}`);
  }

  private async handleTrialWillEnd(subscription: Stripe.Subscription): Promise<void> {
    const tenantId =
      subscription.metadata['tenantId'] ??
      (await this.getTenantIdFromCustomer(subscription.customer as string));
    if (!tenantId) return;
    this.logger.log(`Trial ending soon: tenant=${tenantId}`);
    // Extend here: send upgrade reminder email
  }

  private async getTenantIdFromCustomer(customerId: string): Promise<string | null> {
    const tenant = await this.prisma.tenant.findFirst({
      where: { stripeCustomerId: customerId },
      select: { id: true },
    });
    return tenant?.id ?? null;
  }

  private getPriceIdForPlan(plan: SubscriptionPlan): string {
    const plans = this.config.get<Record<string, string>>('stripe.plans', {});
    const priceId = plans[plan.toLowerCase()];
    if (!priceId) throw new BadRequestException(`No price configured for plan: ${plan}`);
    return priceId;
  }

  private getPlanFromPriceId(priceId: string): SubscriptionPlan {
    const plans = this.config.get<Record<string, string>>('stripe.plans', {});
    const entry = Object.entries(plans).find(([, id]) => id === priceId);
    if (!entry) return SubscriptionPlan.BASIC;
    return entry[0].toUpperCase() as SubscriptionPlan;
  }

  private mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
    const map: Record<Stripe.Subscription.Status, SubscriptionStatus> = {
      active:             SubscriptionStatus.ACTIVE,
      past_due:           SubscriptionStatus.PAST_DUE,
      canceled:           SubscriptionStatus.CANCELED,
      trialing:           SubscriptionStatus.TRIALING,
      unpaid:             SubscriptionStatus.PAST_DUE,
      incomplete:         SubscriptionStatus.PAST_DUE,
      incomplete_expired: SubscriptionStatus.CANCELED,
      paused:             SubscriptionStatus.PAST_DUE,
    };
    return map[status] ?? SubscriptionStatus.PAST_DUE;
  }
}
