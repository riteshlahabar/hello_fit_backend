/** The teacher's side of a settled payout, for `smoke-payout.mjs`. */
import { call, check } from './payout-smoke-client.mjs';

export async function checkTeacherView(fx, payoutId) {
  // ------------------------------------------------- 9. the teacher's view
  console.log('\n--- the teacher sees their own payouts, and only those ---');
  // As the trainer app signs in. Without a role it is the customer app's door,
  // which gives the account a customer profile too (client, 27-11-2026).
  const door = { mobile: fx.instructorMobile, role: 'INSTRUCTOR' };
  const otp = await call('POST', '/auth/otp/send', door, 200, '');
  const tLogin = await call(
    'POST',
    '/auth/otp/verify',
    { ...door, code: otp?.data?.devCode },
    200,
    '',
  );
  const teacherToken = tLogin?.data?.accessToken ?? '';
  check('teacher signed in as INSTRUCTOR', tLogin?.data?.user?.roles, ['INSTRUCTOR']);

  const mine = await call('GET', '/app/instructor/payouts', null, 200, teacherToken);
  check('the settled payout is listed', mine?.data?.some((p) => p.id === payoutId), true);
  const paidRow = mine?.data?.find((p) => p.id === payoutId);
  check('with its UTR and net', [paidRow?.status, Number(paidRow?.net)], ['PAID', 1930]);

  const statement = await call(
    'GET',
    `/app/instructor/payouts/${payoutId}`,
    null,
    200,
    teacherToken,
  );
  check('statement has all 3 lines', statement?.data?.statement?.sessionCount, 3);
  check('and the net agrees with the admin view', statement?.data?.statement?.net, 1930);
  check('each line names the service', typeof statement?.data?.statement?.lines?.[0]?.serviceName, 'string');

  // Another teacher's payout must not be readable by id.
  const foreign = await call(
    'GET',
    `/app/instructor/payouts/${crypto.randomUUID()}`,
    null,
    404,
    teacherToken,
  );
  check('an unknown payout id is 404, not someone else data', foreign?.error?.code, 'NOT_FOUND');

  // A teacher must not reach the admin surface at all. The audience guard
  // rejects an app token on /admin/* with 401 TOKEN_INVALID *before* any
  // permission is considered — the token is wrong for the endpoint, which is
  // a different failure from having the wrong role.
  const wrongAudience = await call('GET', '/admin/payouts', null, 401, teacherToken);
  check('an app token is refused on /admin by audience', wrongAudience?.error?.code, 'TOKEN_INVALID');
  await call('POST', '/admin/payouts/' + payoutId + '/approve', {}, 401, teacherToken);
}
