import {
  IsBoolean,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SessionCodeDto } from './session-code.input';

export class CheckInDto {
  @IsString()
  @Length(4, 4)
  otp!: string;

  @IsOptional()
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  lng?: number;

  /** Required when the geo-fence fails; recorded and flagged to ops. */
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  overrideReason?: string;
}

export class CheckOutDto extends SessionCodeDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}

export class DeclineOfferDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class DutyDto {
  @IsBoolean()
  onDuty!: boolean;
}

export class NotesDto {
  @IsString()
  @MaxLength(4000)
  notes!: string;
}
