import { RefundOutcomeService } from './refund-outcome.service';
import type { FailedTry } from './refund-retry';
import type { RefundTry } from './refund-tries.service';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const TRIED = { refundId: 'r1', bookingId: 'b1', bookingCode: 'HF-1', amount: 944 } as RefundTry;
const over: FailedTry = { nextTryAt: null, isUnsure: false, reason: 'No' };
const BELL = { outbox: [], inApp: [{}] };

/** `changed`: how many refunds the update finds in the state it wants. */
function world(changed = 1) {
  let isOpen = false;
  const tx = {
    $queryRaw: jest.fn(),
    refund: {
      updateMany: jest.fn().mockResolvedValue({ count: changed }),
      aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
    },
    refundSend: { update: jest.fn() },
    booking: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ payable: 944, paymentStatus: 'PAID' }),
      update: jest.fn(),
    },
  };
  const prisma = {
    $transaction: async (body: (db: typeof tx) => Promise<unknown>) => {
      isOpen = true;
      try {
        return await body(tx);
      } finally {
        isOpen = false;
      }
    },
  };
  const news = {
    /** Reading inside the transaction would need a second connection. */
    prepare: jest.fn(() =>
      isOpen ? Promise.reject(new Error('inside')) : Promise.resolve(BELL),
    ),
    write: jest.fn(() =>
      isOpen ? Promise.resolve() : Promise.reject(new Error('outside')),
    ),
  };
  return { tx, news, outcomes: new RefundOutcomeService(prisma as never, news as never) };
}

describe('RefundOutcomeService', () => {
  it('tells the admins in the transaction that gives the refund up', async () => {
    const w = world();
    await w.outcomes.failed(TRIED, over);
    expect(w.news.prepare).toHaveBeenCalledWith('refund.failed', {
      admin: { permission: 'finance:edit' },
      data: { bookingCode: 'HF-1', amount: '944.00', reason: 'No' },
    });
    expect(w.news.write).toHaveBeenCalledWith(BELL, w.tx);
  });

  it('does not give up without telling them', async () => {
    const w = world();
    w.news.write.mockRejectedValue(new Error('no bell'));
    await expect(w.outcomes.failed(TRIED, over)).rejects.toThrow('no bell');
  });

  it('tells nobody while it will try again', async () => {
    const w = world();
    await w.outcomes.failed(TRIED, { ...over, nextTryAt: new Date() });
    expect(w.news.write).not.toHaveBeenCalled();
  });

  it('tells nobody when its word came too late', async () => {
    const w = world(0);
    await w.outcomes.failed(TRIED, over);
    expect(w.news.write).not.toHaveBeenCalled();
    expect(w.tx.refundSend.update).not.toHaveBeenCalled();
  });
});
