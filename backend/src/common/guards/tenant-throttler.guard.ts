import { Injectable, ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerException } from '@nestjs/throttler';
import { Request } from 'express';

interface AuthenticatedRequest extends Request {
  user?: { tenantId?: string; sub?: string };
  tenantId?: string;
}

/**
 * Extends the default ThrottlerGuard to key rate-limit buckets on
 * `tenantId` (from JWT payload or tenant middleware) rather than IP.
 *
 * This prevents a single IP acting as an API gateway for many tenants
 * from being unfairly throttled, while also preventing a runaway tenant
 * from consuming the shared IP bucket.
 *
 * Fallback to IP is retained for unauthenticated routes.
 */
@Injectable()
export class TenantThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: AuthenticatedRequest): Promise<string> {
    const tenantId: string | undefined =
      req['tenantId'] ?? req.user?.tenantId;

    if (tenantId) {
      // Scope bucket to tenant + user so one user cannot exhaust tenant quota
      const userId = req.user?.sub ?? 'anon';
      return `throttle:${tenantId}:${userId}`;
    }

    // Unauthenticated route (auth, health) — fall back to IP
    return req.ip ?? 'unknown';
  }

  protected throwThrottlingException(): Promise<void> {
    throw new ThrottlerException('Too many requests — please slow down');
  }
}
