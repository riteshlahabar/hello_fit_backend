/** The two services and four packages `smoke-pricing.mjs` prices, and their removal. */

export async function createPricing(db, tag) {
  const category = await db.serviceCategory.create({
    data: { name: `Cat ${tag}`, slug: `cat-${tag}` },
  });

  const service = (name) =>
    db.service.create({
      data: {
        categoryId: category.id,
        name: `${name} ${tag}`,
        slug: `${name.toLowerCase()}-${tag}`,
        durationMin: 60,
        basePrice: 600,
        commissionPct: 25,
      },
    });

  const yoga = await service('Yoga');
  const gym = await service('Gym');

  const monthly = await db.package.create({
    data: {
      name: `Monthly ${tag}`,
      sessionCount: 10,
      validityDays: 30,
      percentAdjust: -15,
      allowedWeekdays: [],
      services: { create: [{ serviceId: yoga.id }] },
    },
  });

  const trial = await db.package.create({
    data: {
      name: `Trial ${tag}`,
      sessionCount: 1,
      validityDays: 7,
      percentAdjust: 20,
      freeSessionCount: 1,
      allowedWeekdays: [],
      services: { create: [{ serviceId: yoga.id }] },
    },
  });

  // What GroupSlab used to do: five people, 30% off, as one package row.
  const group = await db.package.create({
    data: {
      name: `Group of 5 ${tag}`,
      sessionCount: 1,
      persons: 5,
      validityDays: 30,
      percentAdjust: -30,
      allowedWeekdays: [],
      services: { create: [{ serviceId: yoga.id }] },
    },
  });

  const gymOnly = await db.package.create({
    data: {
      name: `GymOnly ${tag}`,
      sessionCount: 5,
      validityDays: 7,
      percentAdjust: 0,
      allowedWeekdays: [],
      services: { create: [{ serviceId: gym.id }] },
    },
  });

  return { category, yoga, gym, monthly, trial, group, gymOnly };
}

export async function removePricing(db, tag, fixture) {
  await db.package.deleteMany({ where: { name: { endsWith: tag } } });
  await db.service.deleteMany({ where: { slug: { endsWith: tag } } });
  await db.serviceCategory.delete({ where: { id: fixture.category.id } });
}
