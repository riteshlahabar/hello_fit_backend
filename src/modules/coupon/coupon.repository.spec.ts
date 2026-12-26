import { CouponRepository } from './coupon.repository';
import type { PrismaService } from '../../prisma/prisma.service';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

describe('CouponRepository.countRedemptionsBy', () => {
  it('leaves out only a never-paid booking an admin cancelled whole', async () => {
    const count = jest.fn().mockResolvedValue(0);
    const repo = new CouponRepository({ booking: { count } } as unknown as PrismaService);

    await repo.countRedemptionsBy('coupon-1', 'customer-1');

    expect(count).toHaveBeenCalledWith({
      where: {
        couponId: 'coupon-1',
        customerId: 'customer-1',
        deletedAt: null,
        NOT: {
          // Paid, refunded and expired holds stay used, as in `usedCount`.
          sessions: { every: { status: 'CANCELLED_BY_ADMIN' } },
          OR: [
            { paymentStatus: { notIn: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FAILED'] } },
            // Its money came after the cancel and went back.
            { refunds: { some: { slabApplied: 'PAID_AFTER_CANCEL' } } },
          ],
        },
      },
    });
  });
});
