import type { NotificationAudience } from '../../../generated/prisma/enums';

export interface Copy {
  title?: string;
  body: string;
  deepLink?: string;
}

/** Copy per audience, by event key. */
export type CopyByEvent = Record<
  string,
  Partial<Record<NotificationAudience, Copy>>
>;
