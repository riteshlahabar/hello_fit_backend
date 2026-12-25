/** Delete, then add the same again; bulk pincodes; retiring an area in use (24-12-2026). */
const M = '/admin/masters';

export async function assertReAdd(s, tag) {
  const add = (what, body, expect = 201) => s.call('POST', `${M}/${what}`, body, expect);
  const drop = (what, id, expect = 200) => s.call('DELETE', `${M}/${what}/${id}`, undefined, expect);
  const get = (what, query) => s.call('GET', `${M}/${what}?${query}`);
  /** Two admins press Save together: one gets the row, the other a clear no. */
  const together = async (label, send) => {
    const seen = (await Promise.all([send(), send()])).map((r) => r.success).sort();
    s.check(`${label}: one of two wins`, seen, [false, true]);
  };
  const post = async (path, body) => {
    const res = await fetch(`${s.base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.getToken('admin')}` },
      body: JSON.stringify(body),
    });
    if (![200, 201, 409].includes(res.status)) s.check(`${path} answers 200, 201 or 409`, res.status, 201);
    return res.json();
  };

  try {
    s.section('2. city and branch');
    const name = `Fix City ${tag}`;
    const city = (await add('cities', { name, state: 'Goa', launchDate: '2026-12-01' }))?.data;
    await drop('cities', city.id);
    const back = (await add('cities', { name, state: 'Goa' }))?.data;
    s.check('the same row, with the new values', [back?.id, back?.isActive, back?.launchDate, back?.deletedAt], [city.id, true, null, null]);
    await add('cities', { name, state: 'Goa' }, 409);
    await drop('cities', city.id);
    await together('city', () => post(`${M}/cities`, { name, state: 'Goa' }));
    await together('city without a state', () => post(`${M}/cities`, { name: `${name} B` }));

    const cityId = city.id;
    const branch = (await add('branches', { name: `Fix Branch ${tag}`, cityId, address: 'Old road' }))?.data;
    await drop('branches', branch.id);
    const branchBack = (await add('branches', { name: `Fix Branch ${tag}`, cityId }))?.data;
    s.check('branch back, old address gone', [branchBack?.id, branchBack?.address], [branch.id, null]);

    s.section('9. an area with active pincodes');
    const area = (await add('areas', { cityId, name: `Fix Area ${tag}`, branchId: branch.id }))?.data;
    const areaId = area.id;
    const other = (await add('areas', { cityId, name: `Fix Other ${tag}` }))?.data;
    await add('pincodes/bulk', { areaId, codes: ['411001', '411002', '411003'] }, 200);
    const no = await drop('areas', areaId, 409);
    s.check('refused with the number', [no?.error?.code, no?.error?.details?.pincodes, no?.error?.message], ['MASTER_IN_USE', 3, 'This area still has 3 active pincodes. Remove them or move them to another area first.']);
    await s.call('PATCH', `${M}/areas/${areaId}`, { isActive: false }, 409);
    const rows = (await get('pincodes', `areaId=${areaId}`))?.data ?? [];
    const id = (code) => rows.find((r) => r.code === code)?.id;
    await drop('pincodes', id('411001'));
    await s.call('PATCH', `${M}/pincodes/${id('411002')}`, { code: '411002', areaId: other.id });
    const one = await drop('areas', areaId, 409);
    s.check('one left reads as one', one?.error?.message, 'This area still has 1 active pincode. Remove it or move it to another area first.');

    s.section('2. pincode, and moving one onto a removed one');
    const again = (await add('pincodes', { code: '411001', areaId }))?.data;
    s.check('the same row again', [again?.id, again?.isActive], [id('411001'), true]);
    await add('pincodes', { code: '411001', areaId }, 409);
    await drop('pincodes', id('411001'));
    await together('pincode', () => post(`${M}/pincodes`, { code: '411001', areaId }));
    await drop('pincodes', id('411001'));
    const there = (await add('pincodes', { code: '411001', areaId: other.id }))?.data;
    const moved = (await s.call('PATCH', `${M}/pincodes/${there.id}`, { areaId }))?.data;
    s.check('moved back to where it was removed from', [moved?.code, moved?.areaId, moved?.deletedAt], ['411001', areaId, null]);
    s.check('and gone from the other area', (await get('pincodes', `areaId=${other.id}&q=411001`))?.data, []);
    await add('pincodes', { code: '411003', areaId: other.id });
    await s.call('PATCH', `${M}/pincodes/${id('411003')}`, { areaId: other.id }, 409);

    s.section('3. bulk add counts what it did');
    await drop('pincodes', moved.id);
    const bulk = (await add('pincodes/bulk', { areaId, codes: ['411001', '411003', '411009', '411009'] }, 200))?.data;
    s.check('removed + new mapped, live one skipped', [bulk?.created, bulk?.skipped, bulk?.duplicatesInRequest], [2, ['411003'], 1]);
    const listed = (await get('pincodes', `areaId=${areaId}`))?.data?.map((r) => [r.code, r.isActive]);
    s.check('all three really are there', listed, [['411001', true], ['411003', true], ['411009', true]]);
    const [x, y] = await Promise.all([0, 1].map(() => post(`${M}/pincodes/bulk`, { areaId, codes: ['411021', '411022'] })));
    s.check('two at once share the two codes', x?.data?.created + y?.data?.created, 2);

    s.section('2. an area comes back without its old pincodes');
    await s.cleanup((db) => db.serviceArea.update({ where: { id: areaId }, data: { isActive: false, deletedAt: new Date() } }));
    const areaBack = (await add('areas', { cityId, name: `Fix Area ${tag}` }))?.data;
    s.check('the same area, no branch', [areaBack?.id, areaBack?.branchId, areaBack?.isActive], [areaId, null, true]);
    s.check('no pincode came with it', (await get('pincodes', `areaId=${areaId}&includeInactive=true`))?.data, []);
    await drop('areas', areaId);
    await together('area', () => post(`${M}/areas`, { cityId, name: `Fix Area ${tag}` }));
    await drop('areas', areaId);
    const held = await s.call('PATCH', `${M}/areas/${other.id}`, { name: `Fix Area ${tag}` }, 409);
    s.check('a rename onto a retired name says so', String(held?.error?.message).includes('retired'), true);
  } finally {
    await s.cleanup(async (db) => {
      const mine = { city: { name: { startsWith: `Fix City ${tag}` } } };
      await db.pincode.deleteMany({ where: { area: mine } });
      await db.serviceArea.deleteMany({ where: mine });
      await db.branch.deleteMany({ where: mine });
      await db.city.deleteMany({ where: mine.city });
    });
  }
}

export async function assertCoupon(s, tag) {
  const C = '/admin/coupons';
  const code = `FIX${tag}`.toUpperCase();
  const body = { code, discountType: 'PERCENT', discountValue: 10, maxDiscount: 100, validFrom: s.day(-1), validTo: s.day(5), usageLimit: 3, perCustomerLimit: 1, description: 'Old' };
  try {
    s.section('2. coupon');
    const first = (await s.call('POST', C, body, 201))?.data;
    await s.cleanup((db) => db.coupon.update({ where: { id: first.id }, data: { usedCount: 2 } }));
    await s.call('DELETE', `${C}/${first.id}`);
    const { maxDiscount: _m, description: _d, perCustomerLimit: _p, ...plain } = body;
    const res = await s.call('POST', C, { ...plain, discountType: 'FLAT', discountValue: 50 }, 201);
    const b = res?.data;
    s.check('same coupon, new values', [b?.id, b?.discountType, b?.maxDiscount, b?.description, b?.perCustomerLimit, b?.isActive], [first.id, 'FLAT', null, null, null, true]);
    s.check('its two uses still count', [b?.usedCount, b?.usageLimit, b?.exhausted], [2, 3, false]);
    s.check('and the admin is told', res?.message, `${code} is back. Its 2 earlier uses still count towards the limits.`);
    await s.call('POST', C, body, 409);
    await s.call('DELETE', `${C}/${first.id}`);
    const full = await s.call('POST', C, { ...body, usageLimit: 2 }, 201);
    s.check('a limit already used up is said', [full?.data?.exhausted, String(full?.message).includes('already fill the total')], [true, true]);
    await s.call('DELETE', `${C}/${first.id}`);
    const spare = (await s.call('POST', C, { ...body, code: `${code}B` }, 201))?.data;
    s.check('a new one is just created', spare?.usedCount, 0);
    const held = await s.call('PATCH', `${C}/${spare.id}`, { code }, 409);
    s.check('a rename onto a retired code says so', String(held?.error?.message).includes('retired coupon'), true);
    const two = await Promise.all([0, 1].map(() => fetch(`${s.base}${C}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.getToken('admin')}` },
      body: JSON.stringify(body),
    }).then((r) => r.status)));
    s.check('two at once: one coupon', two.sort(), [201, 409]);
  } finally {
    await s.cleanup((db) => db.coupon.deleteMany({ where: { code: { startsWith: code } } }));
  }
}
