import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';
import type { AccessTokenPayload } from '../../common/auth/auth.types';
import { TokenService, type TokenPair } from './token.service';
import { UserStatus } from '../../generated/prisma/enums';
import type { AdminLoginDto } from './dto/auth.dto';

/** The admin role and its permissions, as both sign-in and refresh need them. */
const WITH_PERMISSIONS = {
  role: { include: { rolePermissions: { include: { permission: true } } } },
} as const;

/**
 * Admin panel sign-in — email and password, nothing to do with the app's OTP
 * or Firebase doors. Split out of `AuthService` on 03-12-2026 when the
 * Firebase door pushed that file past 200 lines.
 *
 * It also owns the admin half of the refresh payload, because that rebuild
 * has to produce the *same* claims as a fresh login; keeping the two
 * side by side is what stops them drifting.
 */
@Injectable()
export class AdminLoginService {
  private readonly logger = new Logger(AdminLoginService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  /** 2FA is accepted in the schema but enforced later. */
  async login(dto: AdminLoginDto): Promise<TokenPair> {
    const admin = await this.prisma.adminUser.findFirst({
      where: { email: dto.email, deletedAt: null },
      include: WITH_PERMISSIONS,
    });

    // Compare against a dummy hash when the user is absent so a missing
    // account and a wrong password take the same time to answer.
    const matches = await bcrypt.compare(
      dto.password,
      admin?.passwordHash ?? DUMMY_HASH,
    );

    if (!admin || !matches) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHENTICATED,
        message: 'Incorrect email or password',
      });
    }

    if (admin.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException({
        code: ErrorCode.ACCOUNT_SUSPENDED,
        message: 'This admin account is not active.',
      });
    }

    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    this.logger.log(`Admin login ${admin.id} role=${admin.role.slug}`);

    return this.tokens.issuePair(claims(admin));
  }

  /** The admin branch of a refresh. Throws when the account is gone or off. */
  async payloadFor(subjectId: string): Promise<AccessTokenPayload> {
    const admin = await this.prisma.adminUser.findFirst({
      where: { id: subjectId, deletedAt: null },
      include: WITH_PERMISSIONS,
    });

    if (!admin || admin.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHENTICATED,
        message: 'Account is no longer active',
      });
    }

    return claims(admin);
  }
}

type AdminWithRole = {
  id: string;
  name: string;
  branchId: string | null;
  role: {
    slug: string;
    name: string;
    rolePermissions: { permission: { module: string; action: string } }[];
  };
};

function claims(admin: AdminWithRole): AccessTokenPayload {
  return {
    sub: admin.id,
    aud: 'admin',
    roles: [],
    role: admin.role.slug,
    name: admin.name,
    roleName: admin.role.name,
    perms: admin.role.rolePermissions.map(
      (rp) => `${rp.permission.module}:${rp.permission.action}`,
    ),
    branchId: admin.branchId,
  };
}

/** A real bcrypt hash of a random value, used only for timing equalisation. */
const DUMMY_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
