/**
 * Support messages (PDF 3.11, US-C16; client 24-12-2026): the website's
 * Contact form, and Admin -> Support Messages.
 *
 *   npm run smoke:support-messages
 */
import ExcelJS from 'exceljs';
import { BASE, smoke } from './smoke-harness.mjs';
import {
  addAdmin,
  createSupportWorld,
  freshIp,
  removeAdmin,
  removeSupportWorld,
  send,
} from './support-messages-world.mjs';

const s = smoke();
const anna = await s.loginCustomer();
const ben = await s.loginCustomer();
const w = await s.cleanup((db) => createSupportWorld(db, [anna.mobile, ben.mobile]));
const [annas, bens] = w.customers;
const PATH = '/admin/support/messages';
const TEXT = 'My trainer did not arrive this morning.';
const visitor = (extra = {}) => ({ name: `Visitor ${w.stamp}`, mobile: '9876543210', topic: 'BOOKING', message: TEXT, ...extra });
const fieldOf = (r) => (Array.isArray(r.details) ? r.details : [])
  .map((d) => (typeof d === 'string' ? d.split(' ')[0] : d.field));
const refused = async (label, body, field, options) => {
  const r = await send(body, options);
  s.check(`${label}: refused`, r.status, 400);
  s.check(`${label}: names the field`, fieldOf(r).includes(field), true);
};
const list = async (query = '') => (await s.call('GET', `${PATH}?q=${w.stamp}${query}`))?.data ?? [];
const as = (token, method, path, body) => fetch(BASE + path, {
  method,
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

const agent = await s.cleanup((db) => addAdmin(db, 'support-agent'));
const accounts = await s.cleanup((db) => addAdmin(db, 'accounts'));
let ids = [];

try {
  s.section('a visitor sends');
  const first = await send(visitor({ bookingRef: bens.code }));
  s.check('accepted', [first.status, first.json.message], [201, 'Message received']);
  s.check('only a number comes back', Object.keys(first.json.data ?? {}), ['number']);
  s.check('number', /^SUP-\d{6,}$/.test(first.json.data?.number), true);
  const unknown = await send(visitor({ bookingRef: 'HF-NOT-REAL' }));
  s.check('an unknown booking ID answers the same', [unknown.status, Object.keys(unknown.json.data), unknown.json.message], [201, ['number'], 'Message received']);
  s.check('email alone is enough', (await send(visitor({ mobile: '', email: 'asha@example.com', topic: 'PAYMENT' }))).status, 201);

  s.section('each refused field');
  await refused('no name', visitor({ name: '  ' }), 'name');
  await refused('long name', visitor({ name: 'x'.repeat(121) }), 'name');
  await refused('name not text', visitor({ name: { a: 1 } }), 'name');
  await refused('no contact', visitor({ mobile: '' }), 'mobile');
  await refused('bad mobile', visitor({ mobile: '12345' }), 'mobile');
  await refused('bad email', visitor({ email: 'asha@' }), 'email');
  await refused('no topic', visitor({ topic: undefined }), 'topic');
  await refused('membership is gone', visitor({ topic: 'MEMBERSHIP' }), 'topic');
  await refused('short message', visitor({ message: 'help' }), 'message');
  await refused('long message', visitor({ message: 'x'.repeat(2001) }), 'message');
  await refused('long booking ID', visitor({ bookingRef: 'x'.repeat(41) }), 'bookingRef');
  await refused('robot', visitor({ hfCheck: 'x' }), 'hfCheck');
  s.check('unknown field', (await send(visitor({ priority: 'High' }))).status, 400);
  s.check('status cannot be sent', (await send(visitor({ status: 'SOLVED' }))).status, 400);

  s.section('a signed-in customer');
  const own = await send(visitor({ name: `Anna ${w.stamp}`, topic: 'REFUND', bookingId: annas.bookingId }), { token: anna.token });
  s.check('own booking', own.status, 201);
  const theirs = await send(visitor({ bookingId: bens.bookingId }), { token: anna.token });
  const none = await send(visitor({ bookingId: '11111111-1111-4111-8111-111111111111' }), { token: anna.token });
  s.check('someone else\'s booking refused', [theirs.status, fieldOf(theirs)], [400, ['bookingId']]);
  s.check('and reads the same as no booking', theirs.json.error, none.json.error);
  await refused('a visitor cannot link one', visitor({ bookingId: annas.bookingId }), 'bookingId');
  s.check('a bad token is not a visitor', (await send(visitor({ bookingId: annas.bookingId }), { token: 'x.y.z' })).status, 401);
  s.check('nor is an admin', (await send(visitor({ bookingId: annas.bookingId }), { token: agent.token })).status, 401);

  s.section('rate limit');
  const ip = freshIp();
  const burst = [];
  for (let i = 0; i < 11; i += 1) burst.push((await send({}, { ip })).status);
  s.check('ten, then refused', [burst.slice(0, 10).every((c) => c === 400), burst[10]], [true, 429]);
  s.check('another address is not', (await send({})).status, 400);

  await s.withAdmin(async () => {
    const formula = `=HYPERLINK("http://x","${w.stamp}")`;
    await send(visitor({ name: formula, topic: 'OTHER', message: '+1 <b>bold</b>, "quoted"\nsecond line' }));

    s.section('the admin table');
    const rows = await list();
    ids = rows.map((r) => r.id);
    s.check('every saved message, newest first', rows.map((r) => r.topic), ['OTHER', 'REFUND', 'PAYMENT', 'BOOKING', 'BOOKING']);
    const byTopic = (topic) => rows.find((r) => r.topic === topic);
    s.check('linked booking', [byTopic('REFUND').booking, byTopic('REFUND').bookingVerified], [annas.code, true]);
    s.check('typed booking is not verified', [rows.at(-1).booking, rows.at(-1).bookingVerified], [bens.code, false]);
    s.check('date', /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(rows[0].createdAt), true);
    s.check('starts as New', rows.every((r) => r.status === 'NEW'), true);

    s.section('filters, search and paging');
    const today = rows[0].createdAt.slice(0, 10);
    s.check('topic', (await list('&topic=PAYMENT')).length, 1);
    s.check('today', (await list(`&from=${today}&to=${today}`)).length, 5);
    s.check('before today', (await list('&to=01-01-2026')).length, 0);
    s.check('from tomorrow', (await list('&from=01-01-2099')).length, 0);
    for (const bad of ['from=2026-12-24', 'from=31-02-2026', 'from=25-12-2026&to=24-12-2026', 'status=OPEN', 'topic=X', 'page=0', 'limit=500']) {
      await s.call('GET', `${PATH}?${bad}`, undefined, 400);
    }
    const find = async (q) => (await s.call('GET', `${PATH}?q=${encodeURIComponent(q)}`))?.data?.map((r) => r.number) ?? [];
    for (const q of [first.json.data.number, 'asha@example.com', annas.code, 'second line']) {
      s.check(`search ${q.slice(0, 6)}`, (await find(q)).length > 0, true);
    }
    s.check('search by number finds that one', (await find(first.json.data.number))[0], first.json.data.number);
    const pages = [];
    for (const page of [1, 2, 3]) pages.push(...(await list(`&limit=2&page=${page}`)));
    s.check('pages hold each row once', pages.map((r) => r.id), ids);
    const meta = (await s.call('GET', `${PATH}?q=${w.stamp}&limit=2`))?.meta;
    s.check('meta', [meta?.total, meta?.pages], [5, 3]);

    s.section('solved and back');
    const target = ids[0];
    const set = (status, expect = 200) => s.call('PATCH', `${PATH}/${target}/status`, { status }, expect);
    s.check('solved', (await set('SOLVED'))?.data?.status, 'SOLVED');
    await set('SOLVED');
    s.check('filter Solved', (await list('&status=SOLVED')).map((r) => r.id), [target]);
    s.check('filter New', (await list('&status=NEW')).length, 4);
    s.check('back to New', (await set('NEW'))?.data?.status, 'NEW');
    await set('OPEN', 400);
    await s.call('PATCH', `${PATH}/11111111-1111-4111-8111-111111111111/status`, { status: 'NEW' }, 404);
    const audit = await s.cleanup((db) => db.auditLog.findMany({ where: { entityId: target }, orderBy: { createdAt: 'asc' } }));
    s.check('each change audited once', audit.map((a) => [a.before.status, a.after.status]), [['NEW', 'SOLVED'], ['SOLVED', 'NEW']]);
    s.check('audit holds the status only', audit.every((a) => Object.keys(a.after).length === 1 && a.adminUserId), true);

    s.section('export');
    const file = (query, token = s.getToken()) => as(token, 'GET', `${PATH}/export?${query}`);
    const csv = await (await file(`format=csv&q=${w.stamp}`)).text();
    s.check('header', csv.replace(/^\uFEFF/, '').split('\r\n')[0], 'Date,Message number,Name,Mobile,Email,Topic,Booking,Message,Status');
    s.check('no cell is a formula', csv.includes(`"'=HYPERLINK`) && csv.includes(`"'+1 <b>`), true);
    s.check('typed booking says so', csv.includes(`${bens.code} (not checked)`), true);
    const xlsx = await file(`format=xlsx&q=${w.stamp}&topic=OTHER`);
    s.check('named by day', /support-messages-\d{2}-\d{2}-\d{4}\.xlsx/.test(xlsx.headers.get('content-disposition')), true);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(await xlsx.arrayBuffer()));
    s.check('xlsx keeps the filter', book.worksheets[0].rowCount, 2);
    s.check('xlsx name is text', book.worksheets[0].getRow(2).getCell(3).value, `'${formula}`);
    s.check('xls refused', (await file('format=xls')).status, 400);

    s.section('who may do what');
    const codes = async (token) => {
      const out = [];
      out.push((await as(token, 'GET', PATH)).status);
      out.push((await as(token, 'PATCH', `${PATH}/${target}/status`, { status: 'NEW' })).status);
      out.push((await file('format=csv', token)).status);
      return out;
    };
    s.check('Support Agent reads and solves', await codes(agent.token), [200, 200, 403]);
    s.check('Accounts may do nothing', await codes(accounts.token), [403, 403, 403]);
    s.check('a customer neither', await codes(anna.token), [401, 401, 401]);
    await s.noToken('GET', PATH);

    s.section('the bell');
    const bell = async (token) => (await (await as(token, 'GET', '/admin/notifications/inbox?limit=100')).json())?.data
      ?.filter((n) => n.title === 'New support message') ?? [];
    const rung = await bell(agent.token);
    s.check('Support Agent is told of each message', rung.length, 5);
    s.check('number and topic only', rung.at(-1)?.body, `${first.json.data.number}: Booking & scheduling. Open Support Messages to read it.`);
    s.check('nothing personal in it', /9876543210|asha@|Visitor/.test(JSON.stringify(rung)), false);
    s.check('Accounts is not told', (await bell(accounts.token)).length, 0);
  });
} finally {
  await s.cleanup(async (db) => {
    await removeSupportWorld(db, w, ids);
    await removeAdmin(db, agent.id);
    await removeAdmin(db, accounts.id);
  });
}

s.done();
