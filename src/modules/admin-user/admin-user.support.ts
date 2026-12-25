import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';

export interface AdminActor {
  adminUserId: string;
  ipAddress?: string;
  requestId?: string;
}

export const BCRYPT_ROUNDS = 10;
export const SUPER_ADMIN_SLUG = 'super-admin';

export function notFound(what: string): never {
  throw new NotFoundException({
    code: ErrorCode.NOT_FOUND,
    message: `${what} not found`,
  });
}

export function selfAction(message: string): never {
  throw new ForbiddenException({
    code: ErrorCode.ADMIN_SELF_ACTION,
    message,
  });
}
