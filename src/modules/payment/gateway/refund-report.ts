import type { WebhookEvent } from '../webhook-event-id';

/** What a gateway webhook says became of a refund. */
export interface RefundReport {
  gatewayRefundId: string;
  gatewayPaymentId: string;
  isDone: boolean;
}

/**
 * Null for anything but a refund that reached its end. `refund.created` and
 * `refund.speed_changed` are not needed: the end has an event of its own.
 * https://razorpay.com/docs/webhooks/payloads/refunds/
 */
export function refundReport({
  event,
  payload,
}: WebhookEvent): RefundReport | null {
  if (event !== 'refund.processed' && event !== 'refund.failed') return null;

  const { id, payment_id: paymentId, status } = payload?.refund?.entity ?? {};
  if (typeof id !== 'string' || typeof paymentId !== 'string') return null;
  if (event !== `refund.${String(status)}`) return null;

  return {
    gatewayRefundId: id,
    gatewayPaymentId: paymentId,
    isDone: event === 'refund.processed',
  };
}
