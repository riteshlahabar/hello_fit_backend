import { formatClock } from '../../common/dates/clock';
import type { SchedulingPolicy } from '../settings/settings.defaults';

/**
 * A typo'd year — `07-12-2206` — would otherwise save a range that never
 * expires and that nothing sweeps up. Two years is past any real schedule.
 */
export const MAX_RANGE_DAYS = 730;

/**
 * One save writes `weekdays x slots` rows, so 7 x 12 = 84 is the most a
 * single press may insert. The design's `+ Add slot` has no limit of its own
 * and an unbounded list is a free row-multiplier.
 */
export const MAX_SLOTS_PER_RANGE = 12;

/**
 * What page 67 is allowed to save, as the screen needs to state it.
 *
 * Sent on the month read so the trainer app validates against **this**
 * server's policy instead of a second copy of it: the window and the step are
 * `app_settings`-overridable, and a hard-coded mirror in Flutter would be a
 * policy value living outside `settings.defaults.ts` — which the project
 * forbids. The clock strings ride along so the screen's refusal reads the same
 * as the API's.
 */
export interface RangeLimits {
  openMinute: number;
  closeMinute: number;
  /** `05:00 AM` — the same `formatClock` the refusal message uses. */
  openTime: string;
  closeTime: string;
  stepMinutes: number;
  maxSlots: number;
  maxRangeDays: number;
  /** The break between sessions: least, most, and what applies until set. */
  minSessionGapMin: number;
  maxSessionGapMin: number;
  defaultSessionGapMin: number;
}

export function rangeLimits(policy: SchedulingPolicy): RangeLimits {
  return {
    openMinute: policy.instituteOpenMinute,
    closeMinute: policy.instituteCloseMinute,
    openTime: formatClock(policy.instituteOpenMinute),
    closeTime: formatClock(policy.instituteCloseMinute),
    stepMinutes: policy.slotGranularityMin,
    maxSlots: MAX_SLOTS_PER_RANGE,
    maxRangeDays: MAX_RANGE_DAYS,
    minSessionGapMin: policy.minSessionGapMin,
    maxSessionGapMin: policy.maxSessionGapMin,
    defaultSessionGapMin: policy.defaultSessionGapMin,
  };
}
