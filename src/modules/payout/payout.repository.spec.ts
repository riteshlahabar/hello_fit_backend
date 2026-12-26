import { ConflictException } from '@nestjs/common';
import { PayoutEarningRepository } from './payout-earning.repository';
import { PayoutRepository } from './payout.repository';
import { assertStillCurrent } from './payout-transition';
import { parseCalendarDate } from '../../common/dates/calendar';
import type { PrismaService } from '../../prisma/prisma.service';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const repoWith = (prisma: object) => new PayoutRepository(prisma as PrismaService);

const batch = {
  instructorId: 'teacher-1',
  cycleFrom: parseCalendarDate('2026-11-02'),
  cycleTo: parseCalendarDate('2026-11-08'),
  gross: 750,
  tds: 75,
  deductions: 0,
  net: 675,
  items: [{ earningId: 'e1', amount: 750 }],
};

describe('PayoutRepository', () => {
  it('answers null when another run took the cycle or an earning first', async () => {
    const taken = Object.assign(new Error('unique'), { code: 'P2002' });
    const repo = repoWith({ $transaction: jest.fn().mockRejectedValue(taken) });
    await expect(repo.createBatch(batch)).resolves.toBeNull();
  });

  it('does not hide any other failure', async () => {
    const repo = repoWith({ $transaction: jest.fn().mockRejectedValue(new Error('down')) });
    await expect(repo.createBatch(batch)).rejects.toThrow('down');
  });

  it('changes a payout only from the status it was read with', async () => {
    const updateManyAndReturn = jest.fn().mockResolvedValue([]);
    const repo = repoWith({ payout: { updateManyAndReturn } });

    await expect(repo.updatePayout('p1', 'INITIATED', { status: 'FAILED' })).resolves.toBeNull();
    expect(updateManyAndReturn).toHaveBeenCalledWith({
      where: { id: 'p1', status: 'INITIATED' },
      data: { status: 'FAILED' },
    });
  });

  it('marks no earning paid when the payout has moved on', async () => {
    const earnings = jest.fn();
    const tx = {
      payout: { updateManyAndReturn: jest.fn().mockResolvedValue([]) },
      earning: { updateMany: earnings },
    };
    const repo = repoWith({ $transaction: (body: (t: typeof tx) => unknown) => body(tx) });

    const paid = await repo.markPaid({
      payoutId: 'p1', from: 'INITIATED', utr: 'UTR1', paidAt: new Date(),
    });
    expect(paid).toBeNull();
    expect(earnings).not.toHaveBeenCalled();
  });

  it('deletes nothing that is no longer a draft', async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 0 });
    const repo = repoWith({ payout: { deleteMany } });

    await expect(repo.deleteDraft('p1')).resolves.toBe(false);
    expect(deleteMany).toHaveBeenCalledWith({ where: { id: 'p1', status: 'DRAFT' } });
  });
});

describe('assertStillCurrent', () => {
  it('refuses what someone else changed first, and passes the rest through', () => {
    expect(() => assertStillCurrent(null)).toThrow(ConflictException);
    expect(() => assertStillCurrent(false)).toThrow(ConflictException);
    expect(assertStillCurrent({ id: 'p1' })).toEqual({ id: 'p1' });
  });
});

describe('PayoutEarningRepository', () => {
  const sessionsTo = parseCalendarDate('2026-11-08');

  it.each([
    ['however old', null, { lte: sessionsTo }],
    ['only the given dates', batch.cycleFrom, { gte: batch.cycleFrom, lte: sessionsTo }],
  ])('selects %s, the same for the work list and the draft', async (_, sessionsFrom, sessionDate) => {
    const findMany = jest.fn().mockResolvedValue([]);
    const groupBy = jest.fn().mockResolvedValue([]);
    const repo = new PayoutEarningRepository({
      earning: { findMany, groupBy },
    } as unknown as PrismaService);
    const filter = { sessionsFrom, sessionsTo, now: new Date() };

    await repo.findPayableEarnings(filter);
    await repo.findInstructorsWithPayableEarnings(filter);

    const where = findMany.mock.calls[0][0].where;
    expect(where.session).toEqual({ sessionDate, deletedAt: null });
    expect(where).toMatchObject({ status: 'PAYABLE', payoutItem: null });
    expect(groupBy.mock.calls[0][0].where).toEqual(where);
  });
});
