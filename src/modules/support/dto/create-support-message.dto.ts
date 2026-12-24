import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { SupportTopic } from '../../../generated/prisma/enums';
import {
  cleanLine,
  cleanMobile,
  cleanOptionalLine,
  cleanText,
} from '../support.rules';

/**
 * The raw value, not the converted one: the global pipe would turn an object
 * into the text "[object Object]" and accept it.
 */
const Clean = (clean: (value: unknown) => unknown) =>
  Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) =>
    clean(obj[key]),
  );

/**
 * The website's Contact form. Every message starts with its field's name, so
 * the page can print it under that field. "Mobile or email" is checked in the
 * service: it belongs to two fields.
 */
export class CreateSupportMessageDto {
  @Clean(cleanLine)
  @Length(2, 120, { message: 'name must be 2 to 120 characters' })
  @IsString({ message: 'name is required' })
  name!: string;

  @Clean(cleanMobile)
  @IsOptional()
  @Matches(/^[6-9]\d{9}$/, { message: 'mobile must be a 10-digit mobile number' })
  mobile?: string;

  @Clean(cleanOptionalLine)
  @IsOptional()
  @MaxLength(255, { message: 'email must be 255 characters or less' })
  @IsEmail({}, { message: 'email must be a valid email address' })
  email?: string;

  @IsEnum(SupportTopic, { message: 'topic must be chosen from the list' })
  topic!: SupportTopic;

  /** Signed-in customers only: one of their own bookings. */
  @IsOptional()
  @IsUUID(undefined, { message: 'bookingId must be one of your bookings' })
  bookingId?: string;

  /** A visitor's booking ID, kept as typed and never looked up. */
  @Clean(cleanOptionalLine)
  @IsOptional()
  @MaxLength(40, { message: 'bookingRef must be 40 characters or less' })
  @IsString({ message: 'bookingRef must be text' })
  bookingRef?: string;

  @Clean(cleanText)
  @Length(10, 2000, { message: 'message must be 10 to 2000 characters' })
  @IsString({ message: 'message is required' })
  message!: string;

  /** Hidden on the page, so only a robot fills it. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  hfCheck?: string;
}
