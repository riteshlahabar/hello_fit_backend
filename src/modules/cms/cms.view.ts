import { formatDateTime } from '../../common/dates/format';
import type { StoragePort } from '../storage/storage.port';
import type { BannerRow } from './cms.repository';

/**
 * What the two callers see. Same body both sides, so the admin screen's
 * preview is rendered from the very bytes the website will get — a preview
 * built from a different shape is a preview of something else.
 *
 * `imageUrl` replaces `imageKey` on the wire: the key is a storage detail and
 * means nothing to a browser. `updatedAt` is `dd-mm-yyyy HH:mm:ss` per the
 * project's date rule; the raw timestamp never leaves this file.
 */
export interface HomeBannerView {
  subTitle: string;
  titleLine1: string;
  titleLine2: string | null;
  titleHighlight: string | null;
  description: string;
  primaryLabel: string;
  primaryHref: string;
  secondaryLabel: string | null;
  secondaryHref: string | null;
  reviewText: string | null;
  reviewStars: number;
  sideSubTitle: string | null;
  sideTitleLine1: string | null;
  sideTitleLine2: string | null;
  sideDescription: string | null;
  imageUrl: string | null;
  isActive: boolean;
  updatedAt: string;
  updatedByName: string | null;
}

export function toHomeBannerView(
  row: BannerRow,
  storage: StoragePort,
): HomeBannerView {
  return {
    subTitle: row.subTitle,
    titleLine1: row.titleLine1,
    titleLine2: row.titleLine2,
    titleHighlight: row.titleHighlight,
    description: row.description,
    primaryLabel: row.primaryLabel,
    primaryHref: row.primaryHref,
    secondaryLabel: row.secondaryLabel,
    secondaryHref: row.secondaryHref,
    reviewText: row.reviewText,
    reviewStars: row.reviewStars,
    sideSubTitle: row.sideSubTitle,
    sideTitleLine1: row.sideTitleLine1,
    sideTitleLine2: row.sideTitleLine2,
    sideDescription: row.sideDescription,
    imageUrl: row.imageKey ? storage.publicUrl(row.imageKey) : null,
    isActive: row.isActive,
    updatedAt: formatDateTime(row.updatedAt),
    updatedByName: row.updatedBy?.name ?? null,
  };
}
