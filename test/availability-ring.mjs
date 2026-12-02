/**
 * Page 24's profile progress ring (client, 02-12-2026), asserted from the
 * availability suite because this is where its eighth step actually flips.
 *
 * The ring is served on **two** payloads — `GET /app/instructor/dashboard` so
 * Home needs no second call, and `GET /app/instructor/profile` where the
 * checklist already lives — and the whole point of the one shared
 * `profileCompletion` is that they agree. A suite that checked only one would
 * not notice them drifting.
 */

const DASHBOARD = '/app/instructor/dashboard';
const PROFILE = '/app/instructor/profile';

const stepOf = (ring, key) => (ring?.steps ?? []).find((s) => s.key === key);

/**
 * @param s      the harness
 * @param as     `(method, path, body, expect)` bound to the instructor token
 * @param before true before any range is saved, false after
 */
export async function assertRing(s, as, { availabilityDone }) {
  const label = availabilityDone ? 'after a range is saved' : 'before any range';
  s.section(`the progress ring, ${label}`);

  const home = await as('GET', DASHBOARD, undefined, 200);
  const ring = home?.data?.profileCompletion;

  s.check('the dashboard carries the ring', typeof ring?.percent, 'number');
  s.check('eight steps', ring?.totalSteps, 8);
  s.check(
    'completedSteps agrees with the step list',
    (ring?.steps ?? []).filter((step) => step.done).length,
    ring?.completedSteps,
  );
  s.check(
    'percent is completed over total',
    ring?.percent,
    Math.round((ring.completedSteps / ring.totalSteps) * 100),
  );

  // The one step this suite moves.
  s.check(
    'the availability step',
    stepOf(ring, 'availability')?.done,
    availabilityDone,
  );

  // The fixture trainer has no photo, bank account or documents, so the ring
  // can never be complete here — which makes `nextStep` always a real key.
  s.check('nextStep is a step that is not done', stepOf(ring, ring?.nextStep)?.done, false);

  const profile = await as('GET', PROFILE, undefined, 200);
  const fromProfile = profile?.data?.onboarding?.profileCompletion;

  s.check(
    'the profile reports the same percent as the dashboard',
    fromProfile?.percent,
    ring?.percent,
  );
  s.check(
    'and the same next step',
    fromProfile?.nextStep,
    ring?.nextStep,
  );
}
