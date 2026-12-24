/**
 * The same money cannot move twice (24-12-2026): requests sent together, many
 * times over, because one lucky round proves nothing.
 *
 *   npm run smoke:security-races
 */
import { PAYABLE, PRICE, securityWorld } from './security-world.mjs';

const ROUNDS = Number(process.env.ROUNDS ?? 8);
const { s, db, w, signIn, ask, book, settle, cancel, setWallet, remove } = await securityWorld();
const pay = (bookingId) => ask('/app/customer/payments/wallet', { bookingId });
const statuses = (answers) => answers.map((a) => a.status).sort((a, b) => a - b);
const wallet = async () => Number((await db.walletAccount.findUnique({ where: { customerId: w.customerId } })).balance);
const rows = async (bookingId) => ({
  payments: await db.payment.count({ where: { bookingId, status: 'CAPTURED' } }),
  invoices: await db.invoice.count({ where: { bookingId } }),
  debits: await db.walletTransaction.count({ where: { referenceId: bookingId, direction: 'DEBIT' } }),
  status: (await db.booking.findUnique({ where: { id: bookingId } })).paymentStatus,
  refunds: (await db.refund.findMany({ where: { bookingId } })).map((r) => Number(r.amount)),
});

try {
  await signIn('instructor', w.mobile);

  s.section(`${ROUNDS} x two bookings, money for one`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const [a, b] = [await book(), await book()];
    await setWallet(PAYABLE);
    s.check(`round ${n}`, statuses(await Promise.all([pay(a.id), pay(b.id)])), [201, 400]);
    s.check('one is paid', [(await rows(a.id)).status, (await rows(b.id)).status].sort((x, y) => x.localeCompare(y)), ['PAID', 'UNPAID']);
    s.check('nothing left, nothing owed', await wallet(), 0);
  }

  s.section('two bookings, money for both');
  const pair = [await book(), await book()];
  await setWallet(PAYABLE * 2 + 5);
  s.check('both go through', statuses(await Promise.all(pair.map((b) => pay(b.id)))), [201, 201]);
  s.check('and both are taken', await wallet(), 5);

  s.section(`${ROUNDS} x one booking paid four times`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const a = await book();
    await setWallet(PAYABLE * 4);
    const answers = await Promise.all([pay(a.id), pay(a.id), settle(a.id), pay(a.id)]);
    s.check(`round ${n}: one goes through`, answers.filter((r) => r.status === 201).length, 1);
    const after = await rows(a.id);
    s.check('one invoice', [after.invoices, after.status], [1, 'PAID']);
    s.check('at most one wallet debit, and the balance agrees', [after.debits <= 1, await wallet()], [true, PAYABLE * (4 - after.debits)]);
  }

  s.section(`${ROUNDS} x one session cancelled from every side`);
  for (let n = 0; n < ROUNDS; n += 1) {
    const a = await book({ sessionDate: s.day(5), fromMinute: 720, instructorId: w.trainerId });
    await settle(a.id);
    await setWallet(0);
    const id = a.sessions[0].id;
    const byTrainer = () => ask(`/app/instructor/bookings/${id}/cancel`, { reason: 'security smoke' }, 'instructor');
    const answers = await Promise.all([cancel(id), cancel(id, 'SOURCE'), byTrainer(), cancel(id, 'WALLET')]);
    s.check(`round ${n}: one goes through`, answers.filter((r) => r.status === 201).length, 1);
    s.check('the others are refused, not broken', answers.every((r) => [201, 400, 409].includes(r.status)), true);
    s.check('one refund', (await rows(a.id)).refunds, [PRICE]);
    s.check('no more than the refund and one goodwill', (await wallet()) <= PRICE + 100, true);
  }

  s.section('put back to work after a refund');
  const back = await book();
  await settle(back.id);
  await cancel(back.sessions[0].id);
  await db.bookingSession.update({ where: { id: back.sessions[0].id }, data: { status: 'ASSIGNED' } });
  const again = await cancel(back.sessions[0].id);
  s.check('cancels, and gives nothing more', [again.status, again.data?.refund?.amount, (await rows(back.id)).refunds], [201, 0, [PRICE]]);

  s.section('the admin and the customer together');
  await s.withAdmin(async () => {
    for (let n = 0; n < 4; n += 1) {
      const a = await book();
      await settle(a.id);
      const answers = await Promise.all([
        cancel(a.sessions[0].id),
        ask(`/admin/bookings/${a.id}/cancel`, { reason: 'security smoke' }, 'admin'),
        ask(`/admin/bookings/${a.id}/cancel`, { reason: 'security smoke' }, 'admin'),
      ]);
      s.check(`round ${n}: one goes through`, answers.filter((r) => r.status < 300).length, 1);
      s.check('refused, not broken', answers.every((r) => r.status < 500), true);
      s.check('at most one refund', (await rows(a.id)).refunds.length <= 1, true);
    }
  });
} finally {
  await remove();
}

s.done();
