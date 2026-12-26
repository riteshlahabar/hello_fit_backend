import { createHash } from 'node:crypto';

/** `payments.idempotency_key` is VarChar(120). */
const MAX_LENGTH = 120;

/**
 * The key as it is stored: the client's own, under the order it was sent for.
 *
 * The column is unique over every customer, so the bare key of one would block
 * another who sends the same. An order belongs to one payment row.
 */
export function orderIdempotencyKey(orderId: string, key: string): string {
  const scoped = `${orderId}:${key}`;
  if (scoped.length <= MAX_LENGTH) return scoped;
  return `sha256-${createHash('sha256').update(scoped).digest('hex')}`;
}
