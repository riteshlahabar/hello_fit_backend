import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AdminUpdateCustomerDto } from '../../modules/customer/dto/admin-customer.dto';
import { UpdateCustomerProfileDto } from '../../modules/customer/dto/customer.dto';
import { UpdateInstructorProfileDto } from '../../modules/instructor/dto/instructor.dto';
import {
  addCalendarDays,
  formatCalendarDate,
  todayCalendar,
} from '../dates/calendar';
import { formatDate } from '../dates/format';
import { isNotFutureDay } from './birth-date';

describe('isNotFutureDay', () => {
  it('follows the Kolkata day, not the UTC one', () => {
    // 20:00Z on the 2nd is 01:30 on the 3rd in India.
    const now = new Date('2026-11-02T20:00:00Z');

    expect(isNotFutureDay('2026-11-03', now)).toBe(true);
    expect(isNotFutureDay('2026-11-04', now)).toBe(false);
  });
});

describe.each([
  ['admin customer edit', AdminUpdateCustomerDto],
  ['customer profile', UpdateCustomerProfileDto],
  ['trainer profile', UpdateInstructorProfileDto],
])('dob on the %s', (_name, Dto) => {
  const messages = (dob: unknown): string[] =>
    validateSync(plainToInstance(Dto as new () => object, { dob })).flatMap(
      (e) => Object.values(e.constraints ?? {}),
    );

  const tomorrow = addCalendarDays(todayCalendar(), 1);

  it('refuses tomorrow, by field name', () => {
    expect(messages(formatCalendarDate(tomorrow))).toEqual([
      'dob cannot be in the future',
    ]);
  });

  it('takes today, a past day and no value at all', () => {
    expect(messages(formatCalendarDate(todayCalendar()))).toEqual([]);
    expect(messages('1994-05-12')).toEqual([]);
    expect(messages(undefined)).toEqual([]);
    expect(messages(null)).toEqual([]);
  });

  it('leaves a value that is not a date to the format rule', () => {
    expect(messages('not-a-date')).toHaveLength(1);
  });

  if (Dto === UpdateInstructorProfileDto) {
    it('reads the dd-mm-yyyy the trainer app sends', () => {
      expect(messages(formatDate(tomorrow))).toEqual([
        'dob cannot be in the future',
      ]);
      expect(messages('12-05-1994')).toEqual([]);
    });
  }
});
