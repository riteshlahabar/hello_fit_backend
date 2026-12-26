import type { Prisma } from '../../generated/prisma/client';

type Tx = Prisma.TransactionClient;

/** The lock every change to a role's name or slug waits on. */
export const ROLE_NAMES = 'role-names';

/** The role that has this name or slug: a live one first, then a deleted one. */
export function findHolder(tx: Tx, name: string, slug: string) {
  return tx.role.findFirst({
    where: { OR: [{ name }, { slug }] },
    orderBy: { deletedAt: { sort: 'desc', nulls: 'first' } },
  });
}

/**
 * Makes deleted roles let go of a name or slug, which are unique across
 * deleted rows too. What the role was called stays in its `role.deleted`
 * audit row. A live role is never touched.
 */
export async function freeFromDeleted(
  tx: Tx,
  wanted: { name: string; slug?: string },
  keepId: string,
): Promise<void> {
  const { name, slug } = wanted;
  const holders = await tx.role.findMany({
    where: {
      id: { not: keepId },
      deletedAt: { not: null },
      OR: [{ name }, ...(slug === undefined ? [] : [{ slug }])],
    },
    select: { id: true },
  });
  for (const { id } of holders) {
    await tx.role.update({
      where: { id },
      data: { name: `deleted-${id}`, slug: `deleted-${id}` },
    });
  }
}

/**
 * Replaces a role's permissions. Delete-then-insert rather than a diff: the
 * set is small, and a half-applied diff would leave a role with permissions
 * nobody chose.
 */
export async function replacePermissions(
  tx: Tx,
  roleId: string,
  permissionIds: string[],
): Promise<void> {
  await tx.rolePermission.deleteMany({ where: { roleId } });
  if (!permissionIds.length) return;
  await tx.rolePermission.createMany({
    data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
    skipDuplicates: true,
  });
}
