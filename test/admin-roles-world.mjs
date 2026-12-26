/**
 * What the two admin role suites share: throwaway roles and accounts named
 * after one tag, signing in as them, and removing all of it again.
 */
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';

export const USERS = '/admin/admin-users';
export const ROLES = '/admin/roles';

export function rolesWorld(s) {
  const tag = randomUUID().slice(0, 8);
  const password = `Smoke!${randomUUID()}`;
  const email = (name) => `rules-${name}-${tag}@hellofit.test`;
  const named = (name) => ({ name: `Rules ${name} ${tag}`, slug: `rules-${name}-${tag}` });

  const role = (db, name, permissionIds = []) => db.role.create({
    data: { ...named(name), rolePermissions: { create: permissionIds.map((permissionId) => ({ permissionId })) } },
  });

  const account = async (db, name, roleId) => (await db.adminUser.create({
    data: { email: email(name), name: `Rules ${name}`, roleId, passwordHash: await bcrypt.hash(password, 10) },
  })).id;

  /** Signs in and holds the bearer under the same name. */
  const signIn = async (name, secret = password, expect = 200) => {
    const seen = await s.call('POST', '/admin/auth/login', { email: email(name), password: secret }, expect, 'none');
    if (expect === 200) s.setToken(name, seen?.data?.accessToken);
  };

  const remove = (db) => removeAll(db, tag);

  return { tag, password, email, named, role, account, signIn, remove };
}

async function removeAll(db, tag) {
  const mine = { email: { endsWith: `-${tag}@hellofit.test` } };
  await db.refreshToken.deleteMany({ where: { adminUser: mine } });
  await db.adminUser.updateMany({ where: mine, data: { createdById: null } });
  await db.adminUser.deleteMany({ where: mine });
  // By audit row too: a role that gave its name up no longer carries the tag.
  const made = await db.auditLog.findMany({
    where: { entityType: 'Role', after: { path: ['slug'], string_ends_with: tag } },
    select: { entityId: true },
  });
  await db.role.deleteMany({
    where: { isSystem: false, OR: [{ slug: { endsWith: tag } }, { id: { in: made.map((row) => row.entityId) } }] },
  });
}
