import { AdminUserChecksService } from './admin-user-checks.service';
import type { AdminRoleRepository } from './admin-role.repository';
import type { AdminUserRepository } from './admin-user.repository';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const TX = 'the locked transaction';

function setup(slug: string | null, others: number) {
  const repo = {
    whileSuperAdminsStay: jest.fn((body: (tx: unknown) => unknown) => body(TX)),
    find: jest.fn().mockResolvedValue(slug && { id: 'a', role: { slug } }),
    countActiveSuperAdmins: jest.fn().mockResolvedValue(others),
    update: jest.fn().mockResolvedValue({ id: 'a' }),
  };
  const checks = new AdminUserChecksService(
    repo as unknown as AdminUserRepository,
    {} as AdminRoleRepository,
  );
  const run = () =>
    checks.updateUnlessLastSuperAdmin('a', { status: 'SUSPENDED' }, 'delete');
  return { repo, run };
}

describe('updateUnlessLastSuperAdmin', () => {
  it('refuses the last super admin and writes nothing', async () => {
    const { repo, run } = setup('super-admin', 0);
    await expect(run()).rejects.toMatchObject({
      response: { code: 'ADMIN_LAST_SUPER_ADMIN' },
    });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('reads, counts and writes in the one locked transaction', async () => {
    const { repo, run } = setup('super-admin', 1);
    await run();
    expect(repo.find).toHaveBeenCalledWith('a', false, TX);
    expect(repo.countActiveSuperAdmins).toHaveBeenCalledWith('a', TX);
    expect(repo.update).toHaveBeenCalledWith('a', { status: 'SUSPENDED' }, TX);
  });

  it('never stops the change of another role', async () => {
    const { repo, run } = setup('support-agent', 0);
    await run();
    expect(repo.update).toHaveBeenCalled();
  });

  it('answers not found when another request deleted it first', async () => {
    const { repo, run } = setup(null, 1);
    await expect(run()).rejects.toMatchObject({ status: 404 });
    expect(repo.update).not.toHaveBeenCalled();
  });
});
