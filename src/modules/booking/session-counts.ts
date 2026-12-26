import type { Prisma } from '../../generated/prisma/client';
import type { SessionStatus } from '../../generated/prisma/enums';

/**
 * How many of a booking's sessions are left, done and lost — the **one**
 * place that decides it (client, 24-12-2026). A package with one finished
 * session read "Completed"; now it reads Pending 4, Completed 2, Total 6, and
 * the booking itself is completed only when no session is left.
 *
 * The admin list, the trainer's cards and both Completed filters read this.
 */
const COMPLETED = 'COMPLETED' satisfies SessionStatus;

/** Cancelled by anyone, or missed by either side. */
const LOST: readonly SessionStatus[] = [
  'CANCELLED_BY_CUSTOMER',
  'CANCELLED_BY_TEACHER',
  'CANCELLED_BY_ADMIN',
  'NO_SHOW_CUSTOMER',
  'NO_SHOW_TEACHER',
];

/** Called off by somebody, before it could take place. */
const CALLED_OFF: readonly SessionStatus[] = [
  'CANCELLED_BY_CUSTOMER',
  'CANCELLED_BY_TEACHER',
  'CANCELLED_BY_ADMIN',
];

const ENDED: readonly SessionStatus[] = [COMPLETED, ...LOST];

export interface SessionCounts {
  /** Every session not completed, cancelled or missed. */
  pending: number;
  completed: number;
  /** Cancelled or missed. */
  cancelled: number;
  /** Always `pending + completed + cancelled`. */
  total: number;
  /** Nothing left, and at least one session was delivered. */
  fullyCompleted: boolean;
}

/** Whether a session is still to be delivered. */
export const isSessionLeft = (status: string): boolean =>
  !(ENDED as readonly string[]).includes(status);

/** Nothing of the booking is left, done or missed: there is nothing to pay for. */
export const isCancelledWhole = (
  sessions: ReadonlyArray<{ status: string }>,
): boolean =>
  sessions.every((s) => (CALLED_OFF as readonly string[]).includes(s.status));

export function countSessions(
  sessions: ReadonlyArray<{ status: string }>,
): SessionCounts {
  const total = sessions.length;
  const pending = sessions.filter((s) => isSessionLeft(s.status)).length;
  const completed = sessions.filter((s) => s.status === COMPLETED).length;

  return {
    pending,
    completed,
    cancelled: total - pending - completed,
    total,
    fullyCompleted: pending === 0 && completed > 0,
  };
}

/**
 * `fullyCompleted` as a query, so a filter pages over the right bookings.
 * `scope` narrows it to some of the sessions — one trainer's, say.
 */
export function fullyCompletedWhere(
  scope: Prisma.BookingSessionWhereInput = {},
): Prisma.BookingWhereInput {
  return {
    sessions: {
      some: { ...scope, status: COMPLETED },
      none: { ...scope, status: { notIn: [...ENDED] } },
    },
  };
}
