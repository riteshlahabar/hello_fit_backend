import type { Prisma } from '../../generated/prisma/client';

/** Why the booking and its sessions ended, when nobody paid in time. */
export const HOLD_RAN_OUT = 'Payment not completed within the hold window';

/**
 * `Refund.slabApplied` of money that came too late to book anything, all of
 * it sent back. No policy slab: these are the reasons, shown to the customer
 * as "Paid after hold" and "Paid after cancel".
 */
export const PAID_AFTER_HOLD = 'PAID_AFTER_HOLD';
/** An admin or the customer had cancelled the booking before the money came. */
export const PAID_AFTER_CANCEL = 'PAID_AFTER_CANCEL';

/** The refund of a payment that never became a booking. One per payment. */
export const LATE_REFUND = {
  slabApplied: { in: [PAID_AFTER_HOLD, PAID_AFTER_CANCEL] },
} satisfies Prisma.RefundWhereInput;

/** For a booking's `select`: whether it has such a refund. */
export const ITS_LATE_REFUND = {
  where: LATE_REFUND,
  select: { slabApplied: true },
  take: 1,
} as const;
