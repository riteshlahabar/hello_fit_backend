import type { NotificationAudience } from '../../generated/prisma/enums';
import { BOOKING_EVENTS } from './catalogue/booking.events';
import type { ChannelSet, EventDefinition } from './catalogue/event-definition';
import { GROWTH_EVENTS } from './catalogue/growth.events';
import { MONEY_EVENTS } from './catalogue/money.events';
import { REVIEW_EVENTS } from './catalogue/review.events';
import { SESSION_EVENTS } from './catalogue/session.events';
import { TRAINER_EVENTS } from './catalogue/trainer.events';

export type { ChannelSet, EventDefinition } from './catalogue/event-definition';

/**
 * The spec's chapter-9 notification matrix, as data.
 *
 * Every row of that table becomes one entry here: which audiences hear about an
 * event, and on which channels. Domain code calls
 * `notifications.emit('booking.confirmed', …)` and this decides the fan-out —
 * so adding SMS to an event is a one-line change in one file, and the matrix
 * can be diffed against the spec rather than hunted for across modules.
 *
 * Deliberately a constant and not a database table. The *copy* is
 * admin-editable (`NotificationTemplate`); the *routing* is a product decision
 * the spec fixes, and letting ops silently stop sending "teacher assigned" is
 * not a feature anyone asked for.
 */

/**
 * Keys are `domain.event`, past tense. **Never rename one** — templates,
 * preferences and outbox history all reference the string.
 */
export const NOTIFICATION_EVENTS = {
  // --------------------------------------------------------------- auth
  // OTP is sent synchronously by the auth module (the user is waiting on it),
  // so it is not routed through the outbox. Listed for completeness.

  ...BOOKING_EVENTS,
  ...SESSION_EVENTS,
  ...MONEY_EVENTS,
  ...REVIEW_EVENTS,
  ...TRAINER_EVENTS,
  ...GROWTH_EVENTS,
} as const satisfies Record<string, EventDefinition>;

export type NotificationEventKey = keyof typeof NOTIFICATION_EVENTS;

export function eventDefinition(key: string): EventDefinition | undefined {
  return (NOTIFICATION_EVENTS as Record<string, EventDefinition>)[key];
}

/** The channels this audience should receive for this event, or `[]`. */
export function channelsFor(
  key: string,
  audience: NotificationAudience,
): ChannelSet {
  const def = eventDefinition(key);
  if (!def) return [];
  switch (audience) {
    case 'CUSTOMER':
      return def.customer ?? [];
    case 'INSTRUCTOR':
      return def.instructor ?? [];
    case 'ADMIN':
      return def.admin ?? [];
    default:
      return [];
  }
}

/** Only promotional events may be opted out of. */
export function isSuppressible(key: string): boolean {
  return eventDefinition(key)?.promotional === true;
}

export function pushPriority(key: string): 'normal' | 'high' {
  return eventDefinition(key)?.priority ?? 'normal';
}

export const ALL_EVENT_KEYS = Object.keys(
  NOTIFICATION_EVENTS,
) as NotificationEventKey[];

/**
 * The catalogue, widened to `EventDefinition`.
 *
 * `as const satisfies` keeps each literal narrow, which is what makes the keys
 * and channel tuples precise — but it also means a field absent from one entry
 * does not exist on the union, so `def.promotional` fails to type-check when
 * iterating. This widens once, here, rather than casting at every call site.
 */
export function listEventDefinitions(): Array<
  { eventKey: string } & EventDefinition
> {
  return Object.entries(NOTIFICATION_EVENTS as Record<string, EventDefinition>)
    .map(([eventKey, def]) => ({ eventKey, ...def }));
}

/** `*` in a preference row means "every event on this channel". */
export const ALL_EVENTS_SENTINEL = '*';
