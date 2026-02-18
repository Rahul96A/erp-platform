import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, tap } from 'rxjs';
import { Request } from 'express';
import { AUDIT_KEY, AuditMeta } from '../decorators/audit.decorator';
import { AuditService } from '../../modules/audit/audit.service';

interface JwtUser {
  sub: string;
  email: string;
  tenantId: string;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<AuditMeta | undefined>(AUDIT_KEY, context.getHandler());
    if (!meta) return next.handle();

    const req = context.switchToHttp().getRequest<Request & { user?: JwtUser; tenantId?: string }>();
    const { action, resource } = meta;

    return next.handle().pipe(
      tap((responseBody: unknown) => {
        // Extract resourceId from the response body (assumes { id: string } at top level or nested in data)
        const body = responseBody as Record<string, unknown> | null;
        const resourceId: string =
          (body?.['id'] as string | undefined) ??
          ((body?.['data'] as Record<string, unknown> | undefined)?.['id'] as string | undefined) ??
          (req.params?.['id'] as string | undefined) ??
          'unknown';

        const tenantId: string = req['tenantId'] ?? req.user?.tenantId ?? '';
        const actor = req.user;

        // Intentionally fire-and-forget; AuditService.log() never throws
        void this.auditService.log({
          tenantId,
          actorId: actor?.sub,
          actorEmail: actor?.email,
          action,
          resource,
          resourceId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
        });
      }),
    );
  }
}
