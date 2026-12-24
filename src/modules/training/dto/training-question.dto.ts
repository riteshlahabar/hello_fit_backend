import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  TABULAR_FORMATS,
  type TabularFormat,
} from '../../../common/tabular/tabular-format';

type Raw = { obj: Record<string, unknown> };

/**
 * `POST` and `PUT /admin/training-questions`. A PUT is a full replace, so one
 * class serves both; a missing `sortOrder` or `isActive` keeps its value.
 *
 * The booleans read the raw body value: implicit conversion would turn the
 * text "No" into true and store the wrong correct answer.
 */
export class SaveTrainingQuestionDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'question must be text' })
  @IsNotEmpty({ message: 'question is required' })
  @MaxLength(1000, { message: 'question must be at most 1000 characters' })
  question!: string;

  @Transform(({ obj }: Raw) => obj.correctAnswer)
  @IsBoolean({ message: 'correctAnswer must be Yes or No' })
  correctAnswer!: boolean;

  @IsOptional()
  @IsInt({ message: 'sortOrder must be a whole number' })
  @Min(0, { message: 'sortOrder must be 0 or more' })
  @Max(9999, { message: 'sortOrder must be at most 9999' })
  sortOrder?: number;

  @IsOptional()
  @Transform(({ obj }: Raw) => obj.isActive)
  @IsBoolean({ message: 'isActive must be Active or Inactive' })
  isActive?: boolean;
}

export const TRAINING_SORTS = [
  'sortOrder',
  'question',
  'correctAnswer',
  'isActive',
] as const;

/** `GET /admin/training-questions` — page/limit like every admin table. */
export class ListTrainingQuestionsQueryDto {
  /** Case-insensitive contains on the question text. */
  @IsOptional()
  @IsString({ message: 'q must be text' })
  @MaxLength(200, { message: 'q must be at most 200 characters' })
  q?: string;

  /** Raw query value: implicit conversion would read "false" as true. */
  @IsOptional()
  @Transform(({ obj }: Raw) =>
    obj.isActive === 'true' ? true : obj.isActive === 'false' ? false : obj.isActive,
  )
  @IsBoolean({ message: 'isActive must be true or false' })
  isActive?: boolean;

  @IsOptional()
  @IsIn(TRAINING_SORTS, {
    message: `sortBy must be one of ${TRAINING_SORTS.join(', ')}`,
  })
  sortBy?: (typeof TRAINING_SORTS)[number];

  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'sortDir must be asc or desc' })
  sortDir?: 'asc' | 'desc';

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page must be a whole number' })
  @Min(1, { message: 'page must be 1 or more' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit must be a whole number' })
  @Min(1, { message: 'limit must be 1 or more' })
  @Max(100, { message: 'limit must be at most 100' })
  limit?: number;
}

/** `GET /admin/training-questions/export` — the list's filters plus the format. */
export class ExportTrainingQuestionsQueryDto extends ListTrainingQuestionsQueryDto {
  @IsIn(TABULAR_FORMATS, { message: 'format must be csv, xlsx or xls' })
  format!: TabularFormat;
}
