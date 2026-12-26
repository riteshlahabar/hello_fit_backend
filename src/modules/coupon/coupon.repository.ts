import { Injectable } from '@nestjs/common';
import { addOrRestore } from '../../prisma/add-or-restore';
import { PrismaService } from '../../prisma/prisma.service';
import { PAID_AFTER_CANCEL } from '../booking/late-payment';
import { PAID_STATUSES } from '../booking/paid-status';
import type { Prisma } from '../../generated/prisma/client';

export interface PageFilter {
  skip: number;
  take: number;
}

export interface CouponListFilter extends PageFilter {
  q?: string;
  /** undefined means "either" — the `all` filter. */
  isActive?: boolean;
  /** Validity window test, evaluated against this calendar day. */
  validity?: 'valid' | 'upcoming' | 'expired';
  today: Date;
}

/**
 * Prisma access for coupons. Queries only — every rule lives in
 * CouponService.
 *
 * Soft delete is the house style here as on the masters: a booking priced
 * against `DIWALI25` still points at that row, and a hard delete would take
 * the reason for its discount with it.
 */
@Injectable()
export class CouponRepository {
  constructor(private readonly prisma: PrismaService) {}

  private whereOf(filter: CouponListFilter): Prisma.CouponWhereInput {
    const { q, isActive, validity, today } = filter;

    return {
      deletedAt: null,
      ...(isActive === undefined ? {} : { isActive }),
      ...(q ? { code: { contains: q, mode: 'insensitive' as const } } : {}),
      // Both bounds are inclusive calendar days, so "valid today" is
      // validFrom <= today <= validTo.
      ...(validity === 'valid'
        ? { validFrom: { lte: today }, validTo: { gte: today } }
        : {}),
      ...(validity === 'upcoming' ? { validFrom: { gt: today } } : {}),
      ...(validity === 'expired' ? { validTo: { lt: today } } : {}),
    };
  }

  async list(filter: CouponListFilter) {
    const where = this.whereOf(filter);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.coupon.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: filter.skip,
        take: filter.take,
      }),
      this.prisma.coupon.count({ where }),
    ]);

    return { rows, total };
  }

  find(id: string) {
    return this.prisma.coupon.findFirst({ where: { id, deletedAt: null } });
  }

  findByCode(code: string) {
    return this.prisma.coupon.findFirst({
      where: { code, deletedAt: null },
    });
  }

  /** Whether a retired coupon still holds this code in the unique index. */
  async isRetiredCode(code: string): Promise<boolean> {
    const held = await this.prisma.coupon.findUnique({ where: { code } });
    return Boolean(held?.deletedAt);
  }

  /**
   * Adds a coupon, or brings back the retired one with the same code. It is
   * the same row, so `usedCount` and the bookings behind the per-customer
   * limit stay as they were. Null when a live coupon has the code.
   */
  add(code: string, values: Omit<Prisma.CouponCreateInput, 'code'>) {
    return addOrRestore(this.prisma, `coupon:${code}`, {
      find: (tx) => tx.coupon.findUnique({ where: { code } }),
      restore: (tx, id) =>
        tx.coupon.update({
          where: { id },
          data: { ...values, deletedAt: null },
        }),
      create: (tx) => tx.coupon.create({ data: { code, ...values } }),
    });
  }

  update(id: string, data: Prisma.CouponUpdateInput) {
    return this.prisma.coupon.update({ where: { id }, data });
  }

  softDelete(id: string) {
    return this.prisma.coupon.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
  }

  /**
   * How many times this customer has already redeemed this coupon. Counts
   * bookings rather than a separate ledger: `Booking.couponId` is set in the
   * same transaction that increments `usedCount`. Soft-deleted bookings are
   * excluded.
   *
   * So is a booking whose use was given back: `usedCount` goes down when an
   * admin cancels every session of a booking never paid for
   * (`AdminCancelService`, CouponService.release). Such a booking stays unpaid
   * with all its sessions `CANCELLED_BY_ADMIN`. A hold that ran out leaves the
   * same sessions but is `FAILED`, and gives nothing back; nor does a
   * customer's own cancel. Money that still came for the cancelled booking and
   * went straight back does not use the coupon again.
   */
  countRedemptionsBy(couponId: string, customerId: string) {
    return this.prisma.booking.count({
      where: {
        couponId,
        customerId,
        deletedAt: null,
        NOT: {
          sessions: { every: { status: 'CANCELLED_BY_ADMIN' } },
          OR: [
            { paymentStatus: { notIn: [...PAID_STATUSES, 'FAILED'] } },
            { refunds: { some: { slabApplied: PAID_AFTER_CANCEL } } },
          ],
        },
      },
    });
  }
}
