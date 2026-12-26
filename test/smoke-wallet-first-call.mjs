/**
 * The first look at a wallet makes it. Two in the same moment both answer, and
 * so does a refund that lands then (26-12-2026).
 *
 *   npm run smoke:wallet-first-call
 */
import { PAYABLE, securityWorld } from './security-world.mjs';

const ROUNDS = 10;
const { s, db, w, ask, book, settle, cancel, remove } = await securityWorld();
const look = (path = '') => ask(`/app/customer/wallet${path}`, undefined, 'customer', 'GET');
const mine = { where: { customerId: w.customerId } };
const startAgain = async () => {
  await db.walletTransaction.deleteMany({ where: { account: mine.where } });
  await db.walletAccount.deleteMany(mine);
};

try {
  s.section(`${ROUNDS} x six first calls at once`);
  for (let n = 0; n < ROUNDS; n += 1) {
    await startAgain();
    const answers = await Promise.all([look(), look(), look(), look('/transactions'), look('/transactions'), look()]);
    s.check(`round ${n}: all answer`, answers.map((a) => a.status), [200, 200, 200, 200, 200, 200]);
    s.check('one wallet, empty', [await db.walletAccount.count(mine), answers[0].data?.balance], [1, 0]);
  }

  s.section('a refund lands while the wallet is looked at');
  for (let n = 0; n < 5; n += 1) {
    const paid = await book();
    await settle(paid.id);
    await startAgain();
    const answers = await Promise.all([cancel(paid.sessions[0].id), look(), look()]);
    s.check(`round ${n}: neither breaks`, answers.map((a) => a.status), [201, 200, 200]);
    s.check('the money is in it once', [(await look()).data?.balance, (await look('/transactions')).data?.length], [PAYABLE, 1]);
  }
} finally {
  await remove();
}

s.done();
