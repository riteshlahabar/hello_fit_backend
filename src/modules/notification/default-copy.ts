import { BOOKING_COPY } from './catalogue/booking.copy';
import type { CopyByEvent } from './catalogue/copy';
import { GROWTH_COPY } from './catalogue/growth.copy';
import { MONEY_COPY } from './catalogue/money.copy';
import { REVIEW_COPY } from './catalogue/review.copy';
import { SESSION_COPY } from './catalogue/session.copy';
import { TRAINER_COPY } from './catalogue/trainer.copy';

export type { Copy } from './catalogue/copy';

/**
 * Built-in English copy for every event in the matrix.
 *
 * Why this exists rather than seeding `NotificationTemplate` rows: a template
 * row is *ops-owned data* that can be edited or deactivated, and a notification
 * silently not sending because someone deleted a row is a bad failure mode. So
 * the database holds overrides and this holds the floor — an event always has
 * something to say, and ops editing copy is a deliberate improvement on a
 * working default rather than a prerequisite for shipping.
 *
 * One entry per (event, audience), not per channel. SMS has a tighter budget
 * than push, but writing the same sentence three times invites them to drift;
 * these are kept short enough to work as a text message and the admin template
 * editor is where channel-specific copy belongs.
 *
 * Placeholders must come from the matching event's `variables` list in
 * `events.ts` — the unit tests check exactly that.
 */
export const DEFAULT_COPY: CopyByEvent = {
  ...BOOKING_COPY,
  ...SESSION_COPY,
  ...MONEY_COPY,
  ...REVIEW_COPY,
  ...TRAINER_COPY,
  ...GROWTH_COPY,
};
