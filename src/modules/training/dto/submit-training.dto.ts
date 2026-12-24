import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class TrainingAnswerDto {
  @IsUUID('all', { message: 'questionId must be a valid id' })
  questionId!: string;

  /** Raw body value: implicit conversion would read "No" as true. */
  @Transform(({ obj }: { obj: Record<string, unknown> }) => obj.answer)
  @IsBoolean({ message: 'answer must be true (Yes) or false (No)' })
  answer!: boolean;
}

/** `POST /app/instructor/training`. No trainer id: the token says who it is. */
export class SubmitTrainingDto {
  @IsArray({ message: 'answers must be a list' })
  @ArrayMinSize(1, { message: 'answers must hold every question' })
  @ArrayMaxSize(1000, { message: 'answers may hold at most 1000 questions' })
  @ArrayUnique((a: TrainingAnswerDto) => a?.questionId, {
    message: 'answers must not repeat a question',
  })
  @ValidateNested({ each: true })
  @Type(() => TrainingAnswerDto)
  answers!: TrainingAnswerDto[];
}
