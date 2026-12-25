import { Injectable, Logger } from '@nestjs/common';
import { DEFAULT_COPY } from './default-copy';
import { NotificationTemplateRepository } from './notification-template.repository';
import { render } from './render';
import type {
  NotificationAudience,
  NotificationChannel,
} from '../../generated/prisma/enums';

/** The words of one notification, rendered. */
@Injectable()
export class NotificationCopyService {
  private readonly logger = new Logger('NotificationService');

  constructor(private readonly repo: NotificationTemplateRepository) {}

  /**
   * Admin-editable template first, built-in default copy second.
   *
   * The fallback matters: it means a new event notifies correctly the moment
   * the code ships, without ops having to author 30 templates first — and that
   * nobody is tempted to skip the notification because the template is not
   * ready.
   */
  async renderFor(input: {
    eventKey: string;
    channel: NotificationChannel;
    audience: NotificationAudience;
    locale: string;
    data: Record<string, unknown>;
  }) {
    const template = await this.repo.findTemplate({
      eventKey: input.eventKey,
      channel: input.channel,
      audience: input.audience,
      locale: input.locale,
    });

    const source = template ?? DEFAULT_COPY[input.eventKey]?.[input.audience];
    if (!source) return null;

    const title = source.title
      ? render(source.title, input.data)
      : undefined;
    const body = render(source.body, input.data);

    const missing = [...(title?.missing ?? []), ...body.missing];
    if (missing.length > 0) {
      // Rendered anyway — a sentence with a gap still reaches the customer,
      // and the log says exactly which variable the caller forgot.
      this.logger.warn(
        `${input.eventKey}/${input.channel}: missing template variables ${missing.join(', ')}`,
      );
    }

    return {
      templateId: template?.id ?? null,
      title: title?.text,
      body: body.text,
      deepLink: source.deepLink
        ? render(source.deepLink, input.data).text
        : undefined,
    };
  }
}
