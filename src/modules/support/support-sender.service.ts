import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import type { AccessTokenPayload } from '../../common/auth/auth.types';
import { ErrorCode } from '../../common/errors/error-codes';
import type { EnvVars } from '../../config/env.validation';

/**
 * Who is writing. The route is public, so `JwtAuthGuard` lets it through
 * without reading the token; this reads it when a booking has to be checked.
 */
@Injectable()
export class SupportSenderService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  /**
   * `User.id` of the signed-in customer, or null for a visitor. A token that
   * is expired or not a customer's is refused rather than read as "visitor":
   * the website renews it and sends again.
   */
  async customerUserId(authorization?: string): Promise<string | null> {
    if (!authorization) return null;
    const [scheme, token] = authorization.split(' ');
    if (scheme.toLowerCase() !== 'bearer' || !token) return null;

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      });
    } catch (error) {
      throw new UnauthorizedException(
        error instanceof TokenExpiredError
          ? { code: ErrorCode.TOKEN_EXPIRED, message: 'Access token expired' }
          : { code: ErrorCode.TOKEN_INVALID, message: 'Invalid access token' },
      );
    }

    if (payload.aud !== 'app') {
      throw new UnauthorizedException({
        code: ErrorCode.TOKEN_INVALID,
        message: 'Token is not valid for this endpoint',
      });
    }
    return payload.sub;
  }
}
