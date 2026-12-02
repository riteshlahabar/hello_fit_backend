import type { SchedulingPolicy } from '../settings/settings.defaults';
import type { TimeBand } from './slot.calculator';

/**
 * The bands a teacher is treated as open for on one day.
 *
 * **A teacher with no rule for this weekday is CLOSED** (client, 02-12-2026):
 * *"customer seen according to trainer, now we make by default hardcoded we
 * require trainer wise"*. An empty rule set means the trainer has not
 * published availability, and the customer is told exactly that rather than
 * being offered a window nobody agreed to.
 *
 * History, because this file said the opposite until today. From 21-11-2026 an
 * empty rule set meant open across the institute window — a stopgap, and a
 * necessary one: **nothing in the system wrote `availability_rules`**, so
 * every teacher had an empty rule set, `computeSlots` clipped an empty band
 * list to nothing, and the customer's time grid was empty by construction on
 * all four surfaces. Trainer-app page 67 now writes real ranges, so the
 * stopgap's premise is gone.
 *
 * `scheduling.openWhenNoRules` keeps the old behaviour one `app_settings` row
 * away, for the single reason that it is the only way back if a surface turns
 * out to still depend on it. It defaults **false**.
 *
 * A chosen time is still re-checked against clashes, approved leave and the
 * daily cap (`isSlotStillFree`), then accepted or rejected by the provider
 * (PDF §4.7) — this only decides what is offered in the first place.
 */
export function openBandsFor(
  rules: TimeBand[],
  extraBands: TimeBand[],
  policy: SchedulingPolicy,
): TimeBand[] {
  if (rules.length > 0 || extraBands.length > 0) return rules;

  if (!policy.openWhenNoRules) return [];

  return [
    {
      startMinute: policy.instituteOpenMinute,
      endMinute: policy.instituteCloseMinute,
    },
  ];
}
