import { SupportMessageStatus, SupportTopic } from '../../generated/prisma/enums';

/** The topics in words, as the website's form lists them. */
export const TOPIC_LABELS: Record<SupportTopic, string> = {
  BOOKING: 'Booking & scheduling',
  PAYMENT: 'Payment & billing',
  REFUND: 'Refund or cancellation',
  TRAINER: 'Trainer experience',
  ACCOUNT: 'Account & login',
  TECHNICAL: 'Technical issue',
  OTHER: 'Other',
};

export const STATUS_LABELS: Record<SupportMessageStatus, string> = {
  NEW: 'New',
  SOLVED: 'Solved',
};

/** 123 -> `SUP-000123`, the number the sender is given. */
export function messageNumber(value: number): string {
  return `SUP-${String(value).padStart(6, '0')}`;
}

/** `SUP-000123`, `sup-123` or `123` -> 123; anything else is not a number. */
export function parseMessageNumber(text: string): number | null {
  const match = /^(?:SUP-)?0*(\d{1,9})$/i.exec(text.trim());
  return match ? Number(match[1]) : null;
}

/**
 * Control characters out, line ends as `\n`, ends trimmed. PostgreSQL refuses
 * a NUL, so one left in would answer 500. Not a string: returned as it came,
 * for the validator to refuse.
 */
export function cleanText(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[^\P{Cc}\n\t]/gu, '')
    .trim();
}

/** The same on one line, for a name or a booking ID. */
export function cleanLine(value: unknown): unknown {
  const text = cleanText(value);
  return typeof text === 'string' ? text.replace(/\s+/g, ' ') : text;
}

/** An optional field left empty is a field not sent. */
export function cleanOptionalLine(value: unknown): unknown {
  const text = cleanLine(value);
  return text === '' || text === null ? undefined : text;
}

/** `+91 98765 43210` -> `9876543210`. Anything else is left to be refused. */
export function cleanMobile(value: unknown): unknown {
  const text = cleanOptionalLine(value);
  if (typeof text !== 'string') return text;
  const compact = text.replace(/[\s()-]/g, '');
  return compact.replace(/^(?:\+?91|0)(?=\d{10}$)/, '');
}
