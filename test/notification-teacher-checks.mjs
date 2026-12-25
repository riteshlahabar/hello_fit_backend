/** Sections 6 to 8 of `smoke-notification.mjs`: the teacher's bell, their preferences and access control. */
import { call, check, teacherToken } from './notification-smoke-client.mjs';

export async function checkTeacherSide() {
  // ---------------------------------------- 6. the teacher's bell and badge
  console.log('\n--- the teacher bell icon ---');
  // onboarding.stage_changed sends IN_APP to admin only, so drive an in-app
  // row for the teacher through a stage change plus review.flagged-style
  // event. document.rejected gives the teacher push/SMS/email but not in-app,
  // which is exactly what the spec says — so the teacher list may be empty.
  const bell = await call('GET', '/app/notifications', null, 200, teacherToken);
  check('the endpoint answers with a count and an unread tally', typeof bell?.meta?.unread, 'number');

  const badge = await call('GET', '/app/notifications/unread-count', null, 200, teacherToken);
  check('badge matches the list meta', badge?.data?.unread, bell?.meta?.unread);

  // --------------------------------------------------------- 7. preferences
  console.log('\n--- preferences: only promotional events can be switched off ---');
  const prefs = await call('GET', '/app/notifications/preferences', null, 200, teacherToken);
  check('default is send-everything', prefs?.data?.defaultEnabled, true);
  check('with no overrides yet', prefs?.data?.overrides?.length, 0);

  const off = await call(
    'PUT',
    '/app/notifications/preferences',
    { channel: 'PUSH', eventKey: 'campaign.broadcast', enabled: false },
    200,
    teacherToken,
  );
  check('an opt-out is stored', off?.data?.enabled, false);
  check('against the event', off?.data?.eventKey, 'campaign.broadcast');

  const wholeChannel = await call(
    'PUT',
    '/app/notifications/preferences',
    { channel: 'EMAIL', enabled: false },
    200,
    teacherToken,
  );
  check('a whole-channel opt-out uses the * sentinel, not NULL', wholeChannel?.data?.eventKey, '*');

  const after = await call('GET', '/app/notifications/preferences', null, 200, teacherToken);
  check('both overrides are listed', after?.data?.overrides?.length, 2);

  // Re-setting is an upsert, so the unique constraint actually holds.
  await call(
    'PUT',
    '/app/notifications/preferences',
    { channel: 'EMAIL', enabled: true },
    200,
    teacherToken,
  );
  const stillTwo = await call('GET', '/app/notifications/preferences', null, 200, teacherToken);
  check('still two rows — upsert, not insert', stillTwo?.data?.overrides?.length, 2);

  // ------------------------------------------------------- 8. access control
  console.log('\n--- access control ---');
  await call('GET', '/admin/notifications/outbox', null, 401, teacherToken);
  await call('GET', '/app/notifications', null, 401);
  await call('POST', '/app/notifications/not-a-uuid/read', null, 400, teacherToken);
  const foreign = await call(
    'POST',
    `/app/notifications/${crypto.randomUUID()}/read`,
    null,
    200,
    teacherToken,
  );
  check('marking an unknown notification read updates nothing', foreign?.data?.updated, 0);
}
