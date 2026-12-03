/**
 * Trainer Login / Register — the two-door OTP rule (client, 03-12-2026).
 *
 * `npm run smoke:trainer-auth` with the API on localhost and
 * NODE_ENV=development (the suite needs `devCode`).
 *
 * What it pins down: Login refuses a number with no trainer account, Register
 * refuses one that has it, the refusal happens on `otp/send` before an SMS is
 * spent, the name and email page 09 collects actually land, and a duplicate
 * email is rejected. -> `src/modules/auth/auth-intent.ts`
 *
 * **It spends exactly five `otp/send` calls, which is the route's own
 * `@Throttle` limit of 5/min per IP.** A sixth assertion that sends an OTP
 * turns the whole suite red with 429s, so add one only by waiting out the
 * window or dropping another. The no-`intent` path the customer app uses is
 * deliberately not re-checked here — `smoke:register-role` already owns it.
 */
import { smoke, randomMobile } from './smoke-harness.mjs';

const s = smoke();

const INSTRUCTOR = { role: 'INSTRUCTOR' };
const mobile = randomMobile();
const other = randomMobile();
const email = `trainer.${mobile}@hellofit.test`;

/** `otp/send` then `otp/verify`, both with the same intent and role. */
async function door(body, intent, expectSend = 200, expectVerify = 200) {
  const sent = await s.call(
    'POST',
    '/auth/otp/send',
    { mobile: body.mobile, intent, ...INSTRUCTOR },
    expectSend,
    'none',
  );

  if (expectSend !== 200) return sent;

  const code = sent?.data?.devCode;
  if (!code) {
    console.error('no devCode — NODE_ENV must be development for this test');
    process.exit(1);
  }

  return s.call(
    'POST',
    '/auth/otp/verify',
    { ...body, code, intent, ...INSTRUCTOR },
    expectVerify,
    'none',
  );
}

s.section('Login refuses an unknown number, before the SMS');
const unknown = await door({ mobile }, 'LOGIN', 404);
s.check('code', s.errorCode(unknown), 'ACCOUNT_NOT_REGISTERED');

// No send: the missing-details check runs ahead of the code check, so a dummy
// code is enough and the throttle budget is left alone.
s.section('Register needs the name and email page 09 asks for');
const bare = await s.call(
  'POST',
  '/auth/otp/verify',
  { mobile, code: '000000', intent: 'REGISTER', ...INSTRUCTOR },
  400,
  'none',
);
s.check('code', s.errorCode(bare), 'VALIDATION_FAILED');

s.section('Register creates the trainer');
const made = await door(
  { mobile, registration: { firstName: 'Asha', lastName: 'Rane', email } },
  'REGISTER',
);
s.check('instructor profile', made?.data?.user?.hasInstructorProfile, true);
s.check('no customer profile', made?.data?.user?.hasCustomerProfile, false);
s.check('wizard still owes', made?.data?.user?.instructorRegistered, false);

s.section('Register again is refused, Login now works');
const again = await door({ mobile }, 'REGISTER', 409);
s.check('code', s.errorCode(again), 'ACCOUNT_ALREADY_REGISTERED');
const back = await door({ mobile }, 'LOGIN');
s.check('same account', back?.data?.user?.id, made?.data?.user?.id);

s.section('A second trainer cannot take the same email');
const dupe = await door(
  { mobile: other, registration: { firstName: 'Ravi', lastName: 'Kale', email } },
  'REGISTER',
  200,
  409,
);
s.check('code', s.errorCode(dupe), 'DUPLICATE_RESOURCE');

s.section('The name and email page 09 typed are on the account');
await s.cleanup(async (db) => {
  const row = await db.user.findUnique({
    where: { mobile },
    include: { instructorProfile: { select: { name: true } } },
  });
  s.check('name', row?.instructorProfile?.name, 'Asha Rane');
  s.check('email', row?.email, email);

  // The duplicate-email attempt must not have left half an account behind.
  const rejected = await db.user.findUnique({ where: { mobile: other } });
  s.check('no account for the rejected email', rejected, null);

  await db.user.deleteMany({ where: { mobile: { in: [mobile, other] } } });
});

s.done();
