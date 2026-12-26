import { RefundRefused } from './payment-gateway';
import { findRefund, refusalOf, sendRefund } from './razorpay-refunds';
import { RazorpayError, type RazorpayClient } from './razorpay.client';

const clientOf = (request: jest.Mock) => ({ request }) as never as RazorpayClient;
const INPUT = {
  paymentId: 'pay_1',
  amount: 865.34,
  refundId: 'our-refund',
  idempotencyKey: 'our-refund-1',
};
const row = (id: string, refundId: string, status = 'processed') => ({
  id,
  amount: 100,
  status,
  notes: { refundId },
});

describe('sendRefund', () => {
  it('sends paise, our id twice over and the idempotency key', async () => {
    const request = jest.fn().mockResolvedValue(row('rfnd_1', 'our-refund'));
    const sent = await sendRefund(clientOf(request), INPUT);
    expect(sent).toEqual({ refundId: 'rfnd_1', amount: 1, status: 'PROCESSED' });
    const [method, path, body, options] = request.mock.calls[0] as unknown[];
    expect([method, path]).toEqual(['POST', '/payments/pay_1/refund']);
    expect(body).toEqual({
      amount: 86534,
      notes: { refundId: 'our-refund' },
      receipt: 'our-refund',
    });
    expect(options).toMatchObject({
      headers: { 'X-Refund-Idempotency': 'our-refund-1' },
    });
  });

  it('is not taken as refused when the answer was lost', async () => {
    const request = jest.fn().mockRejectedValue(new TypeError('fetch failed'));
    await expect(sendRefund(clientOf(request), INPUT)).rejects.not.toBeInstanceOf(
      RefundRefused,
    );
  });
});

describe('refusalOf', () => {
  it.each([
    [400, 'The payment has been fully refunded already.', true],
    [400, 'The payment status should be captured for action to be taken.', true],
    [400, 'The refund amount provided is greater than amount captured.', true],
    [400, 'Your account does not have enough balance to carry out the refund operation.', false],
    [401, 'The API key/secret provided is invalid.', false],
    [429, 'Too many requests', false],
  ])('%i "%s" gave nothing back; final: %s', (status, text, permanent) => {
    expect(refusalOf(new RazorpayError(status, text))).toMatchObject({
      message: text,
      permanent,
    });
  });

  it.each([
    [409, 'Another request with the same idempotency key is still in progress.'],
    [400, 'Duplicate receipt found for this refund request.'],
    [400, 'Request failed because another payment operation is in progress.'],
    [500, 'Server error'],
  ])('%i "%s" leaves it open', (status, text) => {
    expect(refusalOf(new RazorpayError(status, text))).toBeNull();
  });
});

describe('findRefund', () => {
  const pages = (...items: unknown[][]) =>
    items.reduce<jest.Mock>(
      (mock, page) => mock.mockResolvedValueOnce({ items: page }),
      jest.fn(),
    );

  it('finds ours by its note, on a later page too', async () => {
    const others = Array.from({ length: 100 }, (_, n) => row(`rfnd_${n}`, 'x'));
    const request = pages(others, [row('rfnd_ours', 'our-refund', 'pending')]);
    expect(await findRefund(clientOf(request), INPUT)).toMatchObject({
      refundId: 'rfnd_ours',
      status: 'PENDING',
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('answers null when there is none, with or without notes', async () => {
    const request = pages([row('rfnd_1', 'x'), { id: 'rfnd_2', notes: [] }]);
    expect(await findRefund(clientOf(request), INPUT)).toBeNull();
  });

  it('prefers one that went through to one that failed', async () => {
    const request = pages([
      row('rfnd_1', 'our-refund', 'failed'),
      row('rfnd_2', 'our-refund'),
    ]);
    expect(await findRefund(clientOf(request), INPUT)).toMatchObject({
      refundId: 'rfnd_2',
    });
  });

  it('never reads a strange answer as "none"', async () => {
    const request = jest.fn().mockResolvedValue({});
    await expect(findRefund(clientOf(request), INPUT)).rejects.toThrow();
  });
});
