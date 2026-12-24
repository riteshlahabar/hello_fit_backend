import { IsString, MaxLength, MinLength } from 'class-validator';

/** The form field beside the image: which text the trainer had on screen. */
export class SignRulesDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  rulesVersion!: string;
}
