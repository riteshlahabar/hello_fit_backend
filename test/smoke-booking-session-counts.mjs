/**
 * Sessions left on a booking (client, 24-12-2026), on both lists: the counts,
 * the Completed filter that waits for the last session, the other filters,
 * search and paging. Own world, removed at the end.
 *
 *   npm run smoke:booking-session-counts   (NODE_ENV=development for devCode)
 */
import { smoke } from './smoke-harness.mjs';
import { createWorld, removeWorld } from './trainer-app-fixture.mjs';
import { addCases, CASES, removeCases } from './session-counts-world.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-9);
const mobile = `9${stamp}`.slice(0, 10);
const { made, ids } = await s.cleanup(async (db) => {
  const world = await createWorld(db, stamp, mobile);
  return { made: world, ids: await addCases(db, world, stamp) };
});

const counts = (pending, completed, cancelled, fullyCompleted) => ({
  pending, completed, cancelled, total: pending + completed + cancelled, fullyCompleted,
});
const WANT = {
  ONE: counts(1, 0, 0, false),
  ONEDONE: counts(0, 1, 0, true),
  SIX: counts(4, 2, 0, false),
  ALLDONE: counts(0, 3, 0, true),
  SOMECXL: counts(2, 1, 1, false),
  DONECXL: counts(0, 2, 1, true),
  ALLCXL: counts(0, 0, 2, false),
  MOVED: counts(1, 1, 0, false),
  LIVE: counts(2, 1, 0, false),
  SPLIT: counts(1, 1, 0, false),
};
/** The case names a list holds, sorted; `BASE` is the fixture's own booking. */
const names = (rows, key) => (rows ?? [])
  .map((r) => (r[key] === made.bookingId ? 'BASE' : Object.keys(ids).find((n) => ids[n] === r[key])))
  .toSorted((a, b) => a.localeCompare(b));

await s.withAdmin(async () => {
  const list = (query) => s.call('GET', `/admin/bookings?q=${mobile.replace(/^9/, '6')}&limit=100${query}`);

  s.section('admin list — counts');
  const all = await list('');
  s.check('every booking', names(all?.data, 'id'), ['BASE', ...Object.keys(CASES)].toSorted());
  for (const [name, want] of Object.entries(WANT)) {
    const row = all?.data?.find((r) => r.id === ids[name]);
    s.check(`${name} counts`, row?.sessionCounts, want);
    s.check(`${name} still sends its sessions`, row?.sessions?.length, want.total);
  }

  s.section('admin list — the Status filter');
  const filtered = {
    COMPLETED: ['ALLDONE', 'DONECXL', 'ONEDONE'],
    ASSIGNED: ['BASE', 'LIVE', 'ONE', 'SIX', 'SOMECXL'],
    CONFIRMED: ['BASE'],
    IN_PROGRESS: ['LIVE'],
    RESCHEDULE_REQUESTED: ['MOVED'],
    REASSIGNMENT_NEEDED: ['SPLIT'],
    CANCELLED_BY_CUSTOMER: ['ALLCXL', 'SOMECXL'],
    CANCELLED_BY_ADMIN: ['ALLCXL'],
    NO_SHOW_CUSTOMER: ['DONECXL'],
    NO_SHOW_TEACHER: [],
    EN_ROUTE: [],
    PENDING_PAYMENT: [],
    CANCELLED_BY_TEACHER: [],
  };
  for (const [status, want] of Object.entries(filtered)) {
    const page = await list(`&status=${status}`);
    s.check(`${status} lists`, names(page?.data, 'id'), want);
    s.check(`${status} total`, page?.meta?.total, want.length);
  }
  s.check('with a payment status too', (await list('&status=COMPLETED&paymentStatus=PAID'))?.meta?.total, 3);
  s.check('and one nobody has', (await list('&status=COMPLETED&paymentStatus=FAILED'))?.meta?.total, 0);

  s.section('admin list — paging and search under Completed');
  const pages = [];
  for (const page of [1, 2, 3, 4]) {
    const got = await s.call('GET', `/admin/bookings?q=SC${stamp}&status=COMPLETED&limit=1&page=${page}`);
    s.check(`page ${page} of 3`, got?.meta?.pages, 3);
    pages.push(...names(got?.data, 'id'));
  }
  s.check('each once', pages.toSorted((a, b) => a.localeCompare(b)), filtered.COMPLETED);
  s.check('search by code', names((await s.call('GET', `/admin/bookings?q=SC${stamp}SIX`))?.data, 'id'), ['SIX']);
  const whole = await s.call('GET', '/admin/bookings?status=COMPLETED&limit=100');
  s.check('no booking in the database is listed early', whole?.data?.every((r) => r.sessionCounts.pending === 0), true);
});

s.section('trainer app — the same figures on the cards');
const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
const inn = await s.call('POST', '/auth/otp/verify', { mobile, code: sent?.data?.devCode }, 200, 'none');
s.setToken('instructor', inn?.data?.accessToken);
const tab = (query) => s.call('GET', `/app/instructor/bookings${query}`, undefined, 200, 'instructor');

const all = await tab('');
const card = (page, name) => page?.data?.find((g) => g.bookingId === ids[name]);
const mine = { ...WANT, SPLIT: counts(0, 1, 0, true) };
for (const [name, want] of Object.entries(mine)) {
  s.check(`${name} card counts`, card(all, name)?.sessionCounts, want);
}
const pill = { ONE: 'CONFIRMED', SIX: 'CONFIRMED', ALLDONE: 'COMPLETED', DONECXL: 'COMPLETED', ALLCXL: 'CANCELLED', LIVE: 'IN PROGRESS', MOVED: 'PENDING' };
for (const [name, want] of Object.entries(pill)) s.check(`${name} pill`, card(all, name)?.overall?.statusLabel, want);

s.section('trainer app — tabs, and the tiles that match them');
const lists = {
  total: [all, ['BASE', ...Object.keys(CASES)].toSorted()],
  pending: [await tab('?status=pending'), ['MOVED']],
  confirmed: [await tab('?status=confirmed'), ['BASE', 'LIVE', 'ONE', 'SIX', 'SOMECXL']],
  completed: [await tab('?status=completed'), ['ALLDONE', 'DONECXL', 'ONEDONE', 'SPLIT']],
  cancelled: [await tab('?status=cancelled'), ['ALLCXL', 'DONECXL', 'SOMECXL']],
};
for (const [key, [page, want]] of Object.entries(lists)) {
  s.check(`${key} lists`, names(page?.data, 'bookingId'), want);
  s.check(`${key} tile`, page?.meta?.tabs?.[key], want.length);
  s.check(`${key} count`, page?.meta?.count, want.length);
}
const cut = card(lists.cancelled[0], 'SOMECXL');
s.check('a cut-down card still counts the whole booking', cut?.sessionCounts, WANT.SOMECXL);
s.check('and speaks for the session left', cut?.overall?.bucket, 'confirmed');
s.check('while its own rows stay the tab’s', [cut?.sessionCount, cut?.bucket], [1, 'cancelled']);
s.check('the old summary still counts sessions', all?.meta?.summary?.total, 31);
s.check('search inside Completed', names((await tab(`?status=completed&q=SC${stamp}ALL`))?.data, 'bookingId'), ['ALLDONE']);
s.check('search does not move the tiles', (await tab('?q=zzzznope'))?.meta?.tabs?.total, 11);

await s.cleanup(async (db) => {
  await removeCases(db, ids);
  await removeWorld(db, made);
});
s.done();
