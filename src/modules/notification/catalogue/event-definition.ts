import type { NotificationChannel } from '../../../generated/prisma/enums';

/** Channels for one audience on one event. */
export type ChannelSet = NotificationChannel[];

export interface EventDefinition {
  /** Human description, used in the admin template editor. */
  description: string;
  /**
   * Transactional events ignore user channel preferences: a customer cannot opt
   * out of being told their teacher is at the door. Only `promotional: true`
   * events are suppressible.
   */
  promotional?: boolean;
  /**
   * Push priority. `high` wakes a dozing device immediately — reserved for the
   * offer countdown and the arrival strip, because Android throttles senders
   * who overuse it.
   */
  priority?: 'normal' | 'high';
  /** Placeholders the templates for this event may reference. */
  variables: string[];
  customer?: ChannelSet;
  instructor?: ChannelSet;
  admin?: ChannelSet;
}

export const PUSH: ChannelSet = ['PUSH'];
export const PUSH_IN_APP: ChannelSet = ['PUSH', 'IN_APP'];
export const IN_APP: ChannelSet = ['IN_APP'];
export const PUSH_SMS: ChannelSet = ['PUSH', 'SMS'];
export const PUSH_SMS_IN_APP: ChannelSet = ['PUSH', 'SMS', 'IN_APP'];
export const PUSH_SMS_EMAIL: ChannelSet = ['PUSH', 'SMS', 'EMAIL'];
export const PUSH_SMS_EMAIL_IN_APP: ChannelSet = [
  'PUSH',
  'SMS',
  'EMAIL',
  'IN_APP',
];
