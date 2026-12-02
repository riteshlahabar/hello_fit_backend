import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma, SiteBanner } from '../../generated/prisma/client';
import { HOME_BANNER_DEFAULTS, HOME_HERO_SLUG } from './home-banner.defaults';

/** The row plus the admin who last saved it, which the panel displays. */
export type BannerRow = SiteBanner & {
  updatedBy: { id: string; name: string } | null;
};

const WITH_EDITOR = {
  updatedBy: { select: { id: true, name: true } },
} satisfies Prisma.SiteBannerInclude;

/**
 * Prisma access for the banner, and nothing else. The only unusual part is
 * `ensure`: the row is seeded, but a database restored from before this
 * migration would have none, and a missing row must not 404 the home page of
 * a live website. So the first read creates it from the defaults.
 */
@Injectable()
export class CmsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findHomeBanner(): Promise<BannerRow | null> {
    return this.prisma.siteBanner.findUnique({
      where: { slug: HOME_HERO_SLUG },
      include: WITH_EDITOR,
    });
  }

  /** The banner, creating the seeded default if the row has gone missing. */
  async ensureHomeBanner(): Promise<BannerRow> {
    const existing = await this.findHomeBanner();
    if (existing) return existing;

    return this.prisma.siteBanner.create({
      data: { slug: HOME_HERO_SLUG, ...HOME_BANNER_DEFAULTS },
      include: WITH_EDITOR,
    });
  }

  async updateHomeBanner(
    data: Prisma.SiteBannerUpdateInput,
  ): Promise<BannerRow> {
    return this.prisma.siteBanner.update({
      where: { slug: HOME_HERO_SLUG },
      data,
      include: WITH_EDITOR,
    });
  }
}
