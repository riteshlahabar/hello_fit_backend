/**
 * Bank account and document numbers: encrypted in the database, shown in full
 * to the trainer they belong to and to an admin who may open that trainer, and
 * to nobody else (client, 24-12-2026).
 *
 * Reads the columns back with SQL, because every API response would look right
 * even if nothing were encrypted.
 *
 * Run: `npm run smoke:kyc-encryption` (NODE_ENV=development, and the server
 * needs FIELD_ENCRYPTION_KEY set).
 */
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { BASE, smoke } from './smoke-harness.mjs';
import { uploadTo } from './multipart-upload.mjs';

const s = smoke();
const ACCOUNT = `5010${String(Date.now()).slice(-10)}`;
const PAN = 'ABCPE1234F';
const BANK_PATH = '/app/instructor/bank-account';
const DOCS_PATH = '/app/instructor/documents';
const json = (value) => JSON.stringify(value ?? null);

/** Applies as a trainer, then logs in again so the token carries the role. */
async function trainer(name) {
  const { mobile, token: customerToken } = await s.loginCustomer();
  await s.call('POST', '/app/instructor/apply', { name }, 201, 'customer');
  const { token } = await s.loginCustomer(mobile);
  s.setToken('instructor', token);
  const own = await s.call('GET', '/app/instructor/profile', undefined, 200, 'instructor');
  return { mobile, customerToken, token, id: own?.data?.id };
}

const stored = (instructorId) =>
  s.cleanup(async (db) => ({
    account: (await db.instructorBankAccount.findUnique({ where: { instructorId } }))
      ?.accountNumber,
    document: (await db.document.findFirst({
      where: { ownerId: instructorId, docType: 'PAN', deletedAt: null },
    }))?.number,
  }));

const a = await trainer('Kyc Smoke A');

s.section('the owner saves and reads the number in full');
const put = await s.call('PUT', BANK_PATH, {
  payoutMethod: 'BANK',
  holderName: 'Kyc Smoke',
  bankName: 'HDFC Bank',
  accountNumber: ACCOUNT,
  ifsc: 'HDFC0001234',
}, 200, 'instructor');
s.check('full on save', put?.data?.accountNumber, ACCOUNT);
s.check('masked field unchanged for installed apps',
  put?.data?.accountNumberMasked, `••••${ACCOUNT.slice(-4)}`);
const pan = await uploadTo(DOCS_PATH, a.token, { docType: 'PAN', number: PAN });
s.check('PAN accepted', pan.status, 201);
s.check('PAN full on upload', pan.json?.data?.number, PAN);
const panId = pan.json?.data?.id;

const readsBoth = async (label) => {
  const bank = await s.call('GET', BANK_PATH, undefined, 200, 'instructor');
  const docs = await s.call('GET', DOCS_PATH, undefined, 200, 'instructor');
  s.check(`${label}: account`, bank?.data?.accountNumber, ACCOUNT);
  s.check(`${label}: PAN`, docs?.data?.find((d) => d.id === panId)?.number, PAN);
};
await readsBoth('read back');

s.section('the database holds only ciphertext');
const row = await stored(a.id);
s.check('account encrypted', row.account?.startsWith('enc:v1:'), true);
s.check('PAN encrypted', row.document?.startsWith('enc:v1:'), true);
s.check('neither number is in it', json(row).includes(ACCOUNT) || json(row).includes(PAN), false);

s.section('admin: full on the detail, never on the list or in the audit log');
await s.withAdmin(async (fx) => {
  const detail = await s.call('GET', `/admin/instructors/${a.id}`);
  s.check('account in full', detail?.data?.bankAccount?.accountNumber, ACCOUNT);
  s.check('PAN in full', detail?.data?.documents?.find((d) => d.id === panId)?.number, PAN);

  const list = await s.call('GET', '/admin/instructors?limit=100');
  s.check('list has neither', json(list).includes(ACCOUNT) || json(list).includes(PAN), false);

  const verified = await s.call(
    'POST',
    `/admin/instructors/${a.id}/documents/${panId}/verify`,
    { verifyStatus: 'VERIFIED' },
  );
  s.check('PAN in full after verify', verified?.data?.number, PAN);

  const audit = await s.cleanup((db) =>
    db.auditLog.findMany({ where: { adminUserId: fx.adminUserId } }));
  s.check('audited', audit.length > 0, true);
  s.check('no number in the audit log', json(audit).includes(PAN) || json(audit).includes('enc:v'), false);
});

s.section('an admin without the trainers permission gets nothing');
const role = `kyc-smoke-${Date.now()}`;
const email = `${role}@hellofit.test`;
const password = `Smoke!${randomUUID()}`;
await s.cleanup(async (db) => {
  const made = await db.role.create({ data: { slug: role, name: role } });
  await db.adminUser.create({
    data: { email, name: role, roleId: made.id, passwordHash: await bcrypt.hash(password, 10) },
  });
});
const login = await s.call('POST', '/admin/auth/login', { email, password }, 200, 'none');
s.setToken('admin', login?.data?.accessToken);
await s.call('GET', `/admin/instructors/${a.id}`, undefined, 403);

s.section('a customer, a trainer token on the admin route, and no token');
s.setToken('customer', a.customerToken);
await s.call('GET', BANK_PATH, undefined, 403, 'customer');
await s.call('GET', `/admin/instructors/${a.id}`, undefined, 401, 'instructor');
await s.noToken('GET', BANK_PATH);
await s.noToken('GET', `/admin/instructors/${a.id}`);

s.section('an old plain row still reads');
const setRaw = (instructorId, account, number) =>
  s.cleanup(async (db) => {
    await db.instructorBankAccount.updateMany({
      where: { instructorId }, data: { accountNumber: account },
    });
    await db.document.updateMany({ where: { id: panId }, data: { number } });
  });
await setRaw(a.id, ACCOUNT, PAN);
await readsBoth('plain row');

s.section('a changed value is refused, with a reason and without the ciphertext');
const flip = (v) => v.slice(0, 40) + (v[40] === 'A' ? 'B' : 'A') + v.slice(41);
await setRaw(a.id, flip(row.account), flip(row.document));
const badBank = await s.call('GET', BANK_PATH, undefined, 200, 'instructor');
const badDocs = await s.call('GET', DOCS_PATH, undefined, 200, 'instructor');
s.check('no account', [badBank?.data?.accountNumber, badBank?.data?.accountNumberMasked], [null, null]);
s.check('says why', typeof badBank?.data?.accountNumberError, 'string');
s.check('no PAN', badDocs?.data?.[0]?.number, null);
s.check('says why', typeof badDocs?.data?.[0]?.numberError, 'string');
s.check('no ciphertext', /enc:v/.test(json(badBank) + json(badDocs)), false);
await setRaw(a.id, row.account, row.document);
await readsBoth('restored');

s.section('another trainer cannot reach it');
const b = await trainer('Kyc Smoke B');
const otherBank = await s.call('GET', BANK_PATH, undefined, 200, 'instructor');
s.check('sees no account', otherBank?.data, null);
const otherDocs = await s.call('GET', DOCS_PATH, undefined, 200, 'instructor');
s.check('sees no document', otherDocs?.data, []);
await s.call('GET', `${DOCS_PATH}/${panId}/url`, undefined, 404, 'instructor');
await s.cleanup((db) => db.instructorBankAccount.create({
  data: { instructorId: b.id, payoutMethod: 'BANK', accountNumber: row.account },
}));
const copied = await s.call('GET', BANK_PATH, undefined, 200, 'instructor');
s.check('a copied value does not open on their row', copied?.data?.accountNumber, null);

s.section('the public trainer search has no number');
const search = await fetch(`${BASE}/providers`).then((r) => r.text());
s.check('nothing there', search.includes(ACCOUNT) || search.includes(PAN), false);

await s.cleanup(async (db) => {
  await db.adminUser.deleteMany({ where: { email } });
  await db.role.deleteMany({ where: { slug: role } });
  await db.document.deleteMany({ where: { ownerId: { in: [a.id, b.id] } } });
  await db.user.deleteMany({ where: { mobile: { in: [a.mobile, b.mobile] } } });
});

s.done();
