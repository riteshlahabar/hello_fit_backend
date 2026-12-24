import { registerDecorator, type ValidationOptions } from 'class-validator';
import { parseCalendarDate, todayCalendar } from '../dates/calendar';

/** True for today or earlier. The day in Asia/Kolkata decides, not UTC's. */
export function isNotFutureDay(value: string, now: Date = new Date()): boolean {
  return parseCalendarDate(value) <= todayCalendar(now);
}

/**
 * A date of birth cannot be after today (client, 24-12-2026). Shared by the
 * customer, admin and trainer DTOs so the three cannot drift.
 *
 * Only that rule: the format is `@IsISO8601` / `@IsDateString`'s to refuse,
 * so a value that is not a date passes here rather than being told off twice.
 */
export function IsNotFutureDate(options?: ValidationOptions) {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'isNotFutureDate',
      target: target.constructor,
      propertyName,
      options: { message: '$property cannot be in the future', ...options },
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string') return true;
          try {
            return isNotFutureDay(value);
          } catch {
            return true;
          }
        },
      },
    });
  };
}
