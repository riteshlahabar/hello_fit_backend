const MINUTE = 60_000;

/** The minute `now` is in. Ticks a few milliseconds apart are one moment. */
export function minuteOf(now: Date): Date {
  return new Date(Math.floor(now.getTime() / MINUTE) * MINUTE);
}

/**
 * Whether a trainer is due a push about their open sessions: at once when one
 * of them was never in a push, else `everyMin` after the last push.
 *
 * `lastSent` holds one entry per open session, null for one never sent. Only
 * the last push counts, so ticks missed while the server was down are not
 * made up for afterwards.
 */
export function isReminderDue(
  lastSent: ReadonlyArray<Date | null>,
  now: Date,
  everyMin: number,
): boolean {
  if (lastSent.length === 0) return false;

  const sent = lastSent.filter((at): at is Date => at !== null);
  if (sent.length < lastSent.length) return true;

  const latest = Math.max(...sent.map((at) => at.getTime()));
  return minuteOf(now).getTime() - latest >= Math.max(1, everyMin) * MINUTE;
}

/** ` and 2 more sessions` — one push speaks for all of a trainer's. */
export function moreOpenLabel(others: number): string {
  if (others <= 0) return '';
  return ` and ${others} more session${others === 1 ? '' : 's'}`;
}
