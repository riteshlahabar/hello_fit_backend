import {
  BadRequestException,
  Controller,
  Headers,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { ErrorCode } from '../../common/errors/error-codes';
import { Public } from '../../common/decorators/auth.decorators';
import { PaymentService } from './payment.service';

/**
 * Gateway webhooks. Public because the gateway has no JWT, authenticated
 * instead by the HMAC over the raw body — which is why `rawBody` must be
 * preserved in main.ts.
 */
@Controller('webhooks')
export class WebhookController {
  constructor(private readonly payments: PaymentService) {}

  @Public()
  @Post('razorpay')
  async razorpay(
    @Req() request: Request & { rawBody?: Buffer },
    @Headers('x-razorpay-signature') signature?: string,
    @Headers('x-razorpay-event-id') eventId?: string,
  ) {
    if (!signature) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Missing signature header',
      });
    }

    const raw = request.rawBody?.toString('utf8');

    if (!raw) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Raw body unavailable — cannot verify signature',
      });
    }

    return { data: await this.payments.handleWebhook(raw, signature, eventId) };
  }
}
