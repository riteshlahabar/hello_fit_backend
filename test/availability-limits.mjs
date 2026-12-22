/**
 * `limits` + `today` on the month read (04-12-2026) — the policy page 67
 * validates a draft against.
 *
 * Lifted out of `smoke-trainer-availability.mjs` when the admin read-back took
 * that suite past 200 lines. One responsibility: *the screen holds no policy
 * of its own.*
 */

/**
 * Asserted off the **pending** trainer's read on purpose: `limits` is sent at
 * any onboarding stage, because a pending trainer's page 67 still draws the
 * form read-only and would otherwise have nothing to draw it from.
 */
export function assertLimits(s, view, today) {
  // The screen validates against *this* server's policy instead of a second
  // copy of it — the window and the step are `app_settings`-overridable, so a
  // hard-coded mirror in Flutter would be policy living outside
  // `settings.defaults.ts`.
  s.check('limits open minute', view?.data?.limits?.openMinute, 300);
  s.check('limits close minute', view?.data?.limits?.closeMinute, 1320);
  s.check('limits open time', view?.data?.limits?.openTime, '05:00 AM');
  s.check('limits step', view?.data?.limits?.stepMinutes, 30);
  s.check('limits max slots', view?.data?.limits?.maxSlots, 12);
  s.check('limits max range days', view?.data?.limits?.maxRangeDays, 730);
  // The break between sessions (22-12-2026): default until the trainer sets one.
  s.check('limits least break', view?.data?.limits?.minSessionGapMin, 0);
  s.check('limits most break', view?.data?.limits?.maxSessionGapMin, 120);
  s.check('limits default break', view?.data?.limits?.defaultSessionGapMin, 15);
  s.check('break in force', view?.data?.sessionGapMin, 15);
  // Today per the server, in IST — a handset clock is not the authority on
  // what day it is here, and the From date is refused in the past against it.
  s.check('today is dd-mm-yyyy', view?.data?.today, today);
}
