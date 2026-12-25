import type { PrismaService } from '../../prisma/prisma.service';
import type { SettingsService } from '../settings/settings.service';
import { EndReminderGate } from './end-reminder.gate';

// The gate gets a hand-made Prisma below; the real client does not load here.
jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const now = new Date('2026-12-24T10:20:00Z');
const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000);

function gate(stillOpen: number) {
  const count = jest.fn().mockResolvedValue(stillOpen);
  const prisma = { bookingSession: { count } } as unknown as PrismaService;
  const settings = {
    get: () => ({ endReminderEveryMin: 30 }),
  } as unknown as SettingsService;
  return { gate: new EndReminderGate(prisma, settings), count };
}

const row = {
  eventKey: 'session.end_overdue',
  userId: 'u1',
  data: { sessionIds: ['s1', 's2'] },
  attempts: 0,
  lastError: null as string | null,
  createdAt: minutesAgo(1),
};

describe('EndReminderGate', () => {
  it('lets every other event through without a query', async () => {
    const { gate: g, count } = gate(0);
    const other = { ...row, eventKey: 'offer.created', createdAt: minutesAgo(90) };
    expect(await g.refusal(other, now)).toBeNull();
    expect(count).not.toHaveBeenCalled();
  });

  it('sends while every session in it is still open', async () => {
    expect(await gate(2).gate.refusal(row, now)).toBeNull();
  });

  it('stops once one was ended, cancelled or given to another trainer', async () => {
    expect(await gate(1).gate.refusal(row, now)).toMatch(/no longer open/);
  });

  it('drops an old one, so an outage does not end in a burst', async () => {
    const old = { ...row, createdAt: minutesAgo(30) };
    expect(await gate(2).gate.refusal(old, now)).toMatch(/taken its place/);
  });

  it('retries a failed send, but not one cut short halfway', async () => {
    const failed = { ...row, attempts: 1, lastError: '503' };
    expect(await gate(2).gate.refusal(failed, now)).toBeNull();
    const cut = { ...row, attempts: 1, lastError: null };
    expect(await gate(2).gate.refusal(cut, now)).toMatch(/already/);
  });
});
