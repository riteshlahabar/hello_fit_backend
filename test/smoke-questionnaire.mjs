/**
 * The mandatory questionnaire, step 1 (client docx, 10-12-2026) — admin CRUD,
 * the app read, `GET /providers?questionIds=`, BEFORE_TRAINER answers on
 * booking create, AFTER_BOOKING answers with the IDOR check.
 * Needs the seeded 12 questions (`npm run db:seed`).
 *
 *   npm run build && node -r dotenv/config dist/main.js &
 *   npm run smoke:questionnaire
 */
import { smoke, day } from './smoke-harness.mjs';
import { createPair, answersFor, removePair } from './questionnaire-fixture.mjs';
import { runIo } from './smoke-questionnaire-io.mjs';

const s = smoke();
const stamp = String(Date.now()).slice(-6);
const addressIds = [];
const bookingIds = [];
const tempIds = [];
let made;

s.section('fixtures');
await s.cleanup(async (db) => { made = await createPair(db, stamp); });

s.section('admin: list, validation, CRUD, order');
await s.withAdmin(async () => {
  const all = await s.call('GET', '/admin/questions?limit=100');
  const rows = all?.data ?? [];
  s.check('12 seeded questions listed', rows.length >= 12, true);
  s.check('timestamps dd-mm-yyyy HH:mm:ss', /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(rows[0]?.createdAt ?? ''), true);
  const before = await s.call('GET', '/admin/questions?stage=BEFORE_TRAINER&sortBy=sortOrder&sortDir=asc');
  s.check('4 BEFORE_TRAINER', before?.data?.length, 4);
  s.check('3 of them restrict trainers', before?.data?.filter((q) => q.allowedExperienceOptions?.length > 0).length, 3);
  await s.call('GET', '/admin/questions?stage=NOPE', undefined, 400);
  await s.call('GET', '/admin/questions?sortBy=id', undefined, 400);

  const one = await s.call('POST', '/admin/questions', { question: 'Pick', stage: 'AFTER_BOOKING', answerType: 'MULTI_CHOICE', options: ['Only'] }, 400);
  s.check('MULTI_CHOICE needs 2 options, by field', one?.error?.details?.[0]?.field, 'options');
  const yn = await s.call('POST', '/admin/questions', { question: 'Q', stage: 'AFTER_BOOKING', answerType: 'YES_NO', options: ['a', 'b'] }, 400);
  s.check('YES_NO refuses options', yn?.error?.details?.[0]?.field, 'options');
  const empty = await s.call('POST', '/admin/questions', { question: '', stage: 'AFTER_BOOKING', answerType: 'TEXT' }, 400);
  s.check('empty question named', JSON.stringify(empty?.error?.details ?? '').includes('question is required'), true);
  await s.call('POST', '/admin/questions', { question: 'Q', stage: 'LATER', answerType: 'TEXT' }, 400);
  await s.call('POST', '/admin/questions', { question: 'Q', stage: 'AFTER_BOOKING', answerType: 'TEXT', extra: 1 }, 400);

  const made1 = await s.call('POST', '/admin/questions', {
    question: `Smoke temp ${stamp}`, stage: 'AFTER_BOOKING', answerType: 'MULTI_CHOICE', options: ['A', 'B'], isActive: false,
  }, 201);
  const id = made1?.data?.id;
  tempIds.push(id);
  s.check('created at the end of its stage', made1?.data?.sortOrder > 8, true);

  const edited = await s.call('PUT', `/admin/questions/${id}`, {
    question: `Smoke temp ${stamp} edited`, stage: 'AFTER_BOOKING', answerType: 'TEXT', isActive: false,
  });
  s.check('PUT replaces, options cleared', edited?.data?.options, []);
  await s.call('PUT', '/admin/questions/not-a-uuid', { question: 'x', stage: 'AFTER_BOOKING', answerType: 'TEXT' }, 400);
  await s.call('PUT', '/admin/questions/00000000-0000-4000-8000-000000000000', { question: 'x', stage: 'AFTER_BOOKING', answerType: 'TEXT' }, 404);

  const after = (await s.call('GET', '/admin/questions?stage=AFTER_BOOKING'))?.data ?? [];
  const ids = after.map((q) => q.id);
  const reversed = [...ids].reverse();
  const saved = await s.call('PUT', '/admin/questions/order', { ids: reversed });
  s.check('order saved', saved?.data?.map((q) => q.id), reversed);
  await s.call('PUT', '/admin/questions/order', { ids: ids.slice(1) }, 400);
  await s.call('PUT', '/admin/questions/order', { ids: [ids[0], before.data[0].id] }, 400);
  await s.call('PUT', '/admin/questions/order', { ids });

  await s.call('DELETE', `/admin/questions/${id}`);
  const gone = (await s.call('GET', '/admin/questions?stage=AFTER_BOOKING'))?.data ?? [];
  s.check('soft-deleted row leaves the list', gone.some((q) => q.id === id), false);
  await s.call('DELETE', `/admin/questions/${id}`, undefined, 404);

  await runIo(s, stamp, tempIds);
});
await s.noToken('GET', '/admin/questions');

s.section('app: GET /app/questions');
await s.loginCustomer();
await s.call('GET', '/admin/questions', undefined, 401, 'customer');
const pre = (await s.call('GET', '/app/questions?stage=BEFORE_TRAINER', undefined, 200, 'customer'))?.data ?? [];
s.check('4 before-trainer questions', pre.length, 4);
s.check('in order, first is the medical one', pre[0]?.question, 'Do you have any ongoing medical condition?');
const post = (await s.call('GET', '/app/questions?stage=AFTER_BOOKING', undefined, 200, 'customer'))?.data ?? [];
s.check('8 after-booking questions', post.length, 8);
s.check('the 24-option list', post.find((q) => q.options.length === 24)?.options.at(-1), 'None of the above');
await s.call('GET', '/app/questions', undefined, 400, 'customer');
await s.noToken('GET', '/app/questions?stage=BEFORE_TRAINER');

s.section('GET /providers?questionIds=');
const svc = made.a.serviceId;
const has = (res, id) => (res?.data ?? []).some((p) => p.id === id);
const find = (yesIds) => s.call('GET', `/providers?serviceId=${svc}&questionIds=${yesIds.join(',')}`, undefined, 200, 'none');
const open = await s.call('GET', `/providers?serviceId=${svc}`, undefined, 200, 'none');
s.check('unrestricted: Elite listed', has(open, made.a.providerId), true);
s.check('unrestricted: Basic listed', has(open, made.b.providerId), true);
s.check('no questionIds: meta not restricted', open?.meta?.restricted, false);
const shut = await find([pre[0].id]);
s.check('Yes to a restricting question: Elite listed', has(shut, made.a.providerId), true);
s.check('Yes to a restricting question: Basic hidden', has(shut, made.b.providerId), false);
s.check('meta says restricted', shut?.meta?.restricted, true);
const preg = pre.find((q) => q.allowedExperienceOptions.length === 0);
const loose = await find([preg.id, '00000000-0000-4000-8000-000000000000']);
s.check('Yes only to a non-restricting / unknown question: Basic listed', has(loose, made.b.providerId), true);
s.check('...and meta not restricted', loose?.meta?.restricted, false);
await s.call('GET', '/providers?questionIds=not-a-uuid', undefined, 400, 'none');

s.section('intersection of several Yes lists');
await s.withAdmin(async () => {
  const mk = (tiers) => s.call('POST', '/admin/questions', { question: `Smoke tiers ${stamp}`, stage: 'BEFORE_TRAINER', answerType: 'YES_NO', allowedExperienceOptions: tiers }, 201);
  const basic = (await mk(['PT_UPTO_2Y']))?.data?.id;
  const wide = (await mk(['PT_UPTO_2Y', 'PT_SP_3Y_PLUS']))?.data?.id;
  tempIds.push(basic, wide);
  const both = await find([pre[0].id, wide]);
  s.check('Premium+Elite ∩ Basic+Elite: Elite listed', has(both, made.a.providerId), true);
  s.check('Premium+Elite ∩ Basic+Elite: Basic hidden', has(both, made.b.providerId), false);
  const none = await find([pre[0].id, basic]);
  s.check('no overlap: nobody listed', has(none, made.a.providerId) || has(none, made.b.providerId), false);
  s.check('no overlap: still restricted', none?.meta?.restricted, true);
  // Soft-delete now so the BEFORE_TRAINER set the booking checks is the seeded 4 again.
  await s.call('DELETE', `/admin/questions/${basic}`);
  await s.call('DELETE', `/admin/questions/${wide}`);
});

s.section('booking create with BEFORE_TRAINER answers');
const address = await s.call('POST', '/app/customer/addresses', { label: 'Home', line1: `${stamp} Quiz Road`, pincode: made.extra.pin }, 201, 'customer');
addressIds.push(address?.data?.id);
const base = { serviceId: svc, addressId: address?.data?.id, sessionDate: day(3), fromMinute: 9 * 60 };
const yes = answersFor(pre, { [pre[0].id]: { answer: 'Yes' } });

const short = await s.call('POST', '/app/customer/bookings', { ...base, instructorId: made.a.providerId, answers: yes.slice(0, 2) }, 400, 'customer');
s.check('missing answers named per question', short?.error?.details?.map((e) => e.field), [`questions.${pre[2].id}`, `questions.${pre[3].id}`]);
const noDetail = answersFor(pre, { [pre[2].id]: { answer: 'Yes' } });
const nd = await s.call('POST', '/app/customer/bookings', { ...base, instructorId: made.a.providerId, answers: noDetail }, 400, 'customer');
s.check('Yes without details refused on details', nd?.error?.details?.[0]?.field, 'answers[2].details');
const tier1 = await s.call('POST', '/app/customer/bookings', { ...base, instructorId: made.b.providerId, answers: yes }, 400, 'customer');
s.check('Yes + a tier-1 trainer refused', tier1?.error?.details?.[0]?.field, 'instructorId');

const booked = await s.call('POST', '/app/customer/bookings', { ...base, instructorId: made.a.providerId, answers: yes }, 201, 'customer');
bookingIds.push(booked?.data?.id);
const plain = await s.call('POST', '/app/customer/bookings', { ...base, fromMinute: 12 * 60, instructorId: made.b.providerId }, 201, 'customer');
bookingIds.push(plain?.data?.id);
s.check('answers optional for now', Boolean(plain?.data?.id), true);
await s.cleanup(async (db) => {
  const saved = await db.bookingQuestionAnswer.findMany({ where: { bookingId: booked?.data?.id } });
  s.check('4 answers saved with the booking', saved.length, 4);
  s.check('question text copied', saved.find((r) => r.questionId === pre[0].id)?.questionText, pre[0].question);
  s.check('Yes stored canonical', saved.find((r) => r.questionId === pre[0].id)?.answer, 'Yes');
});

s.section('POST /app/bookings/:id/answers');
const path = `/app/bookings/${booked?.data?.id}/answers`;
const multi = post.find((q) => q.answerType === 'MULTI_CHOICE');
const detail = () => s.call('GET', `/app/customer/bookings/${booked?.data?.id}`, undefined, 200, 'customer');
s.check('afterBookingAnswered false before', (await detail())?.data?.afterBookingAnswered, false);
const half = await s.call('POST', path, { answers: answersFor(post).slice(0, 3) }, 400, 'customer');
s.check('incomplete refused', half?.error?.details?.length, 5);
const bad = await s.call('POST', path, { answers: answersFor(post, { [multi.id]: { answer: ['Not a choice'] } }) }, 400, 'customer');
s.check('unknown choice refused on that answer', String(bad?.error?.details?.[0]?.field).endsWith('.answer'), true);
await s.call('POST', path, { answers: answersFor(pre) }, 400, 'customer');
const ok = await s.call('POST', path, { answers: answersFor(post) }, 201, 'customer');
s.check('8 answers back', ok?.data?.length, 8);
s.check('afterBookingAnswered true after', (await detail())?.data?.afterBookingAnswered, true);
s.check('choices handed back as a list', ok?.data?.find((r) => r.questionId === multi.id)?.choices, [multi.options[0]]);
const two = [multi.options[0], multi.options[1]];
const re = await s.call('POST', path, { answers: answersFor(post, { [multi.id]: { answer: two } }) }, 201, 'customer');
s.check('re-sending replaces, still 8', re?.data?.length, 8);
s.check('the new choices', re?.data?.find((r) => r.questionId === multi.id)?.choices, two);
await s.call('POST', '/app/bookings/not-a-uuid/answers', { answers: answersFor(post) }, 400, 'customer');
await s.noToken('POST', path, { answers: answersFor(post) });

await s.loginCustomer();
const idor = await s.call('POST', path, { answers: answersFor(post) }, 404, 'customer');
s.check("another customer's booking is a 404", s.errorCode(idor), 'NOT_FOUND');

s.section('cleanup');
await s.cleanup((db) => removePair(db, made, addressIds.filter(Boolean), bookingIds.filter(Boolean), tempIds.filter(Boolean)));
s.done();
