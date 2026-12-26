import type { GatewayPaymentDetails } from './payment-gateway';

export const WRONG_SIGNATURE = 'Payment signature verification failed';
export const OTHER_ORDER = 'Payment does not belong to this order';

/** The answer for a reported payment that is not proven to be this order's. */
export const refused = (
  input: { orderId: string; paymentId: string },
  refusal: string,
): GatewayPaymentDetails => ({
  paymentId: input.paymentId,
  orderId: input.orderId,
  amount: 0,
  status: 'FAILED',
  refusal,
  raw: { refusal, reportedPaymentId: input.paymentId.slice(0, 120) },
});
