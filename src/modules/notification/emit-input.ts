import type { Prisma } from '../../generated/prisma/client';

/** One event, rendered: the rows that tell of it. */
export interface PreparedNotification {
  outbox: Prisma.NotificationOutboxUncheckedCreateInput[];
  inApp: Prisma.InAppNotificationUncheckedCreateInput[];
}

/** Who should hear about an event. At least one field must be set. */
export interface EmitTarget {
  /** `User.id` directly. */
  userId?: string;
  /** Resolved to its user. Convenient at call sites that hold a profile id. */
  customerId?: string;
  instructorId?: string;
}

/** Some of the admins: those holding a permission, or one by id. */
export type AdminTarget = { permission: string } | { adminUserId: string };

export interface EmitInput {
  /** Values for the template placeholders. */
  data?: Record<string, unknown>;
  /** Overrides the deep link from the template. */
  deepLink?: string;
  /** Who hears it, per audience. Omit an audience to skip it entirely. */
  customer?: EmitTarget;
  instructor?: EmitTarget;
  /**
   * `true` fans out to every active admin; the matrix decides the channels.
   * With a `permission` ("module:action"), only to the admins who hold it;
   * with an `adminUserId`, only to that admin.
   */
  admin?: boolean | AdminTarget;
}
