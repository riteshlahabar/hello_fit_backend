import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { NotificationService } from '../notification/notification.service';
import type { CreateSupportMessageDto } from './dto/create-support-message.dto';
import { SupportMessageRepository } from './support-message.repository';
import { SupportSenderService } from './support-sender.service';
import { messageNumber, TOPIC_LABELS } from './support.rules';

/** Who may open Support Messages, and so whose bell rings. */
const BELL_PERMISSION = 'support:view';

/**
 * Saves a message from the website's Contact page (PDF 3.11, US-C16).
 * Nothing the sender wrote is ever logged.
 */
@Injectable()
export class SupportMessageService {
  private readonly logger = new Logger(SupportMessageService.name);

  constructor(
    private readonly messages: SupportMessageRepository,
    private readonly sender: SupportSenderService,
    private readonly notifications: NotificationService,
  ) {}

  async send(dto: CreateSupportMessageDto, authorization?: string) {
    if (dto.hfCheck) throw refused('hfCheck', 'The message could not be sent');
    if (!dto.mobile && !dto.email) {
      throw refused('mobile', 'Enter a mobile number or an email address');
    }

    const bookingId = dto.bookingId
      ? await this.ownBooking(dto.bookingId, authorization)
      : null;

    const saved = await this.messages.create({
      name: dto.name,
      mobile: dto.mobile,
      email: dto.email,
      topic: dto.topic,
      bookingId,
      bookingRef: bookingId ? null : dto.bookingRef,
      message: dto.message,
    });

    const number = messageNumber(saved.number);
    await this.ringBell(number, TOPIC_LABELS[saved.topic]);
    return { number };
  }

  /** One answer for "not yours" and "no such booking", so ids cannot be probed. */
  private async ownBooking(
    bookingId: string,
    authorization?: string,
  ): Promise<string> {
    const userId = await this.sender.customerUserId(authorization);
    const own = userId
      ? await this.messages.ownBookingId(userId, bookingId)
      : null;
    if (!own) throw refused('bookingId', 'Choose one of your own bookings');
    return own;
  }

  /** The message is already saved, so a failed bell must not refuse it. */
  private async ringBell(number: string, topic: string): Promise<void> {
    try {
      await this.notifications.emit('support.message_received', {
        data: { number, topic },
        admin: { permission: BELL_PERMISSION },
      });
    } catch (error) {
      this.logger.error(
        `No admin was told about ${number}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}

function refused(field: string, message: string): BadRequestException {
  return new BadRequestException({
    code: ErrorCode.VALIDATION_FAILED,
    message,
    details: [{ field, message }],
  });
}
