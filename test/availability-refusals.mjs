/**
 * Every way a page-67 save is refused, split out of
 * `smoke-trainer-availability.mjs` to keep both files under 200 lines.
 *
 * One function rather than a list of payloads: each refusal is a sentence
 * about the rule it proves, and a bare array of bodies loses that.
 */

/**
 * @param s      the harness
 * @param as     `(method, path, body, expect)` bound to the instructor token
 * @param paths  `{ ranges, month }`
 * @param dates  `{ ddmmyyyy, weekdaysFromTomorrow }` helpers from the suite
 */
export async function assertRefusals(s, as, paths, dates) {
  const { ddmmyyyy } = dates;
  const bad = (body) => as('POST', paths.ranges, body, 400);

  const base = {
    fromDate: ddmmyyyy(1),
    toDate: ddmmyyyy(7),
    weekdays: [1],
    slots: [{ startMinute: 540, endMinute: 720 }],
  };

  s.section('slot rules');
  // End at or before the start.
  await bad({ ...base, slots: [{ startMinute: 720, endMinute: 540 }] });
  await bad({ ...base, slots: [{ startMinute: 540, endMinute: 540 }] });
  // 09:05 is not on a 30-minute step.
  await bad({ ...base, slots: [{ startMinute: 545, endMinute: 720 }] });
  // 02:00-04:00 is outside the 05:00-22:00 institute window.
  await bad({ ...base, slots: [{ startMinute: 120, endMinute: 240 }] });
  // Two slots in ONE save covering the same minutes.
  await bad({
    ...base,
    slots: [
      { startMinute: 540, endMinute: 720 },
      { startMinute: 660, endMinute: 840 },
    ],
  });
  await bad({ ...base, slots: [] });

  s.section('date rules');
  await bad({ ...base, fromDate: ddmmyyyy(7), toDate: ddmmyyyy(1) });
  await bad({ ...base, fromDate: ddmmyyyy(-3), toDate: ddmmyyyy(7) });
  // A typo'd year: over the 730-day guard.
  await bad({ ...base, toDate: '07-12-2206' });
  await bad({ ...base, fromDate: '2026-13-45' });

  s.section('weekday rules');
  await bad({ ...base, weekdays: [] });
  await bad({ ...base, weekdays: [9] });
  await bad({ ...base, weekdays: [1, 1] });
  // A weekday that never falls inside a one-day range.
  await bad({
    ...base,
    fromDate: ddmmyyyy(1),
    toDate: ddmmyyyy(1),
    weekdays: [(new Date().getDay() + 3) % 7],
  });

  s.section('month parameter');
  await as('GET', `${paths.month}?month=13-2026`, undefined, 400);
  await as('GET', `${paths.month}?month=2026-12`, undefined, 400);
}
