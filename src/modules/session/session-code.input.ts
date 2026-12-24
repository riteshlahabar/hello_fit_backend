import { Matches } from 'class-validator';

/** The code the customer reads out — four digits, nothing else. */
export class SessionCodeDto {
  @Matches(/^\d{4}$/, { message: 'Enter the 4-digit code' })
  otp!: string;
}
