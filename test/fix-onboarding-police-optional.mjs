/**
 * Makes `POLICE_VERIFICATION` optional in `app_settings.onboarding` (client,
 * 10-12-2026 — every trainer document is compulsory except police
 * verification).
 *
 * `seedSettings()` upserts with `update: {}`, so the change in
 * `settings.defaults.ts` never reaches a database already seeded. Drops the
 * type from `requiredDocuments` and `verificationRequired` and lists it in
 * `optionalDocuments`. Run once per environment, including the VPS. Idempotent.
 */
const { PrismaClient } = await import('../dist/generated/prisma/client.js');
const { PrismaPg } = await import('@prisma/adapter-pg');

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const POLICE = 'POLICE_VERIFICATION';
const row = await db.appSetting.findUnique({ where: { key: 'onboarding' } });

if (!row) {
  console.log('no onboarding override — defaults already apply, nothing to do');
} else {
  const v = row.value;
  const next = {
    ...v,
    requiredDocuments: (v.requiredDocuments ?? []).filter((d) => d !== POLICE),
    verificationRequired: (v.verificationRequired ?? []).filter(
      (d) => d !== POLICE,
    ),
    optionalDocuments: [
      ...new Set([...(v.optionalDocuments ?? []), POLICE]),
    ],
  };
  await db.appSetting.update({
    where: { key: 'onboarding' },
    data: { value: next },
  });
  console.log('requiredDocuments ->', next.requiredDocuments.join(', '));
  console.log('verificationRequired ->', next.verificationRequired.join(', '));
  console.log('optionalDocuments ->', next.optionalDocuments.join(', '));
}

await db.$disconnect();
