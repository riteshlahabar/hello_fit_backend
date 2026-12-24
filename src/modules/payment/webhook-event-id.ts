import { createHash } from 'node:crypto';

/** `webhook_events.event_id` is VarChar(160). */
const MAX_LENGTH = 160;

/**
 * The id one webhook delivery is remembered by.
 *
 * Razorpay sends it in `x-razorpay-event-id`: the same on every retry of an
 * event, different for every event. Without the header the id is built from
 * the payment **and the event type** — `payment.authorized` and
 * `payment.captured` carry the same payment id, and keyed on that alone the
 * capture was dropped as a repeat of the authorisation.
 */
export function webhookEventId(
  header: string | undefined,
  event: {
    id?: string;
    event?: string;
    payload?: { payment?: { entity?: Record<string, unknown> } };
  },
  rawBody: string,
): string {
  const given = header?.trim();
  if (given) return fit(given);

  const entityId = event.payload?.payment?.entity?.id;
  const subject =
    event.id ??
    (typeof entityId === 'string' ? entityId : undefined) ??
    `body-${sha256(rawBody)}`;

  return fit(`${event.event ?? 'unknown'}:${subject}`);
}

const sha256 = (text: string): string =>
  createHash('sha256').update(text).digest('hex');

/** Too long is hashed, not cut: two long ids must not become the same one. */
const fit = (id: string): string =>
  id.length <= MAX_LENGTH ? id : `sha256-${sha256(id)}`;
