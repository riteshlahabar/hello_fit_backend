import { SessionStatus } from '../../generated/prisma/enums';
import {
  countSessions,
  fullyCompletedWhere,
  isSessionLeft,
} from './session-counts';

const of = (...statuses: string[]) => statuses.map((status) => ({ status }));
const times = (n: number, status: string) => Array<string>(n).fill(status);

describe('countSessions', () => {
  it.each([
    ['one open session', of('ASSIGNED'), [1, 0, 0, 1, false]],
    ['one finished session', of('COMPLETED'), [0, 1, 0, 1, true]],
    [
      'six with two done',
      of(...times(2, 'COMPLETED'), ...times(4, 'ASSIGNED')),
      [4, 2, 0, 6, false],
    ],
    ['all six done', of(...times(6, 'COMPLETED')), [0, 6, 0, 6, true]],
    [
      'one left of six',
      of(...times(5, 'COMPLETED'), 'CONFIRMED'),
      [1, 5, 0, 6, false],
    ],
    [
      'some cancelled, some left',
      of('COMPLETED', 'CANCELLED_BY_CUSTOMER', 'ASSIGNED'),
      [1, 1, 1, 3, false],
    ],
    [
      'everything ended, one cancelled',
      of(...times(5, 'COMPLETED'), 'CANCELLED_BY_ADMIN'),
      [0, 5, 1, 6, true],
    ],
    [
      'all cancelled',
      of('CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_TEACHER', 'CANCELLED_BY_ADMIN'),
      [0, 0, 3, 3, false],
    ],
    [
      'no-shows on both sides',
      of('NO_SHOW_CUSTOMER', 'NO_SHOW_TEACHER', 'COMPLETED'),
      [0, 1, 2, 3, true],
    ],
    [
      'reschedule asked and reassignment needed are left',
      of('RESCHEDULE_REQUESTED', 'REASSIGNMENT_NEEDED', 'COMPLETED'),
      [2, 1, 0, 3, false],
    ],
    [
      'in progress and on the way are left',
      of('IN_PROGRESS', 'EN_ROUTE', 'COMPLETED'),
      [2, 1, 0, 3, false],
    ],
    ['unpaid', of(...times(2, 'PENDING_PAYMENT')), [2, 0, 0, 2, false]],
    ['no sessions', [], [0, 0, 0, 0, false]],
  ])('%s', (_name, sessions, expected) => {
    const c = countSessions(sessions);
    expect([
      c.pending,
      c.completed,
      c.cancelled,
      c.total,
      c.fullyCompleted,
    ]).toEqual(expected);
  });

  it('always adds up, whatever the status', () => {
    const c = countSessions(of(...Object.values(SessionStatus)));
    expect(c.pending + c.completed + c.cancelled).toBe(c.total);
    expect([c.pending, c.completed, c.cancelled]).toEqual([7, 1, 5]);
  });
});

it('filters by the same rule it counts by', () => {
  const { some, none } = fullyCompletedWhere({ instructorId: 't1' }).sessions!;
  expect(some).toEqual({ instructorId: 't1', status: 'COMPLETED' });

  const ended = (none!.status as { notIn: string[] }).notIn;
  expect(none!.instructorId).toBe('t1');
  for (const status of Object.values(SessionStatus)) {
    expect(ended.includes(status)).toBe(!isSessionLeft(status));
  }
});
