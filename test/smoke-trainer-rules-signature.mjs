/**
 * The Rules & Regulations signature on the last registration step (client,
 * 24-12-2026): read, sign, submit, and who may see the signature.
 *
 * Run: `npm run smoke:trainer-rules-signature` (needs NODE_ENV=development).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { smoke } from './smoke-harness.mjs';
import { uploadTo } from './multipart-upload.mjs';
import { drawPng, signRules, signaturePng } from './signature-fixture.mjs';
import {
  makeApplicant,
  removeAll,
  STORAGE,
  withLimitedAdmin,
} from './rules-signature-world.mjs';

const s = smoke();
const SIGN = '/app/instructor/rules-signature';
const REASON = 'Sign the Rules & Regulations';
const stamp = /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/;
const made = [];
const unsigned = {};

await s.cleanup(async (db) => {
  try {
    const one = await makeApplicant(s, db, made);
    const get = (path, expect = 200) => s.call('GET', path, undefined, expect, 'instructor');
    const submit = (expect) => s.call('POST', '/app/instructor/submit', undefined, expect, 'instructor');
    const refused = async (label, file, status, code) => {
      const r = await signRules(s, one.token, file);
      s.check(label, [r.status, s.errorCode(r.json)], [status, code]);
    };

    s.section('the rules and their version');
    const rules = (await get('/app/instructor/rules'))?.data;
    s.check('title', rules?.title, 'Rules & Regulations');
    s.check('marked as sample', rules?.notice.startsWith('Sample text'), true);
    s.check('6 to 8 rules', rules?.rules.length >= 6 && rules?.rules.length <= 8, true);
    s.check('has a version', rules?.version.length > 0, true);
    s.check('not signed yet', rules?.signedAt, null);

    s.section('submit needs the signature');
    const early = await submit(400);
    s.check('that is the one reason', early?.error?.details, [REASON]);
    const before = (await get('/app/instructor/profile'))?.data?.onboarding;
    s.check('the profile says the same', [before?.canSubmit, before?.blockedBy], [false, [REASON]]);

    s.section('what is refused');
    await refused('blank', { body: drawPng(() => false) }, 400, 'VALIDATION_FAILED');
    await refused('a dot', { body: drawPng((x, y) => x < 9 && y < 9) }, 400, 'VALIDATION_FAILED');
    await refused('over 300 KB', { body: drawPng((x) => x < 90, 600, 300, 0) }, 400, 'DOCUMENT_TOO_LARGE');
    const huge = await signRules(s, one.token, { body: Buffer.alloc(1024 * 1024 + 9) });
    s.check('over 1 MB', huge.status, 413);
    await refused('a PDF named .png', { body: Buffer.from('%PDF-1.7 '.repeat(30)) }, 400, 'DOCUMENT_TYPE_NOT_ALLOWED');
    await refused('an old version', { version: 'old' }, 409, 'RULES_VERSION_CHANGED');
    const none = await uploadTo(SIGN, one.token, { rulesVersion: rules.version }, { body: null });
    s.check('no file', none.status, 400);
    s.check('nothing was saved', await db.instructorRulesSignature.count({ where: { instructorId: one.id } }), 0);
    s.check('and no file was left', existsSync(join(STORAGE, 'instructors', one.id)), false);

    s.section('who is refused');
    s.check('no token', (await uploadTo(SIGN, '', { rulesVersion: rules.version })).status, 401);
    await s.noToken('GET', '/app/instructor/rules');
    const customer = await s.loginCustomer();
    made.push(customer.mobile);
    await s.call('GET', '/app/instructor/rules', undefined, 403, 'customer');
    s.check('a customer', (await uploadTo(SIGN, customer.token, { rulesVersion: rules.version })).status, 403);

    s.section('a real signature is saved, then submit works');
    const signed = await signRules(s, one.token);
    s.check('saved', signed.status, 200);
    s.check('dated dd-mm-yyyy HH:mm:ss', stamp.test(signed.json?.data?.signedAt), true);
    s.check('no key and no link in the answer', Object.keys(signed.json?.data ?? {}), ['signedAt']);
    const again = await signRules(s, one.token);
    s.check('a repeat keeps the first', [again.status, again.json?.data], [200, signed.json?.data]);
    const rows = await db.instructorRulesSignature.findMany({ where: { instructorId: one.id } });
    s.check('one row, with its version', rows.map((r) => r.rulesVersion), [rules.version]);
    const key = rows[0].fileKey;
    s.check('the key is private', key.startsWith(`instructors/${one.id}/rules_signature/`), true);
    s.check('rules now say signed', (await get('/app/instructor/rules'))?.data?.signedAt, signed.json?.data?.signedAt);
    s.check('stage advanced', (await submit(200))?.data?.onboarding?.stage, 'DOCUMENTS_SUBMITTED');

    s.section('trainers already submitted or approved are untouched');
    for (const stage of ['DOCUMENTS_SUBMITTED', 'APPROVED']) {
      const old = await makeApplicant(s, db, made, stage);
      const seen = (await get('/app/instructor/profile'))?.data?.onboarding;
      s.check(`${stage}: not asked`, seen?.blockedBy, []);
      const late = await signRules(s, old.token);
      s.check(`${stage}: cannot sign late`, [late.status, s.errorCode(late.json)], [409, 'ONBOARDING_STAGE_LOCKED']);
      unsigned[stage] = old.id;
    }

    s.section('the admin side');
    const path = (id) => `/admin/instructors/${id}/rules-signature`;
    await s.withAdmin(async () => {
      const view = (await s.call('GET', path(one.id)))?.data;
      s.check('date and version', [view?.signedAt, view?.rulesVersion], [signed.json?.data?.signedAt, rules.version]);
      const image = await fetch(view.url);
      s.check('the link serves the image', [image.status, image.headers.get('content-type')], [200, 'image/png']);
      s.check('byte for byte', Buffer.from(await image.arrayBuffer()).equals(signaturePng()), true);
      s.check('never cached', image.headers.get('cache-control'), 'no-store, private');
      s.check('no signature, no file', (await fetch(view.url.split('?')[0])).status, 403);
      s.check('unsigned reads null', (await s.call('GET', path(unsigned.APPROVED)))?.data, null);
      await s.call('GET', path('00000000-0000-4000-8000-000000000000'), undefined, 404);

      const list = JSON.stringify(await s.call('GET', '/admin/instructors?limit=50'));
      const detail = JSON.stringify(await s.call('GET', `/admin/instructors/${one.id}`));
      s.check('not in the list or the detail', /rules_signature|rulesSignatures/.test(list + detail), false);

      s.section('an admin without the permission, and app tokens');
      await withLimitedAdmin(db, async (weak) => {
        s.check('that admin did log in', weak.length > 20, true);
        s.setToken('weak', weak);
        await s.call('GET', path(one.id), undefined, 403, 'weak');
      });
      await s.call('GET', path(one.id), undefined, 401, 'instructor');
      await s.call('GET', path(one.id), undefined, 401, 'customer');
      await s.noToken('GET', path(one.id));

      s.section('the unsigned submitted trainer can still be approved');
      const move = (id, stage) =>
        s.call('POST', `/admin/instructors/${id}/stage`, { stage, reason: 'Rules smoke' });
      s.check('approved', (await move(unsigned.DOCUMENTS_SUBMITTED, 'APPROVED'))?.data?.onboarding?.stage, 'APPROVED');
      await move(one.id, 'REJECTED');
      await move(one.id, 'APPLIED');
    });

    s.section('sent back for changes');
    s.setToken('instructor', one.token);
    s.check('a signed trainer submits without signing again', (await submit(200))?.data?.onboarding?.stage, 'DOCUMENTS_SUBMITTED');
    await db.instructorProfile.update({ where: { id: one.id }, data: { onboardingStage: 'APPLIED' } });
    await db.instructorRulesSignature.updateMany({ where: { instructorId: one.id }, data: { rulesVersion: 'older' } });
    s.check('but one who signed an older text signs again', (await submit(400))?.error?.details, [REASON]);
  } finally {
    await removeAll(db, made);
  }
});

s.done();
