/** Pages 30 and 32, the booking cards and one booking, for `smoke-trainer-tabs.mjs`. */

export async function checkBookings(s, as, made) {
  s.section('page 30 — one card per booking, sessions under it');
  const all = await as('GET', '/app/instructor/bookings');
  // Client, 27-11-2026: the fixture's five sessions are one package for one
  // client, so they are **one** card now, not five near-identical ones.
  s.check('one card', all?.data?.length, 1);
  s.check('carrying five sessions', all?.data?.[0]?.sessionCount, 5);
  s.check('and the rows are still counted in meta', all?.meta?.sessionCount, 5);
  s.check('every session keeps its own id', new Set((all?.data?.[0]?.sessions ?? []).map((x) => x.sessionId)).size, 5);
  s.check('a session carries its own status', typeof all?.data?.[0]?.sessions?.[0]?.bucket, 'string');
  s.check('summary total', all?.meta?.summary?.total, 5);
  s.check('two completed', all?.meta?.summary?.completed, 2);
  // Three, not two: the paid session whose DIRECT offer is still unanswered is
  // confirmed, not pending (client, 23-11-2026). Nothing is pending here —
  // `pending` now holds RESCHEDULE_REQUESTED alone.
  s.check('three upcoming', all?.meta?.summary?.upcoming, 3);
  s.check('nothing pending', all?.meta?.summary?.pending, 0);
  s.check('session date is dd-mm-yyyy', /^\d{2}-\d{2}-\d{4}$/.test(all?.data?.[0]?.sessions?.[0]?.slot?.date), true);
  s.check('card carries the area, not the street', all?.data?.[0]?.area?.includes('Baner'), true);
  // The card is worth the sum of the sessions this trainer is on, which is not
  // the booking's own payable: a cascade can split one booking across two.
  s.check('card amount sums its sessions', all?.data?.[0]?.amount, 4000);
  s.check('a session keeps its own amount', all?.data?.[0]?.sessions?.[0]?.amount, 800);

  s.section('the filter chips, and that they never move the summary');
  const completed = await as('GET', '/app/instructor/bookings?status=completed');
  // Two of the five are delivered and three are left, so the booking is not
  // completed (client, 24-12-2026). `smoke:booking-session-counts` has the rest.
  s.check('completed chip leaves an unfinished booking out', completed?.data?.length, 0);
  s.check('the card counts all five', all?.data?.[0]?.sessionCounts, {
    pending: 3, completed: 2, cancelled: 0, total: 5, fullyCompleted: false,
  });
  s.check('summary unchanged under a filter', completed?.meta?.summary?.total, 5);
  const pending = await as('GET', '/app/instructor/bookings?status=pending');
  s.check('pending chip is empty', pending?.data?.length, 0);
  // The point of the 23-11-2026 change: the unanswered §4.7 session sits under
  // the Confirmed chip and its pill says so, while page 31 still asks for the
  // answer (asserted below).
  const confirmed = await as('GET', '/app/instructor/bookings?status=confirmed');
  s.check('confirmed chip is one card', confirmed?.data?.length, 1);
  s.check('with three sessions in it', confirmed?.data?.[0]?.sessionCount, 3);
  const unanswered = (confirmed?.data?.[0]?.sessions ?? []).find(
    (x) => x.sessionId === made.sessionIds[4],
  );
  s.check('the unanswered offer reads CONFIRMED', unanswered?.statusLabel, 'CONFIRMED');
  s.check('and its pill is tinted confirmed', unanswered?.bucket, 'confirmed');
  await as('GET', '/app/instructor/bookings?status=nonsense', undefined, 400);

  s.section('the search box');
  const found = await as('GET', '/app/instructor/bookings?q=Aditi');
  s.check('search by client name', found?.data?.length, 1);
  const missed = await as('GET', '/app/instructor/bookings?q=zzzznope');
  s.check('search that matches nothing', missed?.data?.length, 0);
  s.check('but the summary still stands', missed?.meta?.summary?.total, 5);

  s.section('page 32 — booking detail, and that it is scoped to the owner');
  const detail = await as('GET', `/app/instructor/bookings/${made.sessionIds[4]}`);
  s.check('detail is the right session', detail?.data?.sessionId, made.sessionIds[4]);
  s.check('detail names the open request', detail?.data?.request?.mode, 'DIRECT');
  s.check('session count from the package', detail?.data?.sessionCount, 5);
  s.check('detail carries the goal too', detail?.data?.goal, 'Build strength and improve overall fitness');
  s.check('and the health notes', /knee injury/.test(detail?.data?.healthNotes ?? ''), true);
  await as(
    'GET',
    '/app/instructor/bookings/00000000-0000-4000-8000-000000000000',
    undefined,
    404,
  );
}
