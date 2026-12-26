import { RefundRefused, type GatewayRefund } from './payment-gateway';
import { fromPaise, toPaise } from './razorpay-money';
import { RazorpayError, type RazorpayClient } from './razorpay.client';

const TIMEOUT_MS = 30_000;
const PAGE = 100;

/**
 * Refusals the refund page says can never succeed as sent. Razorpay gives no
 * code for them, only the text. One that is not here is just tried again.
 * https://razorpay.com/docs/api/refunds/create-normal/
 */
const NEVER = [
  /is not a valid id/i,
  /greater than (the )?amount captured/i,
  /amount must be at least/i,
  /amount must be an integer/i,
  /amount cannot be blank/i,
  /fully refunded already/i,
  /refund has already been processed/i,
  /payment status should be captured/i,
  /refund is currently not supported for this payment method/i,
];

/** Answers that do not tell whether an earlier request made the refund. */
const UNCLEAR = [
  /duplicate receipt/i,
  /another payment operation is in progress/i,
];

/**
 * Three things keep one refund from being made twice: the idempotency key, the
 * `receipt`, which Razorpay takes once per payment, and `findRefund`.
 * https://razorpay.com/docs/api/refunds/normal-refunds-idempotent
 */
export async function sendRefund(
  client: RazorpayClient,
  input: {
    paymentId: string;
    amount: number;
    refundId: string;
    idempotencyKey: string;
  },
): Promise<GatewayRefund> {
  try {
    const body = await client.request(
      'POST',
      `/payments/${input.paymentId}/refund`,
      {
        amount: toPaise(input.amount),
        notes: { refundId: input.refundId },
        receipt: input.refundId,
      },
      {
        headers: { 'X-Refund-Idempotency': input.idempotencyKey },
        timeoutMs: TIMEOUT_MS,
      },
    );
    return toRefund(body);
  } catch (error) {
    throw refusalOf(error) ?? error;
  }
}

/**
 * Among the payment's refunds, the one with our id in its notes.
 * https://razorpay.com/docs/api/refunds/fetch-multiple-refund-payment/
 */
export async function findRefund(
  client: RazorpayClient,
  input: { paymentId: string; refundId: string },
): Promise<GatewayRefund | null> {
  let failed: GatewayRefund | null = null;

  for (let skip = 0; ; skip += PAGE) {
    const { items } = await client.request(
      'GET',
      `/payments/${input.paymentId}/refunds?count=${PAGE}&skip=${skip}`,
      undefined,
      { timeoutMs: TIMEOUT_MS },
    );
    // Never read a strange answer as "there is none".
    if (!Array.isArray(items)) throw new Error('No refund list from Razorpay');

    for (const item of items as Record<string, unknown>[]) {
      const notes = item.notes as { refundId?: unknown } | null | undefined;
      if (notes?.refundId !== input.refundId) continue;
      const refund = toRefund(item);
      if (refund.status !== 'FAILED') return refund;
      failed = refund;
    }
    if (items.length < PAGE) return failed;
  }
}

/** Null when the request may have been carried out all the same. */
export function refusalOf(error: unknown): RefundRefused | null {
  if (!(error instanceof RazorpayError)) return null;
  const { httpStatus, message } = error;
  // 409: the same key is still being worked on.
  if (httpStatus >= 500 || httpStatus === 408 || httpStatus === 409) return null;
  if (UNCLEAR.some((text) => text.test(message))) return null;
  return new RefundRefused(
    message,
    NEVER.some((text) => text.test(message)),
  );
}

function toRefund(body: Record<string, unknown>): GatewayRefund {
  if (typeof body.id !== 'string') throw new Error('No refund id from Razorpay');
  return {
    refundId: body.id,
    amount: fromPaise(body.amount as number),
    status:
      body.status === 'processed'
        ? 'PROCESSED'
        : body.status === 'failed'
          ? 'FAILED'
          : 'PENDING',
  };
}
