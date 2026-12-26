import { ConflictException } from '@nestjs/common';
import { PaymentWebhookService } from './payment-webhook.service';

// Everything injected is hand-made below; the real Prisma client does not load here.
jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./payment-settlement.service', () => ({
  PaymentSettlementService: class {},
}));

const BODY = JSON.stringify({
  event: 'payment.captured',
  payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1' } } },
});

/** The service over one stored event held in memory. `settle` is the test's. */
function world(settle: () => Promise<unknown>) {
  let row: { id: string; processedAt: Date | null; attempts: number } | null =
    null;
  const events = {
    find: () => Promise.resolve(row && { ...row }),
    create: () => {
      row = { id: 'event-1', processedAt: null, attempts: 0 };
      return Promise.resolve({ ...row });
    },
    update: (_id: string, data: { processedAt?: Date }) => {
      row!.attempts += 1;
      if (data.processedAt) row!.processedAt = data.processedAt;
      return Promise.resolve(row);
    },
  };
  const repo = {
    findByGatewayOrder: () =>
      Promise.resolve({ id: 'p1', bookingId: 'b1', status: 'CREATED' }),
  };
  const service = new PaymentWebhookService(
    events as never,
    repo as never,
    { settle } as never,
    { reported: jest.fn() } as never,
    { name: 'RAZORPAY', verifyWebhookSignature: () => true } as never,
  );
  const deliver = () => service.handleWebhook(BODY, 'signed', 'evt_1');
  return { deliver, stored: () => row };
}

describe('PaymentWebhookService', () => {
  it('asks for a failed event again, and settles it on the next delivery', async () => {
    const settle = jest
      .fn<Promise<unknown>, []>()
      .mockRejectedValueOnce(new Error('database is away'))
      .mockResolvedValue({});
    const w = world(settle);

    await expect(w.deliver()).rejects.toMatchObject({ status: 503 });
    expect(w.stored()?.processedAt).toBeNull();

    await expect(w.deliver()).resolves.toMatchObject({ duplicate: false });
    expect(w.stored()?.processedAt).not.toBeNull();

    await expect(w.deliver()).resolves.toMatchObject({ duplicate: true });
    expect(settle).toHaveBeenCalledTimes(2);
  });

  it('does not ask again for what will always be refused', async () => {
    const w = world(() =>
      Promise.reject(new ConflictException('already paid')),
    );
    await expect(w.deliver()).resolves.toMatchObject({ deferred: true });
  });

  it('stops asking before the gateway switches the webhook off', async () => {
    const w = world(() => Promise.reject(new Error('always')));
    const answers: string[] = [];
    for (let n = 0; n < 8; n += 1) {
      answers.push(
        await w.deliver().then(
          () => 'ok',
          () => 'again',
        ),
      );
    }
    expect(answers).toEqual([...Array<string>(7).fill('again'), 'ok']);
  });
});
