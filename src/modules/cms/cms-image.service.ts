import { randomUUID } from 'node:crypto';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { extensionFor } from '../instructor/instructor-files';
import type { UploadedFileLike } from '../instructor/instructor-actor';
import {
  PUBLIC_KEY_PREFIX,
  STORAGE_PORT,
  type StoragePort,
} from '../storage/storage.port';
import { AuditService } from '../audit/audit.service';
import { CmsRepository } from './cms.repository';
import { toHomeBannerView, type HomeBannerView } from './cms.view';
import type { AdminActor } from './cms.service';

/** A background photograph, nothing else. No PDF, no SVG. */
const BANNER_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * 5 MB. Generous for a hero photograph at 2000px wide and small enough that
 * nobody publishes a 40 MB camera original onto the home page by accident.
 */
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * The banner's image. Split from `CmsService` because a file is a different
 * job from a form: this one validates bytes, writes to the storage port and
 * sweeps the replaced object up afterwards.
 *
 * The key goes under `PUBLIC_KEY_PREFIX` — the second thing to do so after a
 * provider's profile photo (see `storage.port.ts`). A home-page background is
 * fetched by anonymous visitors and cached hard by every browser and CDN in
 * front of it, so a 15-minute signature would break the page, not protect it.
 * Safety comes from the UUID in the key and from the three types above.
 */
@Injectable()
export class CmsImageService {
  private readonly logger = new Logger(CmsImageService.name);

  constructor(
    private readonly repo: CmsRepository,
    private readonly audit: AuditService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async replaceHomeBannerImage(
    file: UploadedFileLike | undefined,
    actor: AdminActor,
  ): Promise<HomeBannerView> {
    const image = this.assertUsable(file);

    const banner = await this.repo.ensureHomeBanner();
    const previousKey = banner.imageKey;

    const key =
      `${PUBLIC_KEY_PREFIX}cms/home-hero/` +
      `${randomUUID()}${extensionFor(image.mimetype)}`;
    await this.storage.put({
      key,
      body: image.buffer,
      contentType: image.mimetype,
    });

    const updated = await this.repo.updateHomeBanner({
      imageKey: key,
      updatedBy: { connect: { id: actor.adminUserId } },
    });

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'site_banner.image_replaced',
      entityType: 'SiteBanner',
      entityId: updated.id,
      before: { imageKey: previousKey },
      after: { imageKey: key },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    await this.discard(previousKey);
    return toHomeBannerView(updated, this.storage);
  }

  /** Back to the website's built-in picture. */
  async removeHomeBannerImage(actor: AdminActor): Promise<HomeBannerView> {
    const banner = await this.repo.ensureHomeBanner();
    const previousKey = banner.imageKey;

    const updated = await this.repo.updateHomeBanner({
      imageKey: null,
      updatedBy: { connect: { id: actor.adminUserId } },
    });

    await this.audit.record({
      adminUserId: actor.adminUserId,
      action: 'site_banner.image_removed',
      entityType: 'SiteBanner',
      entityId: updated.id,
      before: { imageKey: previousKey },
      after: { imageKey: null },
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });

    await this.discard(previousKey);
    return toHomeBannerView(updated, this.storage);
  }

  private assertUsable(file: UploadedFileLike | undefined): UploadedFileLike {
    if (!file?.buffer?.length) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Choose a banner image to upload',
      });
    }

    if (!BANNER_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException({
        code: ErrorCode.DOCUMENT_TYPE_NOT_ALLOWED,
        message: 'The banner image must be a JPG, PNG or WEBP file',
      });
    }

    if (file.size > MAX_BYTES) {
      throw new BadRequestException({
        code: ErrorCode.DOCUMENT_TOO_LARGE,
        message: 'The banner image must be 5 MB or smaller',
      });
    }

    return file;
  }

  /**
   * Removes the object the new upload replaced. A failure here is logged and
   * swallowed: the row already points at the new image, and refusing the save
   * because an old file would not delete helps nobody.
   */
  private async discard(key: string | null): Promise<void> {
    if (!key) return;
    try {
      await this.storage.remove(key);
    } catch (error) {
      this.logger.warn(
        `Could not remove the replaced banner image ${key}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
