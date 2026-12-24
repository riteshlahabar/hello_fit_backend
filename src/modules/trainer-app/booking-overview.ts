import {
  countSessions,
  isSessionLeft,
  type SessionCounts,
} from '../booking/session-counts';
import { nextSession } from './session-order';
import {
  BOOKING_BUCKETS,
  bucketOf,
  slotOf,
  statusLabelOf,
  type BookingBucket,
} from './trainer-view';

/** The little of a session the whole-booking figures need. */
export interface OverviewSession {
  bookingId: string;
  status: string;
  sessionDate: Date;
  fromMinute: number;
  toMinute: number;
  durationMin: number;
}

/**
 * What a page-30 card says about the **whole** booking (client, 24-12-2026):
 * every session this trainer has on it, whichever tab is open. The card's
 * own `sessions` stay the ones the tab matched.
 */
export interface BookingOverview {
  sessionCounts: SessionCounts;
  /** The pill and date: the next session left, else the last one delivered. */
  overall: {
    bucket: BookingBucket;
    statusLabel: string;
    slot: ReturnType<typeof slotOf>;
  };
}

export function bookingOverviews(
  sessions: OverviewSession[],
  today: Date,
): Map<string, BookingOverview> {
  return new Map(
    [...groupByBooking(sessions)].map(([id, rows]) => [id, overviewOf(rows, today)]),
  );
}

function groupByBooking<T extends { bookingId: string }>(
  rows: ReadonlyArray<T>,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();

  for (const row of rows) {
    const group = groups.get(row.bookingId);
    if (group) group.push(row);
    else groups.set(row.bookingId, [row]);
  }

  return groups;
}

/** `rows` is one booking's sessions, never empty. */
function overviewOf(rows: OverviewSession[], today: Date): BookingOverview {
  const left = rows.filter((row) => isSessionLeft(row.status));
  const done = rows.filter((row) => row.status === 'COMPLETED');
  // A finished session never speaks for a booking with sessions left, nor a
  // cancelled one for a booking that was delivered.
  const speaking = left.length > 0 ? left : done.length > 0 ? done : rows;
  const next = nextSession(speaking, today);

  return {
    sessionCounts: countSessions(rows),
    overall: {
      bucket: bucketOf(next.status),
      statusLabel: statusLabelOf(next.status),
      slot: slotOf(next),
    },
  };
}

/**
 * How many **bookings** each page-30 tab lists, so the tiles above the list
 * agree with the cards in it. Same keys as `summariseBuckets`, which counts
 * sessions and stays as it is for the apps already installed.
 */
export function countTabs(
  sessions: ReadonlyArray<{ bookingId: string; status: string }>,
) {
  const bookings = [...groupByBooking(sessions).values()];
  const holding = (bucket: BookingBucket) =>
    bookings.filter((rows) =>
      rows.some((row) =>
        (BOOKING_BUCKETS[bucket] as readonly string[]).includes(row.status),
      ),
    ).length;
  const confirmed = holding('confirmed');

  return {
    total: bookings.length,
    pending: holding('pending'),
    confirmed,
    upcoming: confirmed,
    completed: bookings.filter((rows) => countSessions(rows).fullyCompleted)
      .length,
    cancelled: holding('cancelled'),
  };
}
