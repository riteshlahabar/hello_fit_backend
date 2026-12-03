/**
 * Experience + certifications -> commission (client, 02-12-2026).
 *
 * The four options are one radio, not two fields: the pick decides which
 * certificates are mandatory and which commission the verification screen
 * suggests. This drives the whole loop through real requests — the option list
 * endpoint, the trainer's pick, the document list it widens, the admin's view
 * of it, and the admin's correction.
 *
 * Run: `npm run smoke:instructor-experience` (needs NODE_ENV=development).
 */
import { smoke } from './smoke-harness.mjs';

const s = smoke();
const { mobile } = await s.loginCustomer();

s.section('the option list is a setting, not four strings in the app');
const options = await s.call(
  'GET',
  '/app/instructor/experience-options',
  undefined,
  200,
  'customer',
);
s.check('four options', options?.data?.length, 4);
s.check('keys in the client order', options?.data?.map((o) => o.key), [
  'PT_UPTO_2Y',
  'PT_2Y_PLUS',
  'PT_SP_1Y_PLUS',
  'PT_SP_3Y_PLUS',
]);
s.check(
  'label verbatim',
  options?.data?.[2]?.label,
  '1+ year with mandatory Personal Trainer and Special Population certifications',
);
s.check('trainer share shown', options?.data?.[3]?.trainerSharePct, 70);
s.check(
  'the platform cut is not published to the trainer',
  options?.data?.some((o) => 'commissionPct' in o),
  false,
);
s.check('two certificates on the higher options', options?.data?.[3]?.certificates, [
  'PERSONAL_TRAINER_CERT',
  'SPECIAL_POPULATION_CERT',
]);
await s.noToken('GET', '/app/instructor/experience-options');

s.section('apply, then re-login so the token carries INSTRUCTOR');
await s.call('POST', '/app/instructor/apply', { name: 'Experience Smoke' }, 201, 'customer');
const sent = await s.call('POST', '/auth/otp/send', { mobile }, 200, 'none');
const verified = await s.call(
  'POST',
  '/auth/otp/verify',
  { mobile, code: sent?.data?.devCode },
  200,
  'none',
);
s.setToken('instructor', verified?.data?.accessToken);

s.section('submission is blocked until the radio is answered');
const fresh = await s.call('GET', '/app/instructor/profile', undefined, 200, 'instructor');
s.check(
  'experience named as missing',
  fresh?.data?.onboarding?.missingProfileFields?.includes('experience'),
  true,
);
s.check(
  'no certificate demanded yet',
  fresh?.data?.onboarding?.requiredDocuments?.includes('PERSONAL_TRAINER_CERT'),
  false,
);

s.section('a Personal-Trainer-only pick demands one certificate');
const basic = await s.call(
  'PATCH',
  '/app/instructor/profile',
  { experienceOption: 'PT_UPTO_2Y' },
  200,
  'instructor',
);
s.check('pick stored', basic?.data?.experienceOption, 'PT_UPTO_2Y');
s.check(
  'Personal Trainer now required',
  basic?.data?.onboarding?.requiredDocuments?.includes('PERSONAL_TRAINER_CERT'),
  true,
);
s.check(
  'Special Population is not',
  basic?.data?.onboarding?.requiredDocuments?.includes('SPECIAL_POPULATION_CERT'),
  false,
);
s.check(
  'and it is listed as missing',
  basic?.data?.onboarding?.missingDocuments?.includes('PERSONAL_TRAINER_CERT'),
  true,
);

s.section('the two higher options demand both');
const dual = await s.call(
  'PATCH',
  '/app/instructor/profile',
  { experienceOption: 'PT_SP_1Y_PLUS' },
  200,
  'instructor',
);
s.check(
  'both required',
  ['PERSONAL_TRAINER_CERT', 'SPECIAL_POPULATION_CERT'].every((t) =>
    dual?.data?.onboarding?.requiredDocuments?.includes(t),
  ),
  true,
);
s.check(
  'both must be verified before approval',
  dual?.data?.onboarding?.unverifiedDocuments?.includes('SPECIAL_POPULATION_CERT'),
  true,
);
s.check(
  'experience no longer missing',
  dual?.data?.onboarding?.missingProfileFields?.includes('experience'),
  false,
);

s.section('a key the setting does not list is refused, naming the field');
const bad = await s.call(
  'PATCH',
  '/app/instructor/profile',
  { experienceOption: 'TIER_9' },
  400,
  'instructor',
);
s.check('field named', bad?.error?.details?.field ?? bad?.details?.field, 'experienceOption');

await s.withAdmin(async () => {
  // The id off the trainer's own profile, not a name search: the admin list
  // filters by stage and a brand-new applicant may not be on its first page.
  const id = dual?.data?.id;
  s.check('trainer found', typeof id, 'string');

  s.section('the verification screen sees the pick and what it suggests');
  const detail = await s.call('GET', `/admin/instructors/${id}`);
  s.check('option echoed', detail?.data?.experience?.option, 'PT_SP_1Y_PLUS');
  s.check('trainer share', detail?.data?.experience?.trainerSharePct, 65);
  s.check('platform cut suggested', detail?.data?.experience?.suggestedCommissionPct, 35);
  s.check('whole list offered for a correction', detail?.data?.experienceOptions?.length, 4);
  s.check(
    'approval blocked on the two certificates',
    detail?.data?.approval?.reasons?.some((r) =>
      r.includes('Special Population certification'),
    ),
    true,
  );

  s.section('the admin may correct the pick and set the commission');
  await s.call('PATCH', `/admin/instructors/${id}`, {
    experienceOption: 'PT_SP_3Y_PLUS',
    commissionPct: 30,
  });
  const corrected = await s.call('GET', `/admin/instructors/${id}`);
  s.check('correction stored', corrected?.data?.experience?.option, 'PT_SP_3Y_PLUS');
  s.check('suggestion follows it', corrected?.data?.experience?.suggestedCommissionPct, 30);
  s.check('commission typed by the admin', Number(corrected?.data?.commissionPct), 30);

  s.section('and is refused the same bad key');
  await s.call('PATCH', `/admin/instructors/${id}`, { experienceOption: 'TIER_9' }, 400);
});

await s.cleanup(async (db) => {
  const user = await db.user.findUnique({ where: { mobile } });
  if (user) await db.user.delete({ where: { id: user.id } });
});

s.done();
