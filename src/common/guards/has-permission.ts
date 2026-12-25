import type { AuthenticatedUser } from '../auth/auth.types';
import { SUPER_ADMIN_SLUG } from './permissions.guard';

/** For a rule inside a route; a whole route uses `@RequirePermissions`. */
export function hasPermission(
  user: AuthenticatedUser,
  permission: string,
): boolean {
  return (
    user.role === SUPER_ADMIN_SLUG || user.permissions.includes(permission)
  );
}
