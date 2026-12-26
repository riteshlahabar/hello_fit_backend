/**
 * Admin users and roles, the faults fixed on 26-12-2026: a stronger role is out
 * of reach, one's own password needs the current one, a deleted role gives its
 * name back without its permissions, and deleting is not a status change.
 *
 *   npm run smoke:admin-role-rules
 */
import { BASE, smoke } from './smoke-harness.mjs';
import { ROLES, rolesWorld, USERS } from './admin-roles-world.mjs';

const s = smoke();
const w = rolesWorld(s);

const made = await s.cleanup(async (db) => {
  const admins = (await db.permission.findMany({ where: { module: 'admins' } })).map((p) => p.id);
  const finance = (await db.permission.findFirstOrThrow({ where: { module: 'finance', action: 'view' } })).id;
  const manager = await w.role(db, 'manager', admins);
  const strong = await w.role(db, 'strong', [finance]);
  const weak = await w.role(db, 'weak');
  return {
    admins, finance, manager, strong, weak,
    top: await db.role.findFirstOrThrow({ where: { slug: 'super-admin' } }),
    managerId: await w.account(db, 'manager', manager.id),
    plainId: await w.account(db, 'plain', weak.id),
  };
});

const manager = (method, path, body, expect) => s.call(method, path, body, expect, 'manager');
const permissionsOf = (role) => (role?.data?.rolePermissions ?? []).map((rp) => rp.permissionId);
const code = (label, answer, wanted) => s.check(label, s.errorCode(answer), wanted);

async function strongerRole() {
  s.section('1. a role stronger than the caller');
  const path = `${ROLES}/${made.strong.id}`;
  code('rename', await manager('PATCH', path, { name: `Taken ${w.tag}` }, 403), 'FORBIDDEN');
  await manager('PATCH', path, { description: 'taken' }, 403);
  await manager('PATCH', `${ROLES}/${made.top.id}`, { description: 'taken' }, 403);
  await manager('PUT', `${path}/permissions`, { permissionIds: [] }, 403);
  await manager('PUT', `${path}/permissions`, { permissionIds: made.admins }, 403);
  await manager('DELETE', path, undefined, 403);
  const kept = await s.call('GET', path);
  s.check('it is as it was', [kept?.data?.name, permissionsOf(kept)], [made.strong.name, [made.finance]]);

  s.section('1. what stays allowed');
  await manager('PUT', `${path}/permissions`, { permissionIds: [made.finance, made.admins[0]] });
  await manager('PUT', `${path}/permissions`, { permissionIds: [made.finance] });
  await manager('PATCH', `${ROLES}/${made.weak.id}`, { description: 'by the manager' });
  await manager('PUT', `${ROLES}/${made.weak.id}/permissions`, { permissionIds: made.admins });
  await manager('PUT', `${ROLES}/${made.weak.id}/permissions`, { permissionIds: [] });
  await s.call('PATCH', path, { description: 'by a super admin' });
  await s.call('PUT', `${path}/permissions`, { permissionIds: [] });
  await s.call('DELETE', path);
}

async function ownPassword() {
  s.section('2. own password');
  const next = `${w.password}x`;
  const reset = (id, expect) => manager('POST', `${USERS}/${id}/password`, { password: next }, expect);
  code('refused as a self action', await reset(made.managerId, 403), 'ADMIN_SELF_ACTION');
  await reset(made.managerId.toUpperCase(), 403);
  await w.signIn('manager');
  await reset(made.plainId, 200);
  await w.signIn('plain', next);
  await manager('POST', `${USERS}/me/password`, { currentPassword: 'wrong', newPassword: next }, 400);
  await manager('POST', `${USERS}/me/password`, { currentPassword: w.password, newPassword: next });
  await w.signIn('manager', next);
}

async function usedNames() {
  s.section('3. a deleted role gives its name back');
  const create = (names, permissionIds, expect = 201) => s.call('POST', ROLES, { ...names, permissionIds }, expect);
  const first = await create(w.named('one'), [made.finance]);
  code('a live name', await create({ ...w.named('one'), slug: `rules-x-${w.tag}` }, [], 409), 'DUPLICATE_RESOURCE');
  await s.call('DELETE', `${ROLES}/${first?.data?.id}`);
  const again = await create(w.named('one'), undefined);
  s.check('back with none of its old permissions', permissionsOf(again), []);
  await s.call('DELETE', `${ROLES}/${again?.data?.id}`);
  const third = await create(w.named('one'), [made.admins[0]]);
  s.check('back with only the new ones', permissionsOf(third), [made.admins[0]]);

  const two = await create(w.named('two'), []);
  const rename = (id, name, expect) => s.call('PATCH', `${ROLES}/${id}`, { name }, expect);
  code('renaming to a live name', await rename(two?.data?.id, w.named('one').name, 409), 'DUPLICATE_RESOURCE');
  await rename(two?.data?.id, w.named('two').name, 200);
  await s.call('DELETE', `${ROLES}/${third?.data?.id}`);
  const renamed = await rename(two?.data?.id, w.named('one').name, 200);
  s.check('renaming to a deleted name', renamed?.data?.name, w.named('one').name);

  s.section('3. name held by one deleted role, slug by another');
  for (const name of ['a', 'b']) {
    const role = await create(w.named(name), [made.finance]);
    await s.call('DELETE', `${ROLES}/${role?.data?.id}`);
  }
  const mixed = await create({ name: w.named('a').name, slug: w.named('b').slug }, []);
  s.check('it has both, and no permissions', [mixed?.data?.name, mixed?.data?.slug, permissionsOf(mixed)], [w.named('a').name, w.named('b').slug, []]);

  s.section('3. two at once');
  const base = s.getToken('admin');
  const both = await Promise.all([1, 2].map(() => post(ROLES, w.named('twin'), base)));
  s.check('one is made, one is told', both.sort((a, b) => a - b), [201, 409]);
}

async function deletedStatus() {
  s.section('4. deleting is not a status change');
  const status = (value, expect) => s.call('POST', `${USERS}/${made.plainId}/status`, { status: value }, expect);
  code('refused', await status('DELETED', 400), 'VALIDATION_FAILED');
  s.check('still active', (await s.call('GET', `${USERS}/${made.plainId}`))?.data?.status, 'ACTIVE');
  await status('SUSPENDED', 200);
  await status('ACTIVE', 200);
  await s.call('DELETE', `${USERS}/${made.plainId}`);
  const left = await s.call('GET', `${USERS}?q=${w.email('plain')}`);
  s.check('delete takes it off the list', left?.data?.length, 0);
}

/** A request whose status is an answer, not an assertion. */
async function post(path, body, bearer) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` },
    body: JSON.stringify(body),
  });
  return res.status;
}

try {
  await w.signIn('manager');
  await s.withAdmin(async () => {
    await strongerRole();
    await ownPassword();
    await usedNames();
    await deletedStatus();
    await s.noToken('DELETE', `${ROLES}/${made.weak.id}`);
  });
} finally {
  await s.cleanup(w.remove);
}

s.done();
