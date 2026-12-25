/** The policy settings and the global commission rule. Called from `seed.ts`. */
import type { PrismaClient } from '../generated/prisma/client';
import { DEFAULT_SETTINGS } from '../modules/settings/settings.defaults';

export async function seedSettings(prisma: PrismaClient) {
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.appSetting.upsert({
      where: { key },
      create: { key, value, group: 'policy' },
      // Never overwrite a value the client has tuned in admin.
      update: {},
    });
  }
  console.log(`  settings: ${Object.keys(DEFAULT_SETTINGS).length} groups`);
}

export async function seedCommission(prisma: PrismaClient) {
  const existing = await prisma.commissionRule.findFirst({
    where: { scope: 'GLOBAL', isActive: true },
  });

  if (existing) {
    console.log('  commission: global rule already present');
    return;
  }

  await prisma.commissionRule.create({
    data: {
      scope: 'GLOBAL',
      type: 'PERCENT',
      value: DEFAULT_SETTINGS.payout.defaultCommissionPercent,
      effectiveFrom: new Date(),
    },
  });

  console.log(
    `  commission: global ${DEFAULT_SETTINGS.payout.defaultCommissionPercent}%`,
  );
}
