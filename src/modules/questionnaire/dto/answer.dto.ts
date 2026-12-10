import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateBy,
  ValidateNested,
} from 'class-validator';

const MAX_TEXT = 2000;

/** A string (YES_NO, YES_NO_DETAILS, TEXT) or a list of strings (MULTI_CHOICE). */
const IsTextOrTextList = () =>
  ValidateBy({
    name: 'isTextOrTextList',
    validator: {
      validate: (value: unknown) =>
        (typeof value === 'string' && value.length <= MAX_TEXT) ||
        (Array.isArray(value) &&
          value.length <= 50 &&
          value.every((v) => typeof v === 'string' && v.length <= 200)),
      defaultMessage: () =>
        'answer must be text, or a list of choices for a multiple-choice question',
    },
  });

/**
 * One answer. Whether `answer` fits its question (Yes/No, a listed choice,
 * details when Yes) depends on the question row, so that check is in
 * `answer.rules.ts`; this only fixes the shape.
 */
export class AnswerDto {
  @IsUUID('all', { message: 'questionId must be a valid id' })
  questionId!: string;

  @IsDefined({ message: 'answer is required' })
  @IsTextOrTextList()
  answer!: string | string[];

  @IsOptional()
  @IsString({ message: 'details must be text' })
  @MaxLength(MAX_TEXT, { message: `details must be at most ${MAX_TEXT} characters` })
  details?: string;
}

/** `POST /app/bookings/:id/answers` — the AFTER_BOOKING set. */
export class SubmitAnswersDto {
  @IsArray({ message: 'answers must be a list' })
  @ArrayMinSize(1, { message: 'answers must hold at least one answer' })
  @ArrayMaxSize(100, { message: 'answers may hold at most 100 answers' })
  @ValidateNested({ each: true })
  @Type(() => AnswerDto)
  answers!: AnswerDto[];
}
