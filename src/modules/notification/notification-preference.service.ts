import { Injectable } from '@nestjs/common';
import { ALL_EVENTS_SENTINEL } from './events';
import { NotificationPreferenceRepository } from './notification-preference.repository';
import type { NotificationChannel } from '../../generated/prisma/enums';

/** The notification settings screen. */
@Injectable()
export class NotificationPreferenceService {
  constructor(private readonly repo: NotificationPreferenceRepository) {}

  async getPreferences(userId: string) {
    const rows = await this.repo.listPreferences(userId);
    return {
      // A missing row means "send everything", so the response says so rather
      // than returning an empty array the app has to interpret.
      defaultEnabled: true,
      overrides: rows,
    };
  }

  setPreference(
    userId: string,
    channel: NotificationChannel,
    eventKey: string | null,
    enabled: boolean,
  ) {
    return this.repo.setPreference({
      userId,
      channel,
      // Null from the DTO means "the whole channel"; stored as the sentinel.
      eventKey: eventKey ?? ALL_EVENTS_SENTINEL,
      enabled,
    });
  }
}
