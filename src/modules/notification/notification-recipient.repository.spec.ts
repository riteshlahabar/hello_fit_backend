import type { PrismaService } from '../../prisma/prisma.service';
import type { AdminTarget } from './emit-input';
import { NotificationRecipientRepository } from './notification-recipient.repository';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

describe('NotificationRecipientRepository.findAdminRecipients', () => {
  const whereFor = async (target?: AdminTarget) => {
    const findMany = jest.fn().mockResolvedValue([]);
    const repo = new NotificationRecipientRepository({
      adminUser: { findMany },
    } as unknown as PrismaService);
    await repo.findAdminRecipients(target);
    return findMany.mock.calls[0][0].where;
  };
  const active = { status: 'ACTIVE', deletedAt: null };

  it('is every active admin without a target', async () => {
    expect(await whereFor()).toEqual(active);
  });

  it('is one admin with an id', async () => {
    expect(await whereFor({ adminUserId: 'admin-1' })).toEqual({
      ...active,
      id: 'admin-1',
    });
  });

  it('is the holders of a permission, and Super Admin', async () => {
    const where = await whereFor({ permission: 'support:view' });
    expect(where).toMatchObject(active);
    expect(where.role.OR).toEqual([
      { slug: 'super-admin' },
      {
        rolePermissions: {
          some: { permission: { module: 'support', action: 'view' } },
        },
      },
    ]);
  });
});
