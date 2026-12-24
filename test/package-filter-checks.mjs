/**
 * `GET /admin/packages?categoryId=&serviceId=` — the list's two dropdowns.
 * Run by smoke-admin-packages, kept apart so neither file passes 200 lines.
 *
 * Two categories, A with two live services and a deleted one, B with one:
 *
 *   One      A1        Two   A2          Mixed   A1 + B1
 *   Hidden   A1, inactive                Orphan  the deleted service only
 */
export async function packageFilterChecks(s, tag) {
  const label = `flt-${tag}`;
  const id = {};

  const seed = async (db) => {
    for (const key of ['A', 'B']) {
      const row = await db.serviceCategory.create({
        data: { name: `Cat ${key} ${label}`, slug: `cat-${key.toLowerCase()}-${label}` },
      });
      id[key] = row.id;
    }

    for (const [key, category, deletedAt] of [
      ['A1', 'A', null],
      ['A2', 'A', null],
      ['B1', 'B', null],
      ['gone', 'A', new Date()],
    ]) {
      const row = await db.service.create({
        data: {
          categoryId: id[category],
          name: `Service ${key} ${label}`,
          slug: `service-${key.toLowerCase()}-${label}`,
          durationMin: 60,
          basePrice: 500,
          commissionPct: 25,
          deletedAt,
        },
      });
      id[key] = row.id;
    }

    for (const [sortOrder, [name, services, isActive]] of [
      ['One', ['A1'], true],
      ['Two', ['A2'], true],
      ['Mixed', ['A1', 'B1'], true],
      ['Hidden', ['A1'], false],
      ['Orphan', ['gone'], true],
    ].entries()) {
      await db.package.create({
        data: {
          name: `${name} ${label}`,
          sessionCount: 1,
          validityDays: 7,
          sortOrder,
          isActive,
          services: { create: services.map((key) => ({ serviceId: id[key] })) },
        },
      });
    }
  };

  const unseed = async (db) => {
    const mine = { name: { contains: label } };
    await db.package.deleteMany({ where: mine });
    await db.service.deleteMany({ where: mine });
    await db.serviceCategory.deleteMany({ where: mine });
  };

  try {
    s.section('category and service filters');
    await s.cleanup(seed);

    await s.withAdmin(async () => {
      /** Asserts the rows, in order, and that `total` counts the same set. */
      const expect = async (what, query, names) => {
        const res = await s.call('GET', `/admin/packages?${query}`);
        s.check(what, res?.data?.map((row) => row.name.replace(` ${label}`, '')), names);
        s.check(`${what}: total`, res?.meta?.total, names.length);
      };

      await expect('category only', `categoryId=${id.A}`, ['One', 'Two', 'Mixed']);
      await expect('the other category', `categoryId=${id.B}`, ['Mixed']);
      await expect('service only', `serviceId=${id.A1}`, ['One', 'Mixed']);
      await expect('both', `categoryId=${id.A}&serviceId=${id.A2}`, ['Two']);
      await expect('category with q', `categoryId=${id.A}&q=mixed`, ['Mixed']);
      await expect('service with q', `serviceId=${id.A1}&q=two`, []);
      // Mixed is sold in A and on B1, but B1 is not a service of A.
      await expect('service of another category', `categoryId=${id.A}&serviceId=${id.B1}`, []);
      await expect('deleted service', `serviceId=${id.gone}`, []);
      await expect('with inactive', `categoryId=${id.A}&includeInactive=true`, [
        'One', 'Two', 'Mixed', 'Hidden',
      ]);

      const paged = await s.call('GET', `/admin/packages?categoryId=${id.A}&limit=2&page=2`);
      s.check('page 2 holds the rest', paged?.data?.length, 1);
      s.check('paging counts the filtered set', paged?.meta, { page: 2, limit: 2, total: 3, pages: 2 });

      s.section('no filter, and bad ids');
      await expect('no filter still finds every active row', `q=${label}`, [
        'One', 'Two', 'Mixed', 'Orphan',
      ]);
      const live = await s.cleanup((db) =>
        db.package.count({ where: { deletedAt: null, isActive: true } }),
      );
      const all = await s.call('GET', '/admin/packages');
      s.check('no filter counts the whole table', all?.meta?.total, live);

      await s.call('GET', '/admin/packages?categoryId=nope', undefined, 400);
      await s.call('GET', '/admin/packages?serviceId=nope', undefined, 400);
    });

    await s.noToken('GET', `/admin/packages?categoryId=${id.A}`);
  } finally {
    await s.cleanup(unseed);
  }
}
