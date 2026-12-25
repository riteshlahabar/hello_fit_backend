/** One row of the permission catalogue. */
export interface PermissionRef {
  id: string;
  module: string;
  action: string;
}

/** What an admin can do today, read from the database and not the token. */
export interface RoleAccess {
  isSuperAdmin: boolean;
  permissions: PermissionRef[];
}

/** The permissions in `wanted` that this admin does not have. */
export function missingPermissions(
  admin: RoleAccess,
  wanted: PermissionRef[],
): PermissionRef[] {
  if (admin.isSuperAdmin) return [];
  const held = new Set(admin.permissions.map((p) => p.id));
  return wanted.filter((p) => !held.has(p.id));
}

const NAMED = 3;

/** "earnings view, payments view and 4 more", for a refusal. */
export function describePermissions(permissions: PermissionRef[]): string {
  const names = permissions.map((p) =>
    `${p.module} ${p.action}`.replace(/[-_]/g, ' '),
  );
  const rest = names.length - NAMED;
  if (rest > 0) return `${names.slice(0, NAMED).join(', ')} and ${rest} more`;
  return names.join(', ');
}
