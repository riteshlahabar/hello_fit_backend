/**
 * `PUT /app/devices/token` — the route FCM token rotation calls.
 *
 * What it has to get right: the row is created once and then updated, never
 * duplicated (the app replays the token on every cold start); a token handed
 * to a new user is taken off the previous user's row; and signing out nulls
 * it so a revoked handset stops receiving push.
 */
import { smoke } from './smoke-harness.mjs';

const s = smoke();

const deviceId = `smoke-dev-${Date.now()}`;
const tokenA = `fcm-a-${Date.now()}`;
const tokenB = `fcm-b-${Date.now()}`;

const body = (fcmToken, extra = {}) => ({
  platform: 'ANDROID',
  deviceId,
  fcmToken,
  appVersion: '1.0.0',
  ...extra,
});

s.section('unauthenticated');
await s.noToken('PUT', '/app/devices/token', body(tokenA));

s.section('register and update');
const first = await s.loginCustomer();
await s.call('PUT', '/app/devices/token', body(tokenA), 200, 'customer');
await s.call('PUT', '/app/devices/token', body(tokenB), 200, 'customer');

s.section('validation');
await s.call('PUT', '/app/devices/token', body(''), 400, 'customer');
await s.call(
  'PUT',
  '/app/devices/token',
  { platform: 'MARS', deviceId, fcmToken: tokenB },
  400,
  'customer',
);
await s.call(
  'PUT',
  '/app/devices/token',
  { platform: 'ANDROID', deviceId },
  400,
  'customer',
);

await s.cleanup(async (db) => {
  const rows = await db.device.findMany({ where: { deviceId } });
  s.check('one row, not two', rows.length, 1);
  s.check('holds the newest token', rows[0]?.fcmToken, tokenB);
  s.check('not revoked', rows[0]?.revokedAt, null);
  s.check('platform stored', rows[0]?.platform, 'ANDROID');
});

s.section('a second user claiming the same token');
const second = await s.loginCustomer();
await s.call(
  'PUT',
  '/app/devices/token',
  { platform: 'ANDROID', deviceId: `${deviceId}-2`, fcmToken: tokenB },
  200,
  'customer',
);

await s.cleanup(async (db) => {
  const stale = await db.device.findUnique({
    where: {
      userId_deviceId: { userId: first.user.id, deviceId },
    },
  });
  s.check('previous owner lost the token', stale?.fcmToken, null);
});

s.section('logout clears it');
// A fresh login of its own, because the harness keeps the access token but
// not the refresh token, and `/auth/logout` needs the pair.
const mobile = s.randomMobile();
const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
const third = await s.call(
  'POST',
  '/auth/otp/verify',
  {
    mobile,
    code: sent?.data?.devCode,
    device: { platform: 'ANDROID', deviceId: `${deviceId}-3` },
  },
  200,
  'none',
);
s.setToken('customer', third?.data?.accessToken);

await s.call(
  'PUT',
  '/app/devices/token',
  { platform: 'ANDROID', deviceId: `${deviceId}-3`, fcmToken: tokenA },
  200,
  'customer',
);
await s.call(
  'POST',
  '/auth/logout',
  { refreshToken: third?.data?.refreshToken },
  200,
  'customer',
);

await s.cleanup(async (db) => {
  const revoked = await db.device.findFirst({
    where: { deviceId: `${deviceId}-3` },
  });
  s.check('logout nulled the token', revoked?.fcmToken, null);
  s.check('logout revoked the row', revoked?.revokedAt !== null, true);

  await db.device.deleteMany({ where: { deviceId: { startsWith: deviceId } } });
  await db.user.deleteMany({
    where: {
      id: { in: [first.user.id, second.user.id, third?.data?.user?.id] },
    },
  });
});

s.done();
