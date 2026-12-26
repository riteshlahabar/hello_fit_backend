/**
 * Many customers in the same moment (25-12-2026): every booking gets its own
 * code, one trainer's time is sold once, and every payment its own invoice.
 *
 *   npm run smoke:booking-races
 */
import { addTrainers, removeTrainers } from './booking-race-world.mjs';
import { securityWorld } from './security-world.mjs';

const MANY = 10;
const ROUNDS = 5;
const { s, db, w, stamp, made, ask, settle, remove } = await securityWorld();
let trainers = [];

/** One booking whose refusal is an answer too. */
const tryBook = async (body) => {
  const answer = await ask('/app/customer/bookings', {
    serviceId: w.serviceId, addressId: w.addressId, fromMinute: 720, ...body,
  });
  if (answer.data?.id) made.push(answer.data.id);
  return answer;
};
const tally = (answers) => answers.map((a) => a.status).sort((a, b) => a - b);
const times = (n, status) => Array.from({ length: n }, () => status);
const holding = (instructorId, offset) => db.bookingSession.count({
  where: { instructorId, sessionDate: new Date(`${s.day(offset)}T00:00:00.000Z`), fromMinute: 720, bookingId: { not: w.bookingId } },
});
const numberOf = (text) => Number(text.split(/[-/]/).pop());
const inARow = (numbers) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
};

try {
  trainers = await addTrainers(db, w, stamp, MANY);

  s.section(`${MANY} bookings at once, ${MANY} trainers`);
  const booked = await Promise.all(trainers.map((t) => tryBook({ instructorId: t.id, sessionDate: s.day(2) })));
  s.check('all go through', tally(booked), times(MANY, 201));
  const codes = booked.filter((b) => b.data?.code).map((b) => b.data.code);
  s.check('each with its own code', new Set(codes).size, MANY);
  s.check('in the usual format, one after the other', [codes.every((c) => /^HF-\d{6,}$/.test(c)), inARow(codes.map(numberOf))], [true, true]);

  s.section(`${ROUNDS} x six customers, one trainer, one time`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const slot = { instructorId: trainers[0].id, sessionDate: s.day(3 + n) };
    const answers = await Promise.all(times(6).map(() => tryBook(slot)));
    s.check(`round ${n}: one booking, five "slot taken"`, tally(answers), [201, ...times(5, 409)]);
    s.check('one session holds the time', await holding(trainers[0].id, 3 + n), 1);
  }

  s.section(`${MANY} payments at once`);
  const paid = await Promise.all(booked.filter((b) => b.data?.id).map((b) => settle(b.data.id)));
  s.check('all are settled', tally(paid), times(MANY, 201));
  const invoices = paid.filter((p) => p.data?.invoice).map((p) => p.data.invoice.invoiceNo);
  s.check('each with its own invoice number', new Set(invoices).size, MANY);
  s.check('in the usual format, one after the other', [invoices.every((i) => /^HF\/\d{4}-\d{2}\/\d{6,}$/.test(i)), inARow(invoices.map(numberOf))], [true, true]);

  s.section('ops and a customer want the same trainer');
  await s.withAdmin(async () => {
    for (let n = 0; n < 3; n += 1) {
      const [one, two] = [await tryBook({ sessionDate: s.day(3 + n) }), await tryBook({ sessionDate: s.day(3 + n) })];
      const place = (b) => ask(`/admin/sessions/${b.data.sessions[0].id}/assign`, { instructorId: trainers[1].id, reason: 'booking races smoke' }, 'admin');
      const answers = await Promise.all([place(one), place(two), tryBook({ instructorId: trainers[1].id, sessionDate: s.day(3 + n) })]);
      s.check(`round ${n}: one of the three`, [answers.filter((a) => a.status < 300).length, answers.filter((a) => a.status === 409).length], [1, 2]);
      s.check('one session holds the time', await holding(trainers[1].id, 3 + n), 1);
    }
  });
} finally {
  await remove(() => removeTrainers(db, trainers, made));
}

s.done();
