/**
 * A repeat booking opens the questionnaire filled in (client, 22-12-2026):
 * `GET /app/questions?stage=&categoryId=` carries `previousAnswer`, from the
 * caller's own last booking in that category. Both stages.
 *
 *   npm run build && node -r dotenv/config dist/main.js &
 *   npm run smoke:questionnaire-prefill
 */
import { smoke, day } from './smoke-harness.mjs';
import { answersFor, createPair } from './questionnaire-fixture.mjs';
import { addQuestions, answersTo, editQuestions, removeAll } from './questionnaire-prefill-fixture.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-6);
const mine = { made: null, addressIds: [], bookingIds: [], questionIds: [], mobiles: [] };
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

const url = (stage, categoryId) => `/app/questions?stage=${stage}${categoryId ? `&categoryId=${categoryId}` : ''}`;
const ask = async (stage, categoryId) => (await s.call('GET', url(stage, categoryId), undefined, 200, 'customer'))?.data ?? [];
const login = async () => mine.mobiles.push((await s.loginCustomer()).mobile);
const previous = (rows) => Object.fromEntries(rows.map((q) => [q.id, q.previousAnswer]));
const blank = (rows) => rows.length > 0 && rows.every((q) => q.previousAnswer === null);
/** What was sent, in the shape `previousAnswer` hands it back. */
const asShown = (answers) => Object.fromEntries(answers.map(({ questionId, answer, details }) => {
  const list = Array.isArray(answer);
  return [questionId, { answer: list ? answer.join(', ') : answer, choices: list ? answer : null, details: details ?? null }];
}));
/** What a client posts when the customer changes nothing. */
const asSent = (rows) => rows.map(({ id, previousAnswer: p }) => ({
  questionId: id, answer: p.choices ?? p.answer, ...(p.details ? { details: p.details } : {}),
}));
const savedRows = (bookingId) => s.cleanup((db) => db.bookingQuestionAnswer.findMany({ where: { bookingId }, orderBy: { id: 'asc' } }));

async function run() {
  mine.made = await s.cleanup((db) => createPair(db, stamp));
  const { a, b, extra } = mine.made;
  let temp;
  await s.withAdmin(async () => { temp = await addQuestions(s, stamp, mine.questionIds); });

  s.section('first booking: nothing to fill in');
  await login();
  const pre = await ask('BEFORE_TRAINER', a.categoryId);
  const post = await ask('AFTER_BOOKING', a.categoryId);
  s.check('before-trainer blank', blank(pre), true);
  s.check('after-booking blank', blank(post), true);

  const address = await s.call('POST', '/app/customer/addresses', { label: 'Home', line1: `${stamp} Repeat Road`, pincode: extra.pin }, 201, 'customer');
  mine.addressIds.push(address?.data?.id);
  const book = async (body, expect = 201) => {
    const res = await s.call('POST', '/app/customer/bookings', { serviceId: a.serviceId, addressId: address?.data?.id, sessionDate: day(3), ...body }, expect, 'customer');
    if (res?.data?.id) mine.bookingIds.push(res.data.id);
    return res;
  };

  const limiting = pre.find((q) => q.answerType === 'YES_NO' && q.allowedExperienceOptions.length);
  const detailed = pre.find((q) => q.answerType === 'YES_NO_DETAILS');
  const preSent = answersFor(pre, { [limiting.id]: { answer: 'Yes' }, [detailed.id]: { answer: 'Yes', details: 'Slipped disc' } });
  const postSent = answersFor(post, answersTo(temp));
  const first = (await book({ instructorId: a.providerId, fromMinute: 540, answers: preSent }))?.data?.id;
  const detail = await s.call('GET', `/app/customer/bookings/${first}`, undefined, 200, 'customer');
  s.check('the booking detail names the category the app asks with', detail?.data?.service?.categoryId, a.categoryId);
  const dueOn = async (id) => (await s.call('GET', '/app/customer/bookings', undefined, 200, 'customer'))?.data?.find((b) => b.id === id)?.afterBookingDue;
  s.check('My Bookings: questions due until answered', await dueOn(first), true);
  s.check('after-booking still blank until it is answered', blank(await ask('AFTER_BOOKING', a.categoryId)), true);
  await s.call('POST', `/app/bookings/${first}/answers`, { answers: postSent }, 201, 'customer');
  s.check('...and not due once they are', await dueOn(first), false);
  const plain = (await book({ instructorId: a.providerId, fromMinute: 900, sessionDate: day(4) }))?.data?.id;
  s.check('a booking that asked nothing is not due', await dueOn(plain), false);

  s.section('booking again in the category: filled in');
  const again = await ask('BEFORE_TRAINER', a.categoryId);
  s.check('before-trainer answers', previous(again), asShown(preSent));
  s.check('after-booking answers', previous(await ask('AFTER_BOOKING', a.categoryId)), asShown(postSent));
  s.check('no categoryId (an old client): blank', blank(await ask('BEFORE_TRAINER')) && blank(await ask('AFTER_BOOKING')), true);
  s.check('...and the rest of the row is the same', (await ask('BEFORE_TRAINER')).map((q) => ({ ...q, previousAnswer: null })), pre);
  s.check('another category: blank', blank(await ask('BEFORE_TRAINER', b.categoryId)) && blank(await ask('AFTER_BOOKING', b.categoryId)), true);
  s.check('unknown category: blank', blank(await ask('BEFORE_TRAINER', UNKNOWN)), true);

  s.section('editing them, on the new booking only');
  const before = await savedRows(first);
  const kept = await book({ instructorId: b.providerId, fromMinute: 720, answers: asSent(again) }, 400);
  s.check('unchanged Yes still restricts the trainer', kept?.error?.details?.[0]?.field, 'instructorId');
  const edited = answersFor(pre);
  const second = (await book({ instructorId: b.providerId, fromMinute: 720, answers: edited }))?.data?.id;
  s.check('Yes edited to No lifts it', Boolean(second), true);
  s.check('the edit is what comes back next time', previous(await ask('BEFORE_TRAINER', a.categoryId)), asShown(edited));
  s.check('after-booking still from the booking that has them', previous(await ask('AFTER_BOOKING', a.categoryId)), asShown(postSent));
  const postEdited = answersFor(post, { ...answersTo(temp), [temp.kept.id]: { answer: ['A'] } });
  await s.call('POST', `/app/bookings/${second}/answers`, { answers: postEdited }, 201, 'customer');
  s.check('after-booking edit comes back', previous(await ask('AFTER_BOOKING', a.categoryId))[temp.kept.id]?.choices, ['A']);
  s.check('the old booking has all its answers', before.length, pre.length + post.length);
  s.check('...and none of them changed', await savedRows(first), before);

  s.section('answers that no longer fit are left blank');
  let fresh;
  await s.withAdmin(async () => { fresh = await editQuestions(s, stamp, temp, mine.questionIds); });
  const now = await ask('AFTER_BOOKING', a.categoryId);
  const left = previous(now);
  s.check('reworded question: kept', left[temp.kept.id]?.choices, ['A']);
  s.check('option removed', left[temp.lostOption.id], null);
  s.check('Yes/No became text', left[temp.toText.id], null);
  s.check('Yes/No with details became Yes/No', left[temp.toYesNo.id], null);
  s.check('new question', left[fresh], null);
  s.check('switched off and deleted: not asked', temp.off.id in left || temp.gone.id in left, false);
  const partial = await s.call('POST', `/app/bookings/${second}/answers`, { answers: asSent(now.filter((q) => q.previousAnswer)) }, 400, 'customer');
  s.check('the blanks must be answered', partial?.error?.details?.map((e) => e.questionId), [temp.lostOption.id, temp.toText.id, temp.toYesNo.id, fresh]);

  s.section('refusals');
  await s.call('GET', url('BEFORE_TRAINER', 'not-a-uuid'), undefined, 400, 'customer');
  await s.call('GET', '/app/questions?stage=BEFORE_TRAINER&categoryId=', undefined, 400, 'customer');
  await s.noToken('GET', url('BEFORE_TRAINER', a.categoryId));
  await s.noToken('GET', url('AFTER_BOOKING', a.categoryId));

  s.section('another customer sees none of it');
  const owner = await s.cleanup((db) => db.booking.findUnique({ where: { id: first }, select: { customerId: true } }));
  await login();
  s.check('before-trainer blank', blank(await ask('BEFORE_TRAINER', a.categoryId)), true);
  s.check('after-booking blank', blank(await ask('AFTER_BOOKING', a.categoryId)), true);
  await s.call('GET', `${url('AFTER_BOOKING', a.categoryId)}&customerId=${owner.customerId}`, undefined, 400, 'customer');
  await s.call('GET', `${url('AFTER_BOOKING', a.categoryId)}&bookingId=${first}`, undefined, 400, 'customer');
}

try {
  await run();
} catch (error) {
  s.check(`stopped: ${error.stack}`, false, true);
} finally {
  await s.cleanup((db) => removeAll(db, mine));
}
s.done();
