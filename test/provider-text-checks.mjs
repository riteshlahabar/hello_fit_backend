/** The search box, for `smoke-provider-search.mjs` (26-12-2026): a trainer is found by service, skill or name, capitals or not. */

const q = (words) => `q=${encodeURIComponent(words)}`;

export async function textChecks(s, { made, stamp, listed }) {
  s.section('the search box: services and skills, capitals or not');

  for (const [label, words] of [
    ['a service', `Aerial Hoop ${stamp}`], ['in small letters', `aerial hoop ${stamp}`], ['in capitals', `HOOP ${stamp}`],
    ['a name in capitals', `SMOKE PROVIDER ${stamp}`],
  ]) s.check(label, await listed(`?${q(words)}`), true);

  // Only this trainer's skill holds these words, and no name or service does.
  await s.cleanup((db) => db.instructorProfile.update({ where: { id: made.providerId }, data: { specialisations: ['Aerial', `Prenatal Flow ${stamp}`] } }));
  for (const words of [`Prenatal Flow ${stamp}`, `prenatal flow ${stamp}`, `PRENATAL FLOW ${stamp}`, `flow ${stamp}`]) {
    s.check(`a skill: ${words.replace(stamp, '…')}`, await listed(`?${q(words)}`), true);
  }

  s.check('with the category too', await listed(`?${q(`hoop ${stamp}`)}&categoryId=${made.categoryId}`), true);
  s.check('and with a price it is under', await listed(`?${q(`hoop ${stamp}`)}&maxPrice=900`), true);
  s.check('not with one it is over', await listed(`?${q(`hoop ${stamp}`)}&maxPrice=800`), false);
  s.check('not with a rating they have not', await listed(`?${q(`flow ${stamp}`)}&minRating=5`), false);
  s.check('not in another city', await listed(`?${q(`flow ${stamp}`)}&cityId=${crypto.randomUUID()}`), false);

  s.section('the search box is words, not a query');
  for (const words of ["' OR 1=1 --", `x'); DROP TABLE nothing; --`, '\\', `prenatal%${stamp}`]) {
    s.check(words, await listed(`?${q(words)}`), false);
  }
}

/** Whoever is hidden stays hidden, whatever is typed. */
export async function hiddenTextChecks(s, { made, stamp, listed }) {
  s.section('the search box shows nobody who is hidden');
  const typed = [`hoop ${stamp}`, `prenatal flow ${stamp}`, `smoke provider ${stamp}`];
  const seen = async () => Promise.all(typed.map((words) => listed(`?${q(words)}`)));
  const provider = { where: { id: made.providerId } };
  const offering = { where: { instructorId: made.providerId } };
  const none = [false, false, false];

  const approvedAt = await s.cleanup(async (db) => (await db.instructorService.findFirst(offering)).approvedAt);
  const cases = [
    ['suspended', 'instructorProfile', provider, { status: 'SUSPENDED' }, { status: 'ACTIVE' }],
    ['identity not checked', 'instructorProfile', provider, { kycStatus: 'PENDING' }, { kycStatus: 'VERIFIED' }],
    ['rejected', 'instructorProfile', provider, { onboardingStage: 'REJECTED' }, { onboardingStage: 'APPLIED' }],
    ['deleted', 'instructorProfile', provider, { deletedAt: new Date() }, { deletedAt: null }],
    ['not approved for it', 'instructorService', offering, { approvedAt: null }, { approvedAt }],
    ['switched off for it', 'instructorService', offering, { isActive: false }, { isActive: true }],
    ['service retired', 'service', { where: { id: made.serviceId } }, { isActive: false }, { isActive: true }],
  ];

  for (const [label, table, at, hide, show] of cases) {
    await s.cleanup((db) => db[table].updateMany({ ...at, data: hide }));
    s.check(label, await seen(), none);
    await s.cleanup((db) => db[table].updateMany({ ...at, data: show }));
  }
  s.check('and back again', await seen(), [true, true, true]);

  // One published service, one that is not: the second must not be the reason.
  const extra = await s.cleanup(async (db) => {
    const service = await db.service.create({ data: { categoryId: made.categoryId, name: `Secret Trapeze ${stamp}`, slug: `trapeze-${stamp}`, durationMin: 60, basePrice: 900, commissionPct: 25 } });
    await db.instructorService.create({ data: { instructorId: made.providerId, serviceId: service.id, isActive: true } });
    return service.id;
  });
  s.check('a service they are not approved for does not find them', await listed(`?${q(`trapeze ${stamp}`)}`), false);
  await s.cleanup(async (db) => {
    await db.instructorService.deleteMany({ where: { serviceId: extra } });
    await db.service.delete({ where: { id: extra } });
  });
}
