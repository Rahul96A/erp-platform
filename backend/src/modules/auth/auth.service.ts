import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  Logger,
  Inject,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import Redis from 'ioredis';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { UserRole } from '@prisma/client';
import { REDIS_CLIENT } from '../../common/redis/redis.provider';

/** Maximum failed login attempts before the account is temporarily locked. */
const MAX_FAILED_ATTEMPTS = 5;
/** Lock duration in seconds (15 minutes). */
const LOCKOUT_TTL_SECONDS = 15 * 60;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse extends AuthTokens {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: UserRole;
    tenantId: string;
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly SALT_ROUNDS = 12;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const existingTenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.tenantSlug },
    });

    if (existingTenant) {
      throw new ConflictException('Tenant slug already taken');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.SALT_ROUNDS);

    const tenant = await this.prisma.tenant.create({
      data: {
        name: dto.tenantName,
        slug: dto.tenantSlug,
        subscription: {
          create: {
            plan: 'BASIC',
            status: 'TRIALING',
          },
        },
        users: {
          create: {
            email: dto.email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            role: 'ADMIN',
          },
        },
      },
      include: { users: true },
    });

    const user = tenant.users[0];
    if (!user) throw new Error('User creation failed');

    const tokens = await this.generateTokens(user.id, user.email, tenant.id, user.role);
    await this.storeRefreshToken(user.id, tokens.refreshToken);

    // Fire-and-forget — never block registration on email
    this.mail
      .sendWelcome({
        to: user.email,
        firstName: user.firstName,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
      })
      .catch(() => undefined);

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        tenantId: tenant.id,
      },
    };
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const lockKey = `auth:lockout:${dto.tenantSlug}:${dto.email.toLowerCase()}`;

    // ── Account lockout check ──────────────────────────────────────────────
    // Always check BEFORE loading the user — avoids the DB round-trip and
    // also prevents timing-attack username enumeration via lockout state.
    const failCount = await this.redis.get(lockKey);
    if (failCount && parseInt(failCount, 10) >= MAX_FAILED_ATTEMPTS) {
      const ttl = await this.redis.ttl(lockKey);
      this.logger.warn(
        `Account locked: ${dto.email} on tenant ${dto.tenantSlug} ` +
          `(${parseInt(failCount, 10)} failures, resets in ${ttl}s)`,
      );
      throw new UnauthorizedException(
        `Too many failed login attempts. Account locked for ${Math.ceil(ttl / 60)} minutes.`,
      );
    }
    // ─────────────────────────────────────────────────────────────────────────

    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.tenantSlug, deletedAt: null },
    });

    if (!tenant) {
      // Increment counter even for unknown tenants to prevent enumeration
      await this.incrementFailCount(lockKey);
      throw new UnauthorizedException('Invalid credentials');
    }

    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, tenantId: tenant.id, deletedAt: null, isActive: true },
    });

    if (!user) {
      await this.incrementFailCount(lockKey);
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await this.incrementFailCount(lockKey);
      const newCount = parseInt((await this.redis.get(lockKey)) ?? '1', 10);
      const remaining = MAX_FAILED_ATTEMPTS - newCount;
      this.logger.warn(
        `Failed login for ${dto.email} on tenant ${dto.tenantSlug} ` +
          `(attempt ${newCount}/${MAX_FAILED_ATTEMPTS})`,
      );
      if (remaining <= 0) {
        throw new UnauthorizedException(
          `Too many failed login attempts. Account locked for ${LOCKOUT_TTL_SECONDS / 60} minutes.`,
        );
      }
      throw new UnauthorizedException(
        `Invalid credentials. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      );
    }

    // ── Successful login: clear the failure counter ───────────────────────
    await this.redis.del(lockKey);

    const tokens = await this.generateTokens(user.id, user.email, tenant.id, user.role);
    await this.storeRefreshToken(user.id, tokens.refreshToken);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        tenantId: tenant.id,
      },
    };
  }

  async refresh(userId: string, tenantId: string, rawRefreshToken: string): Promise<AuthTokens> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId, deletedAt: null, isActive: true },
    });

    if (!user) {
      throw new UnauthorizedException('Access denied');
    }

    // ── Reuse detection ───────────────────────────────────────────────────────
    // If refreshTokenHash is null, this refresh token was already rotated.
    // A second use means the old token was stolen — invalidate all sessions.
    if (!user.refreshTokenHash) {
      this.logger.warn(`Refresh token reuse detected for user ${userId} — invalidating all sessions`);
      // refreshTokenHash is already null, so all existing refresh tokens are invalid.
      throw new UnauthorizedException('Refresh token reuse detected. Please log in again.');
    }

    const tokenValid = await bcrypt.compare(rawRefreshToken, user.refreshTokenHash);
    if (!tokenValid) {
      // Potential theft attempt — wipe the stored hash to force full re-login
      await this.prisma.user.update({
        where: { id: userId },
        data: { refreshTokenHash: null },
      });
      this.logger.warn(`Invalid refresh token for user ${userId} — session invalidated`);
      throw new UnauthorizedException('Access denied');
    }
    // ─────────────────────────────────────────────────────────────────────────

    // Rotate: nullify old hash BEFORE issuing new tokens (prevents race reuse)
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });

    const tokens = await this.generateTokens(user.id, user.email, tenantId, user.role);
    await this.storeRefreshToken(user.id, tokens.refreshToken);

    return tokens;
  }

  async logout(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
  }

  private async incrementFailCount(lockKey: string): Promise<void> {
    // INCR is atomic; set the TTL only on the first increment so the window
    // starts from the FIRST failed attempt, not each subsequent one.
    const count = await this.redis.incr(lockKey);
    if (count === 1) {
      await this.redis.expire(lockKey, LOCKOUT_TTL_SECONDS);
    }
  }

  private async generateTokens(
    userId: string,
    email: string,
    tenantId: string,
    role: UserRole,
  ): Promise<AuthTokens> {
    const payload: JwtPayload = { sub: userId, email, tenantId, role };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: this.config.get<string>('jwt.accessSecret'),
        expiresIn: this.config.get<string>('jwt.accessExpiresIn', '15m'),
      }),
      this.jwt.signAsync(payload, {
        secret: this.config.get<string>('jwt.refreshSecret'),
        expiresIn: this.config.get<string>('jwt.refreshExpiresIn', '7d'),
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private async storeRefreshToken(userId: string, rawToken: string): Promise<void> {
    const hash = await bcrypt.hash(rawToken, this.SALT_ROUNDS);
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: hash },
    });
  }

  async verifyRefreshToken(token: string): Promise<JwtPayload> {
    try {
      return await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: this.config.get<string>('jwt.refreshSecret'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }
}
