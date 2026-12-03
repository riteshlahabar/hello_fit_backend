import { ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import { ErrorCode } from '../../common/errors/error-codes';

/**
 * What a Register screen typed in, and the one uniqueness rule it can break.
 *
 * Split out of `account-provisioning.ts` when the trainer app's Login /
 * Register screens went in (03-12-2026) — that file was at 224 lines, over the
 * 200-line rule, and these two pieces are about the *form*, while the rest of
 * it is about which rows an account needs.
 */

/**
 * `name` is page 09's two name fields joined by `auth-intent.fullName`,
 * because `instructor_profiles.name` is one column.
 *
 * A plain shape rather than the DTO, so provisioning stays unaware of HTTP: a
 * profile created by a seed or by the admin panel passes the same thing.
 * Absent on the single-door OTP path, which has only a mobile number to go on
 * — that is why `PROFILE_STUB_NAME` still exists.
 */
export interface RegistrationDetails {
  name: string;
  email: string;
}

/**
 * `users.email` is unique, so page 09's Email field can collide.
 *
 * Checked up front rather than caught as a P2002 so the refusal can name the
 * field the form has to highlight. The unique index is still what guarantees
 * it under a race — the insert that follows fails on its own then.
 */
export async function assertEmailFree(
  prisma: PrismaService,
  email: string,
): Promise<void> {
  const taken = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (taken) {
    throw new ConflictException({
      code: ErrorCode.DUPLICATE_RESOURCE,
      message: 'This email is already registered. Please use another.',
      field: 'email',
    });
  }
}
