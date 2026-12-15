import { bucketOf } from './trainer-view';

/**
 * Date order on every trainer screen (client, 15-12-2026): **earliest first**.
 * The lists ran newest first, so a 24-session package opened on its last day
 * in January instead of the session the trainer teaches next.
 */
export interface DatedSession {
  sessionDate: Date;
  fromMinute: number;
  status: string;
}

export const byDate = (a: DatedSession, b: DatedSession): number =>
  a.sessionDate.getTime() - b.sessionDate.getTime() ||
  a.fromMinute - b.fromMinute;

/** Not delivered, not cancelled, and today or later. */
export const isAhead = (row: DatedSession, today: Date): boolean =>
  isOpen(row) && row.sessionDate.getTime() >= today.getTime();

const isOpen = (row: DatedSession): boolean =>
  ['pending', 'confirmed'].includes(bucketOf(row.status));

/**
 * The session a booking's card speaks for: the next one; with none ahead, the
 * last one still open; with none open, the last one. `rows` is never empty.
 */
export function nextSession<T extends DatedSession>(rows: T[], today: Date): T {
  const sorted = [...rows].sort(byDate);
  return (
    sorted.find((row) => isAhead(row, today)) ??
    sorted.filter(isOpen).at(-1) ??
    sorted[sorted.length - 1]
  );
}

/** Cards: the soonest next session first, then finished ones, latest first. */
export function byNextSession(today: Date) {
  return (a: DatedSession, b: DatedSession): number => {
    const ahead = isAhead(a, today);
    if (ahead !== isAhead(b, today)) return ahead ? -1 : 1;
    return ahead ? byDate(a, b) : byDate(b, a);
  };
}

/** The `size` sessions closest to today, coming ones first, in date order. */
export function nearestSessions<T extends DatedSession>(
  rows: T[],
  today: Date,
  size: number,
): T[] {
  const sorted = [...rows].sort(byDate);
  const from = today.getTime();
  const coming = sorted
    .filter((row) => row.sessionDate.getTime() >= from)
    .slice(0, size);
  const room = size - coming.length;
  const past = sorted.filter((row) => row.sessionDate.getTime() < from);

  return [...(room > 0 ? past.slice(-room) : []), ...coming];
}
