/** The language, geography and review-criteria masters. Called from `seed.ts`. */
import type { PrismaClient } from '../generated/prisma/client';

export async function seedLanguages(prisma: PrismaClient) {
  const languages = [
    { code: 'en', name: 'English', isDefault: true },
    { code: 'hi', name: 'Hindi', isDefault: false },
    { code: 'mr', name: 'Marathi', isDefault: false },
  ];

  for (const language of languages) {
    await prisma.language.upsert({
      where: { code: language.code },
      create: language,
      update: { name: language.name },
    });
  }
  console.log(`  languages: ${languages.length}`);
}

export async function seedGeography(prisma: PrismaClient) {
  const city = await prisma.city.upsert({
    where: { name_state: { name: 'Pune', state: 'Maharashtra' } },
    create: { name: 'Pune', state: 'Maharashtra', isActive: true },
    update: {},
  });

  const branch = await prisma.branch.upsert({
    where: { cityId_name: { cityId: city.id, name: 'Pune Head Office' } },
    create: { name: 'Pune Head Office', cityId: city.id },
    update: {},
  });

  const areas = [
    { name: 'Kothrud', pincodes: ['411038'] },
    { name: 'Baner', pincodes: ['411045'] },
    { name: 'Viman Nagar', pincodes: ['411014'] },
  ];

  for (const area of areas) {
    const serviceArea = await prisma.serviceArea.upsert({
      where: { cityId_name: { cityId: city.id, name: area.name } },
      create: { cityId: city.id, name: area.name, branchId: branch.id },
      update: { branchId: branch.id },
    });

    for (const code of area.pincodes) {
      await prisma.pincode.upsert({
        where: { code_areaId: { code, areaId: serviceArea.id } },
        create: { code, areaId: serviceArea.id },
        update: {},
      });
    }
  }

  console.log(`  geography: 1 city, 1 branch, ${areas.length} areas`);
}

/** Review criteria from spec 4.2 and 4.3. Admin-editable afterwards. */
const REVIEW_CRITERIA: Array<{
  direction: 'CUSTOMER_TO_INSTRUCTOR' | 'INSTRUCTOR_TO_CUSTOMER';
  name: string;
  slug: string;
  isMandatory: boolean;
}> = [
  // Customer rates the teacher (public).
  { direction: 'CUSTOMER_TO_INSTRUCTOR', name: 'Punctuality', slug: 'punctuality', isMandatory: true },
  { direction: 'CUSTOMER_TO_INSTRUCTOR', name: 'Knowledge and technique', slug: 'knowledge', isMandatory: true },
  { direction: 'CUSTOMER_TO_INSTRUCTOR', name: 'Communication and guidance', slug: 'communication', isMandatory: false },
  { direction: 'CUSTOMER_TO_INSTRUCTOR', name: 'Professionalism and behaviour', slug: 'professionalism', isMandatory: false },
  { direction: 'CUSTOMER_TO_INSTRUCTOR', name: 'Hygiene and equipment handling', slug: 'hygiene', isMandatory: false },
  // Teacher rates the customer (internal only).
  { direction: 'INSTRUCTOR_TO_CUSTOMER', name: 'Punctuality and readiness', slug: 'readiness', isMandatory: true },
  { direction: 'INSTRUCTOR_TO_CUSTOMER', name: 'Space suitability', slug: 'space', isMandatory: true },
  { direction: 'INSTRUCTOR_TO_CUSTOMER', name: 'Cooperation and follow-through', slug: 'cooperation', isMandatory: false },
  { direction: 'INSTRUCTOR_TO_CUSTOMER', name: 'Behaviour and respect', slug: 'behaviour', isMandatory: false },
  { direction: 'INSTRUCTOR_TO_CUSTOMER', name: 'Safety and comfort of the environment', slug: 'safety', isMandatory: false },
];

export async function seedReviewCriteria(prisma: PrismaClient) {
  let order = 0;

  for (const criteria of REVIEW_CRITERIA) {
    await prisma.reviewCriteria.upsert({
      where: {
        direction_slug: { direction: criteria.direction, slug: criteria.slug },
      },
      create: { ...criteria, sortOrder: order },
      update: { name: criteria.name, isMandatory: criteria.isMandatory },
    });
    order += 1;
  }

  console.log(`  review criteria: ${REVIEW_CRITERIA.length}`);
}
