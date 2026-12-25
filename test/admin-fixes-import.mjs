/** Importing the panel's own export, for both question lists (24-12-2026). */
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { uploadTo } from './multipart-upload.mjs';

const TYPES = { csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

export async function assertImport(s, tag) {
  const q = `Fix Q ${tag}`;
  const io = (path) => ({
    export: async (format, query = `q=${encodeURIComponent(tag)}`) => {
      const res = await fetch(`${s.base}${path}/export?format=${format}&${query}`, { headers: { authorization: `Bearer ${s.getToken('admin')}` } });
      return Buffer.from(await res.arrayBuffer());
    },
    import: async (body, format = 'csv', who = 'admin') => {
      const res = await uploadTo(`${path}/import`, s.getToken(who), {}, { body: Buffer.from(body), filename: `q.${format}`, type: TYPES[format] });
      return { ...res, did: [res.status, res.json?.data?.added, res.json?.data?.updated, res.json?.data?.skipped] };
    },
    rows: async () => (await s.call('GET', `${path}?q=${encodeURIComponent(tag)}&limit=100`))?.data ?? [],
  });

  try {
    s.section('4. Mandatory Questions');
    const m = io('/admin/questions');
    const HEAD = 'Question,Stage,Answer type,Options,Tiers shown,Sort order,Active\n';
    const start = `${HEAD}${q} one?,AFTER_BOOKING,YES_NO,,,901,No\n"${q} two, or more?",AFTER_BOOKING,MULTI_CHOICE,A | B,,902,No\n${q} three?,BEFORE_TRAINER,YES_NO,,Premium,903,No\n"-${q} dash?",AFTER_BOOKING,TEXT,,,904,No\n`;
    s.check('four new', (await m.import(start)).did, [200, 4, 0, 0]);
    const first = await m.rows();
    const answered = first.find((r) => r.question === `${q} one?`);
    const booking = await s.cleanup((db) => answerIt(db, answered, tag));
    for (const format of ['csv', 'xlsx']) {
      const res = await m.import(await m.export(format), format);
      s.check(`own ${format} export: nothing added`, res.did, [200, 0, 0, 4]);
      s.check('and it says so', res.json?.message, '0 added, 0 updated, 4 skipped (no change)');
    }
    s.check('the list is untouched', await m.rows(), first);

    const edited = (await m.export('csv')).toString('utf8').replace(`${q} one?,AFTER_BOOKING,YES_NO`, `${q}  ONE?,AFTER_BOOKING,YES_NO_DETAILS`);
    const mixed = await m.import(`${edited}\r\n${q} five?,AFTER_BOOKING,TEXT,,,,No`);
    s.check('one added, one updated, three skipped', mixed.did, [200, 1, 1, 3]);
    const now = (await m.rows()).find((r) => r.id === answered.id);
    s.check('updated in place', [now?.answerType, now?.question], ['YES_NO_DETAILS', `${q}  ONE?`]);
    s.check('its answer is still attached', await s.cleanup((db) => db.bookingQuestionAnswer.count({ where: { questionId: answered.id, bookingId: booking.id } })), 1);
    const short = await m.import(`Question,Stage,Answer type\n${q} three?,BEFORE_TRAINER,YES_NO\n`);
    s.check('columns left out keep their values', short.did, [200, 0, 0, 1]);
    const clash = await m.import(`Question,Stage,Answer type\n${q} three?,BEFORE_TRAINER,TEXT\n`);
    s.check('a type the stored tiers do not fit is refused', [clash.status, clash.json?.error?.details?.[0]?.field], [400, 'allowedExperienceOptions']);
    const twice = await m.import(`${HEAD}${q} six?,AFTER_BOOKING,TEXT,,,,No\n${q} SIX?,AFTER_BOOKING,TEXT,,,,No\n`);
    s.check('a file repeating a question names the row', twice.json?.error?.details, [{ row: 3, field: 'question', message: 'The same question is already in row 2' }]);
    s.check('and writes nothing', (await m.rows()).length, 5);
    const both = await Promise.all([0, 1].map(() => m.import(`${HEAD}${q} seven?,AFTER_BOOKING,TEXT,,,,No\n`)));
    s.check('two imports at once add it once', both.map((r) => r.json?.data?.added).sort(), [0, 1]);

    s.section('4. Training Questions');
    const t = io('/admin/training-questions');
    const T = 'Question,Correct answer,Sort order,Status\n';
    s.check('two new', (await t.import(`${T}${q} alpha?,Yes,901,Inactive\n${q} beta?,No,902,Inactive\n`)).did, [200, 2, 0, 0]);
    s.check('own export: nothing added', (await t.import(await t.export('xlsx'), 'xlsx')).did, [200, 0, 0, 2]);
    s.check('a changed answer updates', (await t.import(`${T}${q} alpha?,No,901,Inactive\n${q} gamma?,No,,Inactive\n`)).did, [200, 1, 1, 0]);
    s.check('three in the list', (await t.rows()).map((r) => [r.question.replace(`${q} `, ''), r.correctAnswer]), [['alpha?', false], ['beta?', false], ['gamma?', false]]);

    s.section('4. add only, without the right to edit');
    await withAdder(s, tag, async () => {
      s.check('a new one is fine', (await m.import(`${HEAD}${q} eight?,AFTER_BOOKING,TEXT,,,,No\n`, 'csv', 'adder')).did, [200, 1, 0, 0]);
      const no = await m.import(`${HEAD}${q} eight?,AFTER_BOOKING,YES_NO,,,,No\n`, 'csv', 'adder');
      s.check('changing one is not', [no.status, String(no.json?.error?.message).includes('only add new')], [403, true]);
      s.check('nor a training question', (await t.import(`${T}${q} beta?,Yes,902,Inactive\n`, 'csv', 'adder')).status, 403);
    });
  } finally {
    await s.cleanup(async (db) => {
      const mine = { question: { contains: tag } };
      await db.booking.deleteMany({ where: { code: `HF-FIX-${tag}` } });
      await db.address.deleteMany({ where: { customer: { name: `Fix ${tag}` } } });
      await db.customerProfile.deleteMany({ where: { name: `Fix ${tag}` } });
      await db.user.deleteMany({ where: { email: `fix-${tag}@hellofit.test` } });
      await db.question.deleteMany({ where: mine });
      await db.trainingQuestion.deleteMany({ where: mine });
    });
  }
}

/** One customer's booking with an answer to `question`. */
async function answerIt(db, question, tag) {
  const user = await db.user.create({ data: { mobile: `9${String(Date.now()).slice(-9)}`, email: `fix-${tag}@hellofit.test` } });
  const customer = await db.customerProfile.create({ data: { userId: user.id, name: `Fix ${tag}`, referralCode: `FX${tag}` } });
  const address = await db.address.create({ data: { customerId: customer.id, label: 'Home', line1: 'Fix Lane', pincode: '411045' } });
  const service = await db.service.findFirstOrThrow();
  return db.booking.create({
    data: {
      code: `HF-FIX-${tag}`, customerId: customer.id, serviceId: service.id, addressId: address.id, grossAmount: 1, payable: 1,
      questionAnswers: { create: { questionId: question.id, questionText: question.question, answer: 'Yes' } },
    },
  });
}

/** An admin who may see and add catalogue rows, not change them. */
async function withAdder(s, tag, run) {
  const email = `fix-adder-${tag}@hellofit.test`;
  const password = `Smoke!${randomUUID()}`;
  const made = await s.cleanup(async (db) => {
    const permissions = await db.permission.findMany({ where: { module: 'catalog', action: { in: ['view', 'create', 'export'] } } });
    const role = await db.role.create({ data: { name: `Fix adder ${tag}`, slug: `fix-adder-${tag}`, rolePermissions: { create: permissions.map((p) => ({ permissionId: p.id })) } } });
    return db.adminUser.create({ data: { email, name: 'Fix adder', roleId: role.id, passwordHash: await bcrypt.hash(password, 10) } });
  });
  try {
    const seen = await s.call('POST', '/admin/auth/login', { email, password }, 200, 'none');
    s.setToken('adder', seen?.data?.accessToken);
    await run();
  } finally {
    await s.cleanup(async (db) => {
      await db.refreshToken.deleteMany({ where: { adminUserId: made.id } });
      await db.adminUser.delete({ where: { id: made.id } });
      await db.role.delete({ where: { id: made.roleId } });
    });
  }
}
