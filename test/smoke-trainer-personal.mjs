/**
 * Page 13's two new groups (client, 01-12-2026): the permanent / current
 * address pair with its "same as permanent" checkbox, and the emergency
 * contact.
 *
 * The pair is the interesting half. While the checkbox is on, the five
 * `current*` columns stay NULL and `currentAddress` is **resolved** from the
 * permanent address on the way out — so what this suite really asserts is that
 * editing one address can never leave a stale copy of it in the other.
 *
 * Run: `npm run smoke:trainer-personal` (needs NODE_ENV=development).
 */
import { smoke } from './smoke-harness.mjs';

const s = smoke();
const { mobile } = await s.loginCustomer();

const PERMANENT = {
  addressLine: '12 Hill Road, Kothrud',
  landmark: 'Opposite the water tank',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411038',
};
const CURRENT = {
  currentAddressLine: '4 Sector 9, Koramangala',
  currentLandmark: 'Behind the bus depot',
  currentCity: 'Bengaluru',
  currentState: 'Karnataka',
  currentPincode: '560034',
};

const patch = (body, expect = 200) =>
  s.call('PATCH', '/app/instructor/profile', body, expect, 'instructor');

s.section('apply, then re-login so the token carries INSTRUCTOR');
await s.call('POST', '/app/instructor/apply', { name: 'Personal Smoke' }, 201, 'customer');
const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
const verified = await s.call(
  'POST',
  '/auth/otp/verify',
  { mobile, code: sent?.data?.devCode },
  200,
  'none',
);
s.setToken('instructor', verified?.data?.accessToken);

s.section('a fresh profile has one address, and it is both');
const fresh = await patch(PERMANENT);
s.check('checkbox defaults on', fresh?.data?.currentSameAsPermanent, true);
s.check('permanent block filled', fresh?.data?.permanentAddress?.city, 'Pune');
s.check('current resolves to it', fresh?.data?.currentAddress?.city, 'Pune');
s.check('and nothing is stored in the current columns', fresh?.data?.currentCity, null);

s.section('unticking the box stores a second address');
const split = await patch({ currentSameAsPermanent: false, ...CURRENT });
s.check('checkbox off', split?.data?.currentSameAsPermanent, false);
s.check('permanent unchanged', split?.data?.permanentAddress?.city, 'Pune');
s.check('current is its own', split?.data?.currentAddress?.city, 'Bengaluru');
s.check('current pincode stored', split?.data?.currentAddress?.pincode, '560034');
s.check('current landmark stored', split?.data?.currentAddress?.landmark, 'Behind the bus depot');

s.section('editing the permanent address does not touch the current one');
const moved = await patch({ city: 'Mumbai', pincode: '400001' });
s.check('permanent moved', moved?.data?.permanentAddress?.city, 'Mumbai');
s.check('current stayed', moved?.data?.currentAddress?.city, 'Bengaluru');

s.section('re-ticking clears the stored current address rather than keeping a stale copy');
const same = await patch({ currentSameAsPermanent: true });
s.check('checkbox on', same?.data?.currentSameAsPermanent, true);
s.check('current columns cleared', same?.data?.currentCity, null);
s.check('current line cleared', same?.data?.currentAddressLine, null);
s.check('and the resolved current follows the permanent', same?.data?.currentAddress?.city, 'Mumbai');

s.section('an unticked box with nothing typed into it is refused');
const blank = await patch({ currentSameAsPermanent: false }, 400);
s.check('refused as validation', s.errorCode(blank), 'VALIDATION_FAILED');
s.check(
  'and names the three starred fields',
  blank?.error?.details ?? blank?.details,
  ['currentAddressLine', 'currentCity', 'currentState'],
);
const stillSame = await s.call('GET', '/app/instructor/profile', undefined, 200, 'instructor');
s.check('the rejected patch changed nothing', stillSame?.data?.currentSameAsPermanent, true);

s.section('the emergency contact round-trips');
const ice = await patch({
  emergencyContactName: 'Asha Kulkarni',
  emergencyContactRelation: 'SPOUSE',
  emergencyContactMobile: '9876543210',
});
s.check('name stored', ice?.data?.emergencyContactName, 'Asha Kulkarni');
s.check('relation stored', ice?.data?.emergencyContactRelation, 'SPOUSE');
s.check('mobile stored', ice?.data?.emergencyContactMobile, '9876543210');

s.section('bad personal values are refused');
for (const [label, body] of [
  ['5-digit current pincode', { currentSameAsPermanent: false, ...CURRENT, currentPincode: '56003' }],
  ['current city too short', { currentSameAsPermanent: false, ...CURRENT, currentCity: 'B' }],
  ['relation off the list', { emergencyContactRelation: 'NEIGHBOUR' }],
  ['9-digit emergency mobile', { emergencyContactMobile: '987654321' }],
  ['emergency mobile starting 5', { emergencyContactMobile: '5876543210' }],
  ['emergency mobile with letters', { emergencyContactMobile: '98765abcde' }],
  ['one-character emergency name', { emergencyContactName: 'A' }],
  // The point of the field: a number that rings the trainer's own handset is
  // no emergency contact at all.
  ['the trainer’s own number', { emergencyContactMobile: mobile }],
]) {
  const res = await patch(body, 400);
  s.check(`${label} refused`, s.errorCode(res), 'VALIDATION_FAILED');
}

s.section('none of it reaches the public provider surface');
const publicList = await s.call('GET', '/providers?page=1&limit=20', undefined, 200, 'none');
const leaked = (publicList?.data?.items ?? publicList?.data ?? []).filter(
  (row) =>
    'emergencyContactMobile' in row ||
    'emergencyContactName' in row ||
    'currentAddress' in row ||
    'addressLine' in row,
);
s.check('no public card carries an address or an emergency contact', leaked.length, 0);

s.section('the route is shut without a token, and to a customer');
await s.noToken('PATCH', '/app/instructor/profile', PERMANENT);
await s.call('PATCH', '/app/instructor/profile', PERMANENT, 403, 'customer');

await s.cleanup(async (db) => {
  const user = await db.user.findUnique({ where: { mobile } });
  if (user) await db.user.delete({ where: { id: user.id } });
});

s.done();
