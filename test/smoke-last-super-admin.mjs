/**
 * Two super admins act on each other at the same moment: one must stay active,
 * whatever the two requests are (26-12-2026).
 *
 * In a held round the test keeps both account rows locked until both requests
 * have arrived, so each has passed any check made before its own write.
 *
 * Needs a database with no other active super admin, and stops without one:
 * with a third account nothing here could ever be the last.
 *
 *   npm run smoke:last-super-admin
 */
import { BASE, smoke } from './smoke-harness.mjs';
import { rolesWorld, USERS } from './admin-roles-world.mjs';

const s = smoke();
const w = rolesWorld(s);
const ACTIVE = { deletedAt: null, status: 'ACTIVE', role: { slug: 'super-admin' } };

const WAYS = {
  suspend: (id) => ['POST', `${USERS}/${id}/status`, { status: 'SUSPENDED' }],
  delete: (id) => ['DELETE', `${USERS}/${id}`],
  demote: (id, plain) => ['PATCH', `${USERS}/${id}`, { roleId: plain }],
};
const ROUNDS = [
  ['suspend', 'suspend'], ['delete', 'delete'], ['demote', 'demote'],
  ['suspend', 'delete'], ['delete', 'demote'], ['demote', 'suspend'],
];

async function send([method, path, body], who) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${s.getToken(who)}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, code: s.errorCode(json) };
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function round(db, made, ways, held) {
  const ids = [made.one, made.two];
  await db.adminUser.updateMany({ where: { id: { in: ids } }, data: { roleId: made.top, status: 'ACTIVE', deletedAt: null } });
  const both = () => Promise.all([
    send(WAYS[ways[0]](made.two, made.plain), 'one'),
    send(WAYS[ways[1]](made.one, made.plain), 'two'),
  ]);

  let answers;
  if (held) {
    const { sent } = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM admin_users WHERE id = ${made.one}::uuid OR id = ${made.two}::uuid FOR UPDATE`;
      const answered = both();
      await pause(400);
      return { sent: answered };
    });
    answers = await sent;
  } else {
    answers = await both();
  }

  const label = `${ways.join(' + ')}${held ? ', held' : ''}`;
  s.check(`${label}: one super admin left`, await db.adminUser.count({ where: ACTIVE }), 1);
  s.check(`${label}: one request passed`, answers.filter((a) => a.status === 200).length, 1);
  const refused = answers.find((a) => a.status !== 200);
  if (held) s.check(`${label}: the other is told why`, refused, { status: 409, code: 'ADMIN_LAST_SUPER_ADMIN' });
}

await s.cleanup(async (db) => {
  if (await db.adminUser.count({ where: ACTIVE })) {
    console.error('another active super admin exists: run this on an empty test database');
    process.exit(1);
  }
  try {
    const top = (await db.role.findFirstOrThrow({ where: { slug: 'super-admin' } })).id;
    const plain = (await w.role(db, 'plain')).id;
    const made = { top, plain, one: await w.account(db, 'one', top), two: await w.account(db, 'two', top) };
    await w.signIn('one');
    await w.signIn('two');

    for (const held of [true, false]) {
      s.section(held ? 'both past the check before either writes' : 'as they come');
      for (const ways of [...ROUNDS, ...ROUNDS]) await round(db, made, ways, held);
    }

    s.section('with a third super admin both pass');
    await db.adminUser.updateMany({ where: { id: { in: [made.one, made.two] } }, data: { roleId: top, status: 'ACTIVE', deletedAt: null } });
    const three = await w.account(db, 'three', top);
    const target = (id) => ['POST', `${USERS}/${id}/status`, { status: 'SUSPENDED' }];
    await w.signIn('three');
    const answers = await Promise.all([send(target(made.one), 'three'), send(target(made.two), 'three')]);
    s.check('both accounts switched off', answers.map((a) => a.status), [200, 200]);
    s.check('the third is left', await db.adminUser.count({ where: { ...ACTIVE, id: three } }), 1);
  } finally {
    await w.remove(db);
  }
});

s.done();
