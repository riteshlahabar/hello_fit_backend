/**
 * Trainer training (client, 24-12-2026): admin's Yes/No questions, answered
 * after approval, and availability closed until every answer is right.
 *
 * Run: `npm run smoke:trainer-training` (needs NODE_ENV=development for
 * devCode). It needs a database with no active training question of its own:
 * the first thing it asserts is that an empty list locks nobody out.
 */
import { BASE, smoke } from './smoke-harness.mjs';
import { createTrainers, ddmmyyyy, removeTrainers, weekdaysFromTomorrow } from './availability-fixture.mjs';
import { PATH, assertAccess, assertAdmin } from './trainer-training-admin.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-9);
const tag = `Training smoke ${stamp}`;
const TRAINING = '/app/instructor/training';
const MONTH = '/app/instructor/availability';
const LOCKED = 'Complete your training to add your availability.';

const as = (method, path, body, expect) => s.call(method, path, body, expect, 'instructor');
const tokens = {};
const use = (who) => s.setToken('instructor', tokens[who]);

async function signIn(who, mobile) {
  const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
  const done = await s.call('POST', '/auth/otp/verify', { mobile, code: sent?.data?.devCode }, 200, 'none');
  tokens[who] = done?.data?.accessToken;
}

const range = {
  fromDate: ddmmyyyy(1),
  toDate: ddmmyyyy(7),
  weekdays: weekdaysFromTomorrow(7),
  slots: [{ startMinute: 540, endMinute: 720 }],
};

/** The four trainer-side availability writes. */
async function writesAre(expect, code) {
  const id = crypto.randomUUID();
  const calls = [
    ['POST', `${MONTH}/ranges`, range],
    ['PATCH', MONTH, { sessionGapMin: 30 }],
    ['DELETE', `${MONTH}/ranges/${id}`],
    ['DELETE', `${MONTH}/overrides/${id}`],
  ];
  for (const [method, path, body] of calls) {
    const res = await as(method, path, body, expect);
    s.check(`${method} ${path.slice(0, 40)} code`, s.errorCode(res), code);
    if (code === 'TRAINING_INCOMPLETE') s.check('clear message', res?.error?.message, LOCKED);
  }
}

await s.cleanup(async (db) => {
  const open = await db.trainingQuestion.count({ where: { isActive: true, deletedAt: null } });
  if (open > 0) {
    console.error(`${open} active training question(s) in this database: switch them off to run this suite`);
    process.exit(1);
  }

  const made = await createTrainers(db, stamp, `9${stamp}`, `8${stamp}`);
  const { approved, other, pending } = made;
  // The shared fixture makes trained trainers; these two still owe it.
  await db.instructorProfile.updateMany({
    where: { id: { in: [approved.profileId, other.profileId] } },
    data: { trainingCompletedAt: null },
  });
  const completedAt = async (id) =>
    (await db.instructorProfile.findUnique({ where: { id }, select: { trainingCompletedAt: true } })).trainingCompletedAt;

  try {
    await signIn('approved', approved.mobile);
    await signIn('other', other.mobile);
    await signIn('pending', pending.mobile);

    s.section('no active question: nothing to complete, availability open');
    use('other');
    s.check('not required', (await as('GET', TRAINING))?.data, { required: false, completedAt: null, questions: [] });
    await as('POST', `${MONTH}/ranges`, range, 201);
    s.check('an empty list cannot be passed', s.errorCode(await as('POST', TRAINING, { answers: [{ questionId: crypto.randomUUID(), answer: true }] }, 409)), 'TRAINING_QUESTIONS_CHANGED');

    await s.withAdmin(async (fx) => {
      await assertAdmin(s, tag);

      const add = async (question, correctAnswer, sortOrder) =>
        (await s.call('POST', PATH, { question: `${tag} ${question}`, correctAnswer, sortOrder }, 201))?.data;
      const two = await add('two?', false, 2);
      const one = await add('one?', true, 1);

      s.section('not approved: refused');
      use('pending');
      s.check('fetch refused', s.errorCode(await as('GET', TRAINING, undefined, 403)), 'ONBOARDING_INCOMPLETE');
      await as('POST', TRAINING, { answers: [{ questionId: one.id, answer: true }, { questionId: two.id, answer: false }] }, 403);
      await writesAre(403, 'ONBOARDING_INCOMPLETE');

      s.section('approved, not trained: every availability write refused');
      use('approved');
      await writesAre(403, 'TRAINING_INCOMPLETE');
      await as('GET', MONTH);

      s.section('the questions carry no answers');
      const view = await as('GET', TRAINING);
      s.check('in the admin order, id and text only', view?.data, {
        required: true,
        completedAt: null,
        questions: [{ id: one.id, question: `${tag} one?` }, { id: two.id, question: `${tag} two?` }],
      });

      s.section('wrong, incomplete and outdated submissions');
      const answers = (a, b) => ({ answers: [{ questionId: two.id, answer: b }, { questionId: one.id, answer: a }] });
      const wrong = await as('POST', TRAINING, answers(true, true));
      s.check('the wrong one only', wrong?.data, { passed: false, completedAt: null, wrongQuestionIds: [two.id] });
      s.check('no correct answer anywhere', JSON.stringify(wrong).includes('correct_answer') || JSON.stringify(wrong).includes('correctAnswer'), false);
      s.check('both wrong', (await as('POST', TRAINING, answers(false, true)))?.data?.wrongQuestionIds, [one.id, two.id]);
      await writesAre(403, 'TRAINING_INCOMPLETE');

      const short = await as('POST', TRAINING, { answers: [{ questionId: one.id, answer: true }] }, 409);
      s.check('incomplete: reload', s.errorCode(short), 'TRAINING_QUESTIONS_CHANGED');
      const three = await add('three?', true, 3);
      s.check('outdated: reload', s.errorCode(await as('POST', TRAINING, answers(true, false), 409)), 'TRAINING_QUESTIONS_CHANGED');
      await s.call('PUT', `${PATH}/${three.id}`, { question: three.question, correctAnswer: true, isActive: false });

      await as('POST', TRAINING, {}, 400);
      await as('POST', TRAINING, { answers: [] }, 400);
      await as('POST', TRAINING, { answers: [{ questionId: one.id, answer: 'Yes' }, { questionId: two.id, answer: false }] }, 400);
      await as('POST', TRAINING, { answers: [{ questionId: one.id, answer: true }, { questionId: one.id, answer: true }] }, 400);
      await as('POST', TRAINING, { answers: [{ questionId: 'x', answer: true }] }, 400);
      await as('POST', TRAINING, { ...answers(true, false), instructorId: other.profileId }, 400);
      s.check('still not completed', await completedAt(approved.profileId), null);

      const page = `/admin/instructors/${approved.profileId}`;
      s.check('admin page: pending', (await s.call('GET', page))?.data?.trainingCompletedAt, null);

      s.section('all correct: completed, availability opens');
      const passed = await as('POST', TRAINING, answers(true, false));
      s.check('passed today', passed?.data, { passed: true, completedAt: ddmmyyyy(0), wrongQuestionIds: [] });
      await as('POST', `${MONTH}/ranges`, range, 201);
      await as('PATCH', MONTH, { sessionGapMin: 30 });
      s.check('admin page: the date', (await s.call('GET', page))?.data?.trainingCompletedAt, ddmmyyyy(0));
      s.check('own profile: the same date', (await as('GET', '/app/instructor/profile'))?.data?.trainingCompletedAt, ddmmyyyy(0));
      s.check('the other trainer is untouched', await completedAt(other.profileId), null);

      s.section('a later question does not reopen it');
      const first = await completedAt(approved.profileId);
      await add('four?', true, 4);
      s.check('nothing owed', (await as('GET', TRAINING))?.data, { required: false, completedAt: ddmmyyyy(0), questions: [] });
      await as('PATCH', MONTH, { sessionGapMin: 15 });
      s.check('a second submit passes', (await as('POST', TRAINING, answers(false, true)))?.data?.passed, true);
      s.check('and keeps the first date', (await completedAt(approved.profileId)).getTime(), first.getTime());
      use('other');
      await writesAre(403, 'TRAINING_INCOMPLETE');

      s.section('who may reach the trainer routes');
      await s.noToken('GET', TRAINING);
      await s.noToken('POST', TRAINING, answers(true, false));
      await s.call('GET', TRAINING, undefined, 401, 'admin');
      await s.loginCustomer(`6${stamp}`);
      await s.call('GET', TRAINING, undefined, 403, 'customer');
      await s.call('POST', TRAINING, answers(true, false), 403, 'customer');

      await assertAccess(s, db, fx.adminUserId, async () => {
        const res = await fetch(`${BASE}/admin/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: fx.email, password: fx.password }),
        });
        return (await res.json())?.data?.accessToken;
      });
    });
  } finally {
    const mobiles = [approved.mobile, other.mobile, pending.mobile, `6${stamp}`];
    await db.trainingQuestion.deleteMany({ where: { question: { startsWith: tag } } });
    await removeTrainers(db, made);
    await db.user.deleteMany({ where: { mobile: `6${stamp}` } });
    await db.otpRequest.deleteMany({ where: { mobile: { in: mobiles } } });
    s.check('no question left behind', await db.trainingQuestion.count({ where: { question: { startsWith: tag } } }), 0);
  }
});

s.done();
