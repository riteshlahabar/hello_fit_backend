import { BadRequestException } from '@nestjs/common';
import { experienceOptionKeys } from './experience-options';
import { ErrorCode } from '../../common/errors/error-codes';
import type { ExperiencePolicy } from '../settings/experience.defaults';

/**
 * The one rule the experience radio carries: the key sent must be one the
 * client's list currently admits (client, 02-12-2026).
 *
 * Validated here rather than with a DTO decorator because the list is a
 * **setting** — an `@IsIn([...])` would freeze the four keys into the build,
 * which is exactly what the client asked against. The allowed keys are read at
 * request time, so editing the `experience` row in `app_settings` changes what
 * the endpoint accepts without a release.
 *
 * The message names the field and the refused value, so the app can put the
 * error on the radio group rather than at the top of the form.
 */
export function assertExperienceOption(
  policy: ExperiencePolicy,
  key: string | undefined,
): void {
  if (key === undefined) return;

  const allowed = experienceOptionKeys(policy);
  if (allowed.includes(key)) return;

  throw new BadRequestException({
    code: ErrorCode.VALIDATION_FAILED,
    message: 'Experience: pick one of the listed options',
    details: { field: 'experienceOption', received: key, allowed },
  });
}
