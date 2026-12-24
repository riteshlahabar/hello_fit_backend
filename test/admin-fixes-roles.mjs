/** Nobody gives, or takes over, more than they have (24-12-2026). */
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';

const USERS = '/admin/admin-users';
const ROLES = '/admin/roles';

export async function assertRoles(s, tag) {
  const password = `Smoke!${randomUUID()}`;
  const email = (name) => `fix-${name}-${tag}@hellofit.test`;
  const w = await s.cleanup((db) => makeWorld(db, tag, email, password));
  const signIn = async (who, name) => {
    const seen = await s.call('POST', '/admin/auth/login', { email: email(name), password }, 200, 'none');
    s.setToken(who, seen?.data?.accessToken);
  };
  const says = (label, res, text) => s.check(label, String(res?.error?.message).includes(text), true);

  try {
    await signIn('creator', 'creator');
    await signIn('manager', 'manager');
    const creator = (m, p, b, e) => s.call(m, p, b, e, 'creator');
    const manager = (m, p, b, e) => s.call(m, p, b, e, 'manager');
    const fresh = (name, roleId) => ({ email: email(name), name: `Fix ${name}`, password, roleId });

    s.section('1. only admins:create');
    const no = await creator('POST', USERS, fresh('x', w.accounts.id), 403);
    says('the refusal names the role and the permission', no, `Fix accounts ${tag}: it has permissions you do not have (earnings view)`);
    await creator('POST', USERS, fresh('x', w.top.id), 403);
    const made = await creator('POST', USERS, fresh('same', w.creator.id), 201);
    await creator('POST', USERS, fresh('empty', w.empty.id), 201);
    await creator('POST', ROLES, { name: `Fix up ${tag}`, slug: `fix-up-${tag}`, permissionIds: [w.perm.earnings] }, 403);
    await creator('POST', ROLES, { name: `Fix ok ${tag}`, slug: `fix-ok-${tag}`, permissionIds: [w.perm.create] }, 201);

    s.section('1. every admins permission, and nothing else');
    await manager('PATCH', `${USERS}/${made?.data?.id}`, { roleId: w.accounts.id }, 403);
    await manager('PATCH', `${USERS}/${made?.data?.id}`, { roleId: w.empty.id });
    for (const [method, path, body] of [
      ['PATCH', '', { name: 'Taken' }],
      ['PATCH', '', { roleId: w.empty.id }],
      ['POST', '/password', { password: `${password}x` }],
      ['POST', '/status', { status: 'SUSPENDED', reason: 'smoke' }],
      ['DELETE', '', undefined],
    ]) {
      const res = await manager(method, `${USERS}/${w.accountsId}${path}`, body, 403);
      says(`${method} ${path} says why`, res, 'You cannot change this account');
    }
    await signIn('accounts', 'accounts');
    s.check('the stronger account still signs in', s.getToken('accounts').length > 20, true);

    s.section('1. roles');
    const set = (id, ids, e) => manager('PUT', `${ROLES}/${id}/permissions`, { permissionIds: ids }, e);
    says('own role too', await set(w.manager.id, [...w.admins, w.perm.earnings], 403), 'You cannot give permissions you do not have: earnings view');
    await set(w.empty.id, [w.perm.earnings], 403);
    await set(w.empty.id, [w.perm.create]);
    await set(w.accounts.id, [w.perm.earnings, w.perm.create]);
    const roles = (await manager('GET', ROLES))?.data ?? [];
    const canGive = (id) => roles.find((r) => r.id === id)?.canGive;
    s.check('role list marks what may be given', [w.top, w.accounts, w.manager, w.empty].map((r) => canGive(r.id)), [false, false, true, true]);
    s.check('and carries no permission list', roles.some((r) => 'rolePermissions' in r), false);
    const all = (await manager('GET', `${ROLES}/permissions`))?.data ?? [];
    s.check('the catalogue marks the same', all.filter((p) => p.canGive).every((p) => p.module === 'admins'), true);
    s.check('and the rest are off', all.find((p) => p.id === w.perm.earnings)?.canGive, false);

    s.section('1. a super admin gives any, and the last one stays');
    await s.call('POST', USERS, fresh('acc2', w.accounts.id), 201);
    await s.call('PATCH', `${USERS}/${w.accountsId}`, { roleId: w.top.id });
    s.check('every role may be given', ((await s.call('GET', ROLES))?.data ?? []).every((r) => r.canGive), true);
    await s.call('PATCH', `${USERS}/${w.accountsId}`, { roleId: w.accounts.id });
    const me = (await s.call('GET', `${USERS}/me`))?.data;
    await s.call('PATCH', `${USERS}/${me?.id}`, { roleId: w.empty.id }, 403);
    await s.call('POST', `${USERS}/${me?.id}/status`, { status: 'SUSPENDED' }, 403);
    await s.call('DELETE', `${USERS}/${me?.id}`, undefined, 403);
  } finally {
    await s.cleanup((db) => removeWorld(db, tag));
  }
}

async function makeWorld(db, tag, email, password) {
  const top = await db.role.findFirstOrThrow({ where: { slug: 'super-admin' } });
  const admins = await db.permission.findMany({ where: { module: 'admins' } });
  const earnings = await db.permission.findFirstOrThrow({ where: { module: 'earnings', action: 'view' } });
  const create = admins.find((p) => p.action === 'create').id;
  const role = (name, ids) => db.role.create({
    data: { name: `Fix ${name} ${tag}`, slug: `fix-${name}-${tag}`, rolePermissions: { create: ids.map((permissionId) => ({ permissionId })) } },
  });
  const passwordHash = await bcrypt.hash(password, 10);
  const account = async (name, roleId) => (await db.adminUser.create({ data: { email: email(name), name: `Fix ${name}`, roleId, passwordHash } })).id;
  const w = {
    top,
    admins: admins.map((p) => p.id),
    perm: { create, earnings: earnings.id },
    creator: await role('creator', [create]),
    manager: await role('manager', admins.map((p) => p.id)),
    accounts: await role('accounts', [earnings.id]),
    empty: await role('empty', []),
  };
  await account('creator', w.creator.id);
  await account('manager', w.manager.id);
  return { ...w, accountsId: await account('accounts', w.accounts.id) };
}

async function removeWorld(db, tag) {
  const mine = { email: { endsWith: `-${tag}@hellofit.test` } };
  await db.refreshToken.deleteMany({ where: { adminUser: mine } });
  await db.adminUser.updateMany({ where: mine, data: { createdById: null } });
  await db.adminUser.deleteMany({ where: mine });
  await db.role.deleteMany({ where: { slug: { endsWith: tag } } });
}
