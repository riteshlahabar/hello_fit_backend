import { randomBytes } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client';
import type { UserRole } from '../../generated/prisma/enums';

/** The `users` columns a removal reads and the audit row preserves. */
export interface RemovableUser {
  id: string;
  mobile: string;
  email: string | null;
  roles: UserRole[];
}

/** Fits `mobile` (20 chars, unique) and can never be a real number. */
const releasedMobile = () => `del-${randomBytes(8).toString('hex')}`;

/**
 * Frees the mobile and email so the person can register again, and returns
 * the `users` id the deleted profile must hang off from now on.
 *
 * - **Only role:** the row itself is closed and its app sessions end.
 * - **Both roles:** the other one keeps the row, number and login. The deleted
 *   profile moves to a closed placeholder, because `userId` is unique on each
 *   profile table: left in place, it would be found again at the next sign-in
 *   and the person could never get a fresh profile.
 */
export async function releaseAccount(
  tx: Prisma.TransactionClient,
  user: RemovableUser,
  role: UserRole,
  hasOtherProfile: boolean,
): Promise<string> {
  const now = new Date();
  const closed = {
    mobile: releasedMobile(),
    email: null,
    status: 'DELETED' as const,
    deletedAt: now,
  };

  if (hasOtherProfile) {
    const placeholder = await tx.user.create({
      data: { ...closed, roles: [role] },
      select: { id: true },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { roles: { set: user.roles.filter((held) => held !== role) } },
    });
    return placeholder.id;
  }

  await tx.user.update({ where: { id: user.id }, data: closed });
  await tx.refreshToken.updateMany({
    where: { userId: user.id, revokedAt: null },
    data: { revokedAt: now },
  });
  await tx.device.updateMany({
    where: { userId: user.id },
    data: { revokedAt: now, fcmToken: null },
  });
  return user.id;
}
