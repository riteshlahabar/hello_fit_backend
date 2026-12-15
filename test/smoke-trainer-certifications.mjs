/**
 * Multiple certifications — and only certifications (client, 01-12-2026).
 *
 * Every other document type still replaces its predecessor, which is what
 * keeps one PAN scan per provider; `YOGA_CERTIFICATION` appends instead. The
 * two behaviours share one route and one service method, so the pair has to be
 * asserted together or a later change silently turns PAN into a pile too.
 *
 * Run: `npm run smoke:trainer-certifications` (needs NODE_ENV=development).
 */
import { smoke } from './smoke-harness.mjs';
import { uploadTo } from './multipart-upload.mjs';

const s = smoke();
const { mobile } = await s.loginCustomer();

s.section('apply, then re-login so the token carries INSTRUCTOR');
await s.call('POST', '/app/instructor/apply', { name: 'Cert Smoke' }, 201, 'customer');
const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
const verified = await s.call(
  'POST',
  '/auth/otp/verify',
  { mobile, code: sent?.data?.devCode },
  200,
  'none',
);
const token = verified?.data?.accessToken;
s.setToken('instructor', token);

const upload = (docType, extra = {}, options = {}) =>
  uploadTo('/app/instructor/documents', token, { docType, ...extra }, options);

const list = async () =>
  (await s.call('GET', '/app/instructor/documents', undefined, 200, 'instructor'))?.data ?? [];

const certs = async () => (await list()).filter((d) => d.docType === 'YOGA_CERTIFICATION');

s.section('the app is told which types take more than one file');
const profile = await s.call('GET', '/app/instructor/profile', undefined, 200, 'instructor');
s.check(
  'certification is the multi-upload type',
  profile?.data?.onboarding?.multiUploadDocuments,
  ['YOGA_CERTIFICATION'],
);
s.check('and the cap travels with it', profile?.data?.onboarding?.maxDocumentsPerType, 10);
// Page 12's sample sheet prints these rather than keeping its own copy.
s.check('the photo rules are published', profile?.data?.onboarding?.photo?.maxFileSizeMb, 10);
s.check(
  'as image types only',
  profile?.data?.onboarding?.photo?.allowedMimeTypes,
  ['image/jpeg', 'image/png', 'image/webp'],
);

s.section('three certifications stand side by side');
for (const [n, number] of [[1, 'RYT-200'], [2, 'RYT-500'], [3, 'CPT-2024']]) {
  const res = await upload('YOGA_CERTIFICATION', { number }, { filename: `cert${n}.png` });
  s.check(`certificate ${n} accepted`, res.status, 201);
}
const three = await certs();
s.check('all three are on file', three.length, 3);
s.check(
  'and each kept its own number',
  three.map((d) => d.number).sort(),
  ['CPT-2024', 'RYT-200', 'RYT-500'],
);

s.section('a PAN still replaces, so nobody ends up with two');
await upload('PAN', { number: 'ABCDE1234F' }, { filename: 'pan1.png' });
await upload('PAN', { number: 'ZYXWV9876E' }, { filename: 'pan2.png' });
const pans = (await list()).filter((d) => d.docType === 'PAN');
s.check('one PAN only', pans.length, 1);
s.check('and it is the newer one', pans[0]?.number, 'ZYXWV9876E');

s.section('deleting one certificate leaves the others alone');
await s.call(
  'DELETE',
  `/app/instructor/documents/${three[0]?.id}`,
  undefined,
  200,
  'instructor',
);
const two = await certs();
s.check('two left', two.length, 2);
s.check('the right one went', two.some((d) => d.id === three[0]?.id), false);

s.section('a verified certificate does not block adding another');
// The verified-lock exists so a clean police verification cannot be swapped
// after approval. An append replaces nothing, so it must not apply here.
await s.cleanup((db) =>
  db.document.updateMany({
    where: { id: two[0]?.id },
    data: { verifyStatus: 'VERIFIED', verifiedAt: new Date() },
  }),
);
const added = await upload('YOGA_CERTIFICATION', { number: 'RYT-900' }, { filename: 'cert4.png' });
s.check('a fourth is accepted beside a verified one', added.status, 201);
s.check('three now', (await certs()).length, 3);

s.section('but replacing a verified single type is still refused');
await s.cleanup((db) =>
  db.document.updateMany({
    where: { id: pans[0]?.id },
    data: { verifyStatus: 'VERIFIED', verifiedAt: new Date() },
  }),
);
const lockedPan = await upload('PAN', { number: 'QQQQQ1111Q' }, { filename: 'pan3.png' });
s.check('a verified PAN is locked', lockedPan.status, 409);
s.check('and says so', s.errorCode(lockedPan.json), 'DOCUMENT_LOCKED');

s.section('a verified photo can be replaced, and goes back to pending');
const photos = async () => (await list()).filter((d) => d.docType === 'PHOTO');
const photoUrl = async () =>
  (await s.call('GET', '/app/instructor/profile', undefined, 200, 'instructor'))?.data?.photoUrl;
await upload('PHOTO', {}, { filename: 'face1.png' });
const [oldPhoto] = await photos();
const oldUrl = await photoUrl();
await s.cleanup((db) =>
  db.document.updateMany({
    where: { id: oldPhoto?.id },
    data: { verifyStatus: 'VERIFIED', verifiedAt: new Date() },
  }),
);
const newFace = await upload('PHOTO', {}, { filename: 'face2.png' });
s.check('the new photo is accepted', newFace.status, 201);
const faces = await photos();
s.check('one photo on file', faces.length, 1);
s.check('and it is the new one', faces[0]?.id !== oldPhoto?.id, true);
s.check('waiting for admin', faces[0]?.verifyStatus, 'PENDING');
const newUrl = await photoUrl();
s.check('the profile shows the new photo', Boolean(newUrl) && newUrl !== oldUrl, true);

s.section('the cap holds at ten');
for (let n = 4; n <= 10; n += 1) {
  const res = await upload('YOGA_CERTIFICATION', { number: `FILL-${n}` }, { filename: `f${n}.png` });
  s.check(`filler ${n} accepted`, res.status, 201);
}
s.check('ten on file', (await certs()).length, 10);
const eleventh = await upload('YOGA_CERTIFICATION', {}, { filename: 'over.png' });
s.check('the eleventh is refused', eleventh.status, 409);
s.check('still ten on file', (await certs()).length, 10);

s.section('the route is shut without a token');
await s.noToken('GET', '/app/instructor/documents');

await s.cleanup(async (db) => {
  const user = await db.user.findUnique({ where: { mobile } });
  if (user) await db.user.delete({ where: { id: user.id } });
});

s.done();
