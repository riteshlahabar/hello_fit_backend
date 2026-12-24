import { Transform } from 'class-transformer';
import { IsBoolean, IsISO8601, IsIn } from 'class-validator';
import {
  TABULAR_FORMATS,
  type TabularFormat,
} from '../../../common/tabular/tabular-format';
import { ListReviewsQueryDto } from './admin-review.dto';

/** The "On home page" checkbox. */
export class SetHomeReviewDto {
  /** Raw value: implicit conversion would read the text "false" as true. */
  @Transform(({ obj }: { obj: Record<string, unknown> }) => obj.onHomePage)
  @IsBoolean({ message: 'onHomePage must be true or false' })
  onHomePage!: boolean;

  /**
   * The row's `updatedAt` as the admin saw it. If the customer changed the
   * review since, the tick is refused rather than approving unread text.
   */
  @IsISO8601({}, { message: 'updatedAt must be the value from the review list' })
  updatedAt!: string;
}

export class ExportReviewsQueryDto extends ListReviewsQueryDto {
  @IsIn(TABULAR_FORMATS, {
    message: `format must be one of ${TABULAR_FORMATS.join(', ')}`,
  })
  format!: TabularFormat;
}
