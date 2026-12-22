import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  QuestionAnswerType,
  QuestionStage,
} from '../../../generated/prisma/enums';
import {
  TABULAR_FORMATS,
  type TabularFormat,
} from '../../../common/tabular/tabular-format';
import { EXPERIENCE_TIER_KEYS } from '../experience-tiers';

const STAGES = Object.values(QuestionStage);
const TYPES = Object.values(QuestionAnswerType);

/**
 * `POST /admin/questions` and `PUT /admin/questions/:id`. A PUT is a full
 * replace — the admin form always sends every field — so one class serves both.
 *
 * The options-vs-type rule (MULTI_CHOICE needs 2+, every other type none) is
 * cross-field, so it lives in `question.rules.ts`, not here.
 */
export class SaveQuestionDto {
  @IsString({ message: 'question must be text' })
  @IsNotEmpty({ message: 'question is required' })
  @MaxLength(1000, { message: 'question must be at most 1000 characters' })
  question!: string;

  @IsEnum(QuestionStage, {
    message: `stage must be one of ${STAGES.join(', ')}`,
  })
  stage!: QuestionStage;

  @IsEnum(QuestionAnswerType, {
    message: `answerType must be one of ${TYPES.join(', ')}`,
  })
  answerType!: QuestionAnswerType;

  @IsOptional()
  @IsArray({ message: 'options must be a list' })
  @ArrayMaxSize(50, { message: 'options may hold at most 50 choices' })
  @ArrayUnique({ message: 'options must not repeat a choice' })
  @IsString({ each: true, message: 'each option must be text' })
  @IsNotEmpty({ each: true, message: 'an option must not be empty' })
  @MaxLength(200, { each: true, message: 'each option must be at most 200 characters' })
  @Matches(/^[^\r\n]*$/, { each: true, message: 'an option must be one line' })
  options?: string[];

  /** Experience options shown on a "Yes" — any of the 4 tiers; empty = no restriction. */
  @IsOptional()
  @IsArray({ message: 'allowedExperienceOptions must be a list' })
  @ArrayUnique({ message: 'allowedExperienceOptions must not repeat a tier' })
  @IsIn(EXPERIENCE_TIER_KEYS, {
    each: true,
    message: `each allowedExperienceOptions value must be one of ${EXPERIENCE_TIER_KEYS.join(', ')}`,
  })
  allowedExperienceOptions?: string[];

  @IsOptional()
  @IsInt({ message: 'sortOrder must be a whole number' })
  @Min(0, { message: 'sortOrder must be 0 or more' })
  @Max(9999, { message: 'sortOrder must be at most 9999' })
  sortOrder?: number;

  @IsOptional()
  @IsBoolean({ message: 'isActive must be true or false' })
  isActive?: boolean;
}

export const QUESTION_SORTS = ['sortOrder', 'question', 'createdAt'] as const;

/** `GET /admin/questions` — page/limit like every admin table. */
export class ListQuestionsQueryDto {
  @IsOptional()
  @IsEnum(QuestionStage, {
    message: `stage must be one of ${STAGES.join(', ')}`,
  })
  stage?: QuestionStage;

  /** Case-insensitive contains on the question text. */
  @IsOptional()
  @IsString({ message: 'q must be text' })
  @MaxLength(200, { message: 'q must be at most 200 characters' })
  q?: string;

  /** Raw query value: implicit conversion would read "false" as true. */
  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) =>
    obj.isActive === 'true' ? true : obj.isActive === 'false' ? false : obj.isActive,
  )
  @IsBoolean({ message: 'isActive must be true or false' })
  isActive?: boolean;

  @IsOptional()
  @IsIn(QUESTION_SORTS, {
    message: `sortBy must be one of ${QUESTION_SORTS.join(', ')}`,
  })
  sortBy?: (typeof QUESTION_SORTS)[number];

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

/** `PUT /admin/questions/order` — every id of one stage, in the new order. */
export class ReorderQuestionsDto {
  @IsArray({ message: 'ids must be a list' })
  @ArrayMinSize(1, { message: 'ids must name at least one question' })
  @ArrayMaxSize(200, { message: 'ids may name at most 200 questions' })
  @ArrayUnique({ message: 'ids must not repeat a question' })
  @IsUUID('all', { each: true, message: 'each id must be a valid id' })
  ids!: string[];
}

/** `GET /app/questions?stage=` — the stage is required on the app side. */
export class AppQuestionsQueryDto {
  @IsEnum(QuestionStage, {
    message: `stage must be one of ${STAGES.join(', ')}`,
  })
  stage!: QuestionStage;

  /** The category being booked — fills `previousAnswer` from the caller's last booking in it. */
  @IsOptional()
  @IsUUID('all', { message: 'categoryId must be a valid id' })
  categoryId?: string;
}

/** `GET /admin/questions/export` — the list's filters plus the file format. */
export class ExportQuestionsQueryDto extends ListQuestionsQueryDto {
  @IsIn(TABULAR_FORMATS, { message: 'format must be csv, xlsx or xls' })
  format!: TabularFormat;
}
