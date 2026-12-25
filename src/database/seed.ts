/**
 * Seeds the data the system cannot start without: the RBAC matrix, a super
 * admin, the policy settings, language and geography masters, and a starter
 * catalog.
 *
 * Idempotent — every write is an upsert keyed on a natural key, so running it
 * again on an existing database changes nothing. Run with: npm run db:seed
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { seedPermissions, seedRoles, seedSuperAdmin } from './seed-access';
import {
  seedGeography,
  seedLanguages,
  seedReviewCriteria,
} from './seed-masters';
import { seedPricing } from './seed-pricing';
import { seedQuestionnaire } from './seed-questionnaire';
import { seedCommission, seedSettings } from './seed-settings';
import {
  HOME_BANNER_DEFAULTS,
  HOME_HERO_SLUG,
} from '../modules/cms/home-banner.defaults';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/**
 * The home banner's row (PDF 6.11). Created with the copy the website already
 * shows, so seeding changes nothing visible — the screen's purpose is to let
 * the client change it, not to change it for them.
 *
 * `update: {}` for the same reason as the settings: never overwrite wording
 * an administrator has since edited.
 */
async function seedHomeBanner() {
  await prisma.siteBanner.upsert({
    where: { slug: HOME_HERO_SLUG },
    create: { slug: HOME_HERO_SLUG, ...HOME_BANNER_DEFAULTS },
    update: {},
  });
  console.log('  site banner: home-hero');
}

async function main() {
  console.log('Seeding HelloFit...');
  await seedPermissions(prisma);
  await seedRoles(prisma);
  await seedSuperAdmin(prisma);
  await seedSettings(prisma);
  await seedLanguages(prisma);
  await seedGeography(prisma);
  await seedCommission(prisma);
  await seedReviewCriteria(prisma);
  await seedPricing(prisma);
  await seedHomeBanner();
  await seedQuestionnaire(prisma);
  console.log('Done.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
