import { Injectable } from '@nestjs/common';
import type { TabularFile } from '../../common/tabular/tabular-writer';
import { writeTable } from '../../common/tabular/tabular-writer';
import type { ExportReviewsQueryDto } from './dto/home-review.dto';
import { REVIEW_COLUMNS, type ReviewExportRow } from './review-tabular';
import { ReviewService } from './review.service';

const BATCH = 500;

@Injectable()
export class ReviewExportService {
  constructor(private readonly reviews: ReviewService) {}

  /**
   * Every customer review the screen's filters match, not only the open page.
   * The direction is fixed here: a trainer's internal review is never exported.
   */
  async export(query: ExportReviewsQueryDto): Promise<TabularFile> {
    const rows: ReviewExportRow[] = [];

    for (let page = 1, pages = 1; page <= pages; page += 1) {
      const batch = await this.reviews.listForAdmin({
        ...query,
        direction: 'CUSTOMER_TO_INSTRUCTOR',
        page,
        limit: BATCH,
      });
      rows.push(...batch.rows);
      pages = batch.meta.pages;
    }

    return writeTable(query.format, 'customer-reviews', REVIEW_COLUMNS, rows);
  }
}
