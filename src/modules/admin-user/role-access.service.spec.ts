import type { RoleAccessRepository } from './role-access.repository';
import { RoleAccessService } from './role-access.service';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const p = (id: string) => ({ id, module: id, action: 'view' });
const ROLE = { id: 'r', name: 'Accounts', slug: 'accounts' };

function setup(isSuperAdmin: boolean, held: string[], inRole: string[] = []) {
  return new RoleAccessService({
    accessOf: () => Promise.resolve({ isSuperAdmin, permissions: held.map(p) }),
    permissionsOf: () => Promise.resolve(inRole.map(p)),
    permissionsByIds: (ids: string[]) => Promise.resolve(ids.map(p)),
  } as unknown as RoleAccessRepository);
}

describe('changing a role', () => {
  it('is refused when the role is stronger, naming why', async () => {
    const access = setup(false, ['admins'], ['admins', 'finance']);
    await expect(access.assertMayChangeRole('me', ROLE)).rejects.toThrow(
      'You cannot change the role Accounts: it has permissions you do not have (finance view).',
    );
  });

  it('is allowed when every permission in it is held', async () => {
    const access = setup(false, ['admins'], ['admins']);
    await expect(
      access.assertMayChangeRole('me', ROLE),
    ).resolves.toBeUndefined();
  });

  it('is for a super admin only when the role is super admin', async () => {
    const top = { ...ROLE, slug: 'super-admin' };
    await expect(
      setup(false, ['admins']).assertMayChangeRole('me', top),
    ).rejects.toThrow('Only a super admin');
    await expect(
      setup(true, []).assertMayChangeRole('me', top),
    ).resolves.toBeUndefined();
  });
});

describe('assertMayTake', () => {
  it('refuses taking away what the caller does not have', async () => {
    const access = setup(false, ['admins']);
    await expect(access.assertMayTake('me', ['finance'])).rejects.toThrow(
      'You cannot take away permissions you do not have: finance view.',
    );
    await expect(
      access.assertMayTake('me', ['admins']),
    ).resolves.toBeUndefined();
  });
});
