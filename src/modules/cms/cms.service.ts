import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { STORAGE_PORT, type StoragePort } from '../storage/storage.port';
import { CmsRepository } from './cms.repository';
import { toHomeBannerView, type HomeBannerView } from './cms.view';
import { HOME_BANNER_DEFAULTS } from './home-banner.defaults';
import type { UpdateHomeBannerDto } from './dto/home-banner.dto';

/** Who changed the banner, for the audit trail. Same shape as the catalog's. */
export interface AdminActor {
  adminUserId: string;
  ipAddress?: string;
  requestId?: string;
}

/**
 * The home hero banner (PDF 6.11 Content Management).
 *
 * Rules here, Prisma in the repository, the wire shape in `cms.view`. The
 * image is `CmsImageService`'s job — this service never touches a file.
 *
 * **Every save is a replace.** The admin screen is one form; an optional
 * field left empty means "remove this line", so a patch-style merge would
 * publish text the administrator just deleted.
 */
@Injectable()
export class CmsService {
  constructor(
    private readonly repo: CmsRepository,
    private readonly audit: AuditService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  /** The public read, used by the website and by the admin screen alike. */
  async getHomeBanner(): Promise<HomeBannerView> {
    const row = await this.repo.ensureHomeBanner();
    return toHomeBannerView(row, this.storage);
  }

  async updateHomeBanner(
    dto: UpdateHomeBannerDto,
    actor: AdminActor,
  ): Promise<HomeBannerView> {
    const before = await this.repo.ensureHomeBanner();

    const updated = await this.repo.updateHomeBanner({
      subTitle: dto.subTitle,
      titleLine1: dto.titleLine1,
      titleLine2: dto.titleLine2 ?? null,
      titleHighlight: dto.titleHighlight ?? null,
      description: dto.description,
      primaryLabel: dto.primaryLabel,
      primaryHref: dto.primaryHref,
      secondaryLabel: dto.secondaryLabel ?? null,
      secondaryHref: dto.secondaryHref ?? null,
      reviewText: dto.reviewText ?? null,
      reviewStars: dto.reviewStars,
      sideSubTitle: dto.sideSubTitle ?? null,
      sideTitleLine1: dto.sideTitleLine1 ?? null,
      sideTitleLine2: dto.sideTitleLine2 ?? null,
      sideDescription: dto.sideDescription ?? null,
      isActive: dto.isActive ?? true,
      updatedBy: { connect: { id: actor.adminUserId } },
    });

    await this.record('site_banner.updated', before, updated, actor);
    return toHomeBannerView(updated, this.storage);
  }

  /**
   * Back to the copy the site shipped with. The uploaded image is kept: the
   * administrator asked to undo their wording, not to lose a photograph that
   * may be the only copy anyone has.
   */
  async resetHomeBanner(actor: AdminActor): Promise<HomeBannerView> {
    const before = await this.repo.ensureHomeBanner();

    const updated = await this.repo.updateHomeBanner({
      ...HOME_BANNER_DEFAULTS,
      isActive: true,
      updatedBy: { connect: { id: actor.adminUserId } },
    });

    await this.record('site_banner.reset', before, updated, actor);
    return toHomeBannerView(updated, this.storage);
  }

  private async record(
    action: string,
    before: unknown,
    after: { id: string },
    actor: AdminActor,
  ): Promise<void> {
    await this.audit.record({
      adminUserId: actor.adminUserId,
      action,
      entityType: 'SiteBanner',
      entityId: after.id,
      before,
      after,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });
  }
}
