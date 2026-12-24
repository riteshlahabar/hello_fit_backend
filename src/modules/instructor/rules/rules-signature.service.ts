import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '../../../common/errors/error-codes';
import {
  formatDateTime,
  formatDateTimeOrNull,
} from '../../../common/dates/format';
import type { OnboardingStage } from '../../../generated/prisma/enums';
import { SettingsService } from '../../settings/settings.service';
import { STORAGE_PORT, type StoragePort } from '../../storage/storage.port';
import type { UploadedFileLike } from '../instructor-actor';
import { signedUrlFor } from '../instructor-files';
import { InstructorProfileLookup } from '../instructor-profile.lookup';
import { owesSignature } from './rules-signature.gate';
import { RulesSignatureRepository } from './rules-signature.repository';
import { RULES } from './rules-text';
import { assertSignatureImage } from './signature-image';

/**
 * The trainer's signature on the Rules & Regulations (client, 24-12-2026).
 *
 * Handled like a KYC document: the image sits in the private bucket, its key
 * never leaves the server, and only an admin route hands out a link that
 * expires.
 */
@Injectable()
export class RulesSignatureService {
  private readonly logger = new Logger(RulesSignatureService.name);

  constructor(
    private readonly repo: RulesSignatureRepository,
    private readonly lookup: InstructorProfileLookup,
    private readonly settings: SettingsService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  /** The text to read, and when the caller signed this version, if they did. */
  async rulesFor(userId: string) {
    const profile = await this.lookup.requireOwn(userId);
    const signature = await this.repo.findForVersion(profile.id, RULES.version);
    return {
      ...RULES,
      signedAt: formatDateTimeOrNull(signature?.signedAt),
    };
  }

  /**
   * Saves the signature. One per version: a repeat of the same call (a lost
   * answer, a double tap) returns the one on file and changes nothing.
   */
  async sign(
    userId: string,
    rulesVersion: string,
    file: UploadedFileLike | undefined,
  ) {
    const profile = await this.lookup.requireOwn(userId);

    if (rulesVersion !== RULES.version) {
      throw new ConflictException({
        code: ErrorCode.RULES_VERSION_CHANGED,
        message: 'The rules have changed. Read them again and sign.',
      });
    }
    const held = await this.repo.findForVersion(profile.id, rulesVersion);
    if (held) return { signedAt: formatDateTime(held.signedAt) };

    if (!owesSignature(profile.onboardingStage)) {
      throw new ConflictException({
        code: ErrorCode.ONBOARDING_STAGE_LOCKED,
        message: 'This application has already been submitted',
      });
    }
    assertSignatureImage(file);

    const { key } = await this.storage.put({
      key: `instructors/${profile.id}/rules_signature/${randomUUID()}.png`,
      body: file.buffer,
      contentType: 'image/png',
    });

    try {
      const saved = await this.repo.create({
        instructorId: profile.id,
        rulesVersion,
        fileKey: key,
      });
      this.logger.log(`Rules signed instructor=${profile.id}`);
      return { signedAt: formatDateTime(saved.signedAt) };
    } catch (error) {
      // No row points at the file, so it must not stay behind. When a second
      // tap won the race, the row it wrote is the answer.
      await this.storage.remove(key);
      const winner = await this.repo.findForVersion(profile.id, rulesVersion);
      if (winner) return { signedAt: formatDateTime(winner.signedAt) };
      throw error;
    }
  }

  /** Whether the submit gate is met as far as the signature goes. */
  async settled(profile: { id: string; onboardingStage: OnboardingStage }) {
    if (!owesSignature(profile.onboardingStage)) return true;
    return Boolean(await this.repo.findForVersion(profile.id, RULES.version));
  }

  /** The newest signature with a short-lived link, or null: not signed. */
  async forAdmin(instructorId: string) {
    const profile = await this.lookup.requireById(instructorId);
    const signature = await this.repo.findLatest(profile.id);
    if (!signature) return null;

    return {
      signedAt: formatDateTime(signature.signedAt),
      rulesVersion: signature.rulesVersion,
      ...(await signedUrlFor(
        this.storage,
        this.settings.get('onboarding').signedUrlTtlMinutes,
        signature.fileKey,
      )),
    };
  }
}
