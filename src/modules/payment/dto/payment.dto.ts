import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateOrderDto {
  @IsUUID()
  bookingId!: string;
}

export class VerifyPaymentDto {
  @IsUUID()
  bookingId!: string;

  @IsString()
  @IsNotEmpty()
  gatewayOrderId!: string;

  @IsString()
  @IsNotEmpty()
  gatewayPaymentId!: string;

  @IsString()
  @IsNotEmpty()
  signature!: string;

  /** Supplied by the client so a retried verify cannot double-settle. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class CancelSessionDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;

  @IsOptional()
  @IsIn(['WALLET', 'SOURCE'])
  mode?: 'WALLET' | 'SOURCE';
}
