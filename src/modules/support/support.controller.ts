import { Body, Controller, Headers, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/auth.decorators';
import { CreateSupportMessageDto } from './dto/create-support-message.dto';
import { SupportMessageService } from './support-message.service';

/** The website's Contact form. `GET /support/contact` is in `settings/`. */
@Controller('support')
export class SupportMessageController {
  constructor(private readonly messages: SupportMessageService) {}

  /**
   * Open to a visitor who is not signed in. The answer is the message number
   * only: it never says whether a booking ID exists.
   */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @Post('messages')
  async send(
    @Body() dto: CreateSupportMessageDto,
    @Headers('authorization') authorization?: string,
  ) {
    return {
      data: await this.messages.send(dto, authorization),
      message: 'Message received',
    };
  }
}
