import type { PaymentStatus } from '../../generated/prisma/enums';

/**
 * The payment statuses of a booking whose money was taken. A refund moves it
 * along this list and never off it, so "was it paid" is asked here and not by
 * comparing with `PAID`: a booking with one session refunded is still paid,
 * and must never be payable again.
 */
export const PAID_STATUSES: PaymentStatus[] = [
  'PAID',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
];

export const wasPaid = (status: PaymentStatus): boolean =>
  PAID_STATUSES.includes(status);

/**
 * The status as the customer's own app and website are told it.
 *
 * Installed apps and the website offer "Pay now" for anything but `PAID`, so
 * a package with one session refunded would ask for its money again. They are
 * told `PAID`, as before refunds had a status; the refund itself is on
 * `GET app/customer/refunds`.
 */
export const customerPaymentStatus = (status: PaymentStatus): PaymentStatus =>
  wasPaid(status) ? 'PAID' : status;
