import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { JwtPayload } from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private static readonly logger = new Logger(JwtStrategy.name);

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const secret = config.get<string>('jwt.accessSecret', '');

    // SECURITY: An empty or missing JWT secret means *any* token would be
    // accepted — crash at startup instead of silently opening an auth bypass.
    if (!secret || secret.trim() === '') {
      JwtStrategy.logger.fatal(
        'JWT_ACCESS_SECRET is not set or is empty. ' +
          'Refusing to start — all requests would bypass authentication.',
      );
      throw new Error(
        'JWT_ACCESS_SECRET must be set to a non-empty value (≥32 chars recommended)',
      );
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, tenantId: payload.tenantId, deletedAt: null, isActive: true },
      select: { id: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found or inactive');
    }

    return payload;
  }
}
