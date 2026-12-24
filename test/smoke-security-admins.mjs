/**
 * Only a super admin manages a super admin (24-12-2026). The caller here holds
 * every `admins:*` permission and is still refused.
 *
 *   npm run smoke:security-admins
 */
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { smoke } from './smoke-harness.mjs';

const s = smoke();
const tag = randomUUID().slice(0, 8);
const PATH = '/admin/admin-users';
const password = `Smoke!${randomUUID()}`;
const email = (name) => `sec-${name}-${tag}@hellofit.test`;

const made = await s.cleanup(async (db) => {
  const top = await db.role.findFirstOrThrow({ where: { slug: 'super-admin' } });
  const permissions = await db.permission.findMany({ where: { module: 'admins' } });
  const role = (name, ids) => db.role.create({
    data: { name: `Sec ${name} ${tag}`, slug: `sec-${name}-${tag}`, rolePermissions: { create: ids.map((permissionId) => ({ permissionId })) } },
  });
  const manager = await role('manager', permissions.map((p) => p.id));
  const plain = await role('plain', []);
  const account = async (name, roleId) => (await db.adminUser.create({
    data: { email: email(name), name: `Sec ${name}`, roleId, passwordHash: await bcrypt.hash(password, 10) },
  })).id;
  return { top, manager, plain, managerId: await account('manager', manager.id), superId: await account('super', top.id), plainId: await account('plain', plain.id) };
});

const signIn = async (who, name) => {
  const seen = await s.call('POST', '/admin/auth/login', { email: email(name), password }, 200, 'none');
  s.setToken(who, seen?.data?.accessToken);
};
const as = (who) => (method, path, body, expect) => s.call(method, `${PATH}${path}`, body, expect, who);
const fresh = (name, roleId) => ({ email: email(name), name: `Sec ${name}`, password, roleId });

try {
  await signIn('manager', 'manager');
  await signIn('super', 'super');
  const manager = as('manager');
  const top = as('super');

  s.section('a manager against a super admin');
  await manager('POST', '', fresh('new', made.top.id), 403);
  await manager('PATCH', `/${made.superId}`, { name: 'Taken' }, 403);
  await manager('PATCH', `/${made.plainId}`, { roleId: made.top.id }, 403);
  await manager('PATCH', `/${made.managerId}`, { roleId: made.top.id }, 403);
  await manager('POST', `/${made.superId}/password`, { password: `${password}x` }, 403);
  await manager('POST', `/${made.superId}/status`, { status: 'SUSPENDED', reason: 'security smoke' }, 403);
  await manager('DELETE', `/${made.superId}`, undefined, 403);
  await signIn('super', 'super');

  s.section('the rest of a manager\'s work is as before');
  await manager('PATCH', `/${made.plainId}`, { name: 'Renamed' }, 200);
  await manager('POST', `/${made.plainId}/password`, { password: `${password}y` }, 200);
  await manager('POST', `/${made.plainId}/status`, { status: 'SUSPENDED', reason: 'security smoke' }, 200);
  await manager('POST', '', fresh('new', made.plain.id), 201);

  s.section('a super admin can do all of it');
  await top('POST', '', fresh('second', made.top.id), 201);
  await top('PATCH', `/${made.plainId}`, { roleId: made.top.id }, 200);
  await top('POST', `/${made.plainId}/password`, { password: `${password}z` }, 200);
  await top('DELETE', `/${made.plainId}`, undefined, 200);
} finally {
  await s.cleanup(async (db) => {
    const mine = { email: { endsWith: `-${tag}@hellofit.test` } };
    await db.refreshToken.deleteMany({ where: { adminUser: mine } });
    await db.adminUser.updateMany({ where: mine, data: { createdById: null } });
    await db.adminUser.deleteMany({ where: mine });
    await db.role.deleteMany({ where: { slug: { endsWith: tag } } });
  });
}

s.done();
