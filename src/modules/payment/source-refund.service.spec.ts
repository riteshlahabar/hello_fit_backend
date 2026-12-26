jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { RefundRefused } from './gateway/payment-gateway';
import type { RefundTry } from './refund-tries.service';
import { SourceRefundService } from './source-refund.service';

const MADE = { refundId: 'rfnd_1', amount: 944, status: 'PROCESSED' as const };
const FINAL = new RefundRefused('Fully refunded already', true);

/** The service with one try to do, and nothing real behind it. */
function world(tried: Partial<RefundTry> | null = {}) {
  const claim = jest.fn().mockResolvedValue(
    tried && {
      refundId: 'r1',
      bookingCode: 'HF-1',
      amount: 944,
      paymentId: 'pay_1',
      number: 1,
      idempotencyKey: 'r1-1',
      stop: null,
      ...tried,
    },
  );
  const outcomes = {
    sent: jest.fn(),
    failed: jest.fn().mockResolvedValue(true),
  };
  const gateway = {
    refund: jest.fn().mockResolvedValue(MADE),
    findRefund: jest.fn().mockResolvedValue(null),
  };
  const emit = jest.fn();
  const service = new SourceRefundService(
    { claim } as never,
    outcomes as never,
    { get: () => DEFAULT_SETTINGS.refundRetry } as never,
    { emit } as never,
    gateway as never,
  );
  return { service, claim, outcomes, gateway, emit };
}

describe('SourceRefundService', () => {
  it('does nothing when somebody else has the try', async () => {
    const w = world(null);
    await w.service.retry('r1', new Date());
    expect(w.gateway.refund).not.toHaveBeenCalled();
  });

  it('asks the gateway first, and sends nothing when it is there', async () => {
    const w = world({ number: 2 });
    w.gateway.findRefund.mockResolvedValue(MADE);
    await w.service.retry('r1', new Date());
    expect(w.gateway.refund).not.toHaveBeenCalled();
    expect(w.outcomes.sent).toHaveBeenCalledWith(expect.anything(), MADE);
  });

  it('sends nothing when it cannot ask', async () => {
    const w = world({ number: 2 });
    w.gateway.findRefund.mockRejectedValue(new Error('down'));
    await w.service.retry('r1', new Date());
    expect(w.gateway.refund).not.toHaveBeenCalled();
    expect(w.outcomes.failed).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ isUnsure: true }),
    );
  });

  it('believes a final refusal only when no refund of ours is there', async () => {
    const w = world();
    w.gateway.refund.mockRejectedValue(FINAL);
    w.gateway.findRefund.mockResolvedValue(MADE);
    await w.service.send('r1');
    expect(w.outcomes.sent).toHaveBeenCalled();
    expect(w.outcomes.failed).not.toHaveBeenCalled();
  });

  it('tells the admins when it gives up, not while it will try again', async () => {
    const w = world();
    w.gateway.refund.mockRejectedValueOnce(new RefundRefused('No', false));
    await w.service.send('r1');
    expect(w.emit).not.toHaveBeenCalled();
    w.gateway.refund.mockRejectedValueOnce(FINAL);
    await w.service.send('r1');
    expect(w.emit).toHaveBeenCalledWith(
      'refund.failed',
      expect.objectContaining({ admin: { permission: 'finance:edit' } }),
    );
  });

  it('tells nobody when its word came too late', async () => {
    const w = world();
    w.gateway.refund.mockRejectedValue(FINAL);
    w.outcomes.failed.mockResolvedValue(false);
    await w.service.send('r1');
    expect(w.emit).not.toHaveBeenCalled();
  });

  it('sends nothing past the last try, but looks', async () => {
    const w = world({ number: 8, stop: 'The last try was interrupted.' });
    await w.service.retry('r1', new Date());
    expect(w.gateway.findRefund).toHaveBeenCalled();
    expect(w.gateway.refund).not.toHaveBeenCalled();
    expect(w.emit).toHaveBeenCalled();
  });

  it('takes a refund the gateway could not carry out as failed for good', async () => {
    const w = world();
    w.gateway.refund.mockResolvedValue({ ...MADE, status: 'FAILED' });
    await w.service.send('r1');
    expect(w.outcomes.sent).not.toHaveBeenCalled();
    expect(w.outcomes.failed).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ nextTryAt: null, isUnsure: false }),
    );
  });

  it('never fails the cancellation that made the refund', async () => {
    const w = world();
    w.outcomes.sent.mockRejectedValue(new Error('database gone'));
    await expect(w.service.send('r1')).resolves.toBeUndefined();
    expect(w.outcomes.failed).not.toHaveBeenCalled();
  });
});
