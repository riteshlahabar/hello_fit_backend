import type { SchedulingPolicy } from '../settings/settings.defaults';

/**
 * The break a trainer keeps between two sessions, in minutes (client,
 * 22-12-2026). The one place it is resolved: the slot grid, the open dates,
 * the booking's re-check and the assignment ranking all ask here, so a time
 * offered is never refused for the break and a refused one is never offered.
 *
 * `null` is a trainer who never chose; `0` is one who chose no break.
 */
export function sessionGapOf(
  saved: number | null,
  policy: SchedulingPolicy,
): number {
  return saved ?? policy.defaultSessionGapMin;
}

/** Why this break cannot be saved, in the trainer's own words, or null. */
export function sessionGapError(
  minutes: number,
  policy: SchedulingPolicy,
): string | null {
  const { minSessionGapMin: min, maxSessionGapMin: max } = policy;

  return minutes < min || minutes > max
    ? `Break between sessions must be between ${min} and ${max} minutes`
    : null;
}
