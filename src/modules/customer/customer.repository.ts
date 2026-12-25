import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import type { TrustBand, UserStatus } from '../../generated/prisma/enums';

/**
 * Prisma queries for customer profiles and their accounts. No business rules
 * here — those live in the service.
 */
@Injectable()
export class CustomerRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ----------------------------------------------------------------- profile

  /**
   * The profile plus the account identifiers that live on `User` — the
   * website's profile page shows the mobile and email alongside the name, and
   * they are on the other table.
   */
  findProfileByUserId(userId: string) {
    return this.prisma.customerProfile.findFirst({
      where: { userId, deletedAt: null },
      include: { user: { select: { mobile: true, email: true } } },
    });
  }

  /** The email lives on `User`, so changing it is a second write. */
  updateUserEmail(userId: string, email: string | null) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { email },
      select: { mobile: true, email: true },
    });
  }

  /** Is this email already on another account? `User.email` is unique. */
  async emailTaken(userId: string, email: string) {
    const count = await this.prisma.user.count({
      where: { email, id: { not: userId }, deletedAt: null },
    });
    return count > 0;
  }

  findProfileByReferralCode(referralCode: string) {
    return this.prisma.customerProfile.findFirst({
      where: { referralCode, deletedAt: null },
      select: { id: true },
    });
  }

  updateProfile(id: string, data: Prisma.CustomerProfileUpdateInput) {
    return this.prisma.customerProfile.update({ where: { id }, data });
  }

  // ------------------------------------------------------------- admin reads

  /**
   * The admin table's page. `deletedAt` is only relaxed when the switch asks
   * for it, so the default view is the live set.
   *
   * `q` searches the profile's name and the account's mobile and email, which
   * is what a support agent has in front of them when a customer calls.
   */
  async listProfiles(filter: {
    q?: string;
    status?: UserStatus;
    trustBand?: TrustBand;
    isBlocked?: boolean;
    includeDeleted?: boolean;
    skip: number;
    take: number;
  }) {
    const where: Prisma.CustomerProfileWhereInput = {
      ...(filter.includeDeleted ? {} : { deletedAt: null }),
      ...(filter.trustBand && { trustBand: filter.trustBand }),
      ...(filter.isBlocked !== undefined && { isBlocked: filter.isBlocked }),
      ...(filter.status && { user: { status: filter.status } }),
      ...(filter.q && {
        OR: [
          { name: { contains: filter.q, mode: 'insensitive' } },
          { user: { mobile: { contains: filter.q } } },
          { user: { email: { contains: filter.q, mode: 'insensitive' } } },
        ],
      }),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.customerProfile.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
        include: {
          user: {
            select: {
              id: true,
              mobile: true,
              email: true,
              status: true,
              lastLoginAt: true,
            },
          },
          _count: { select: { bookings: true, addresses: true } },
        },
      }),
      this.prisma.customerProfile.count({ where }),
    ]);

    return { rows, total };
  }

  /** Soft-deleted rows included: the table can page to them. */
  findProfileById(id: string) {
    return this.prisma.customerProfile.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            mobile: true,
            email: true,
            status: true,
            language: true,
            lastLoginAt: true,
            suspendedAt: true,
            suspendReason: true,
          },
        },
        referredBy: { select: { id: true, name: true } },
        _count: { select: { bookings: true, referrals: true } },
      },
    });
  }

  walletBalance(customerId: string) {
    return this.prisma.walletAccount.findUnique({
      where: { customerId },
      select: { balance: true, updatedAt: true },
    });
  }

  // ----------------------------------------------------------- admin writes

  /**
   * Account status lives on `User`, not on the profile — suspending a customer
   * is suspending their login, and the same row backs an instructor account
   * when one person is both.
   */
  updateUserStatus(
    userId: string,
    status: UserStatus,
    reason: string,
  ) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        status,
        suspendedAt: status === 'ACTIVE' ? null : new Date(),
        suspendReason: status === 'ACTIVE' ? null : reason,
      },
      select: { id: true, status: true, suspendedAt: true, suspendReason: true },
    });
  }

  /**
   * Ends the app session rather than leaving it to run until the access token
   * expires. Only refresh tokens are revocable — the access token is stateless
   * and lives out its few minutes either way.
   */
  revokeRefreshTokens(userId: string) {
    return this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
