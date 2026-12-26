import { createHmac } from 'node:crypto';
import { RazorpayGateway } from './razorpay.gateway';

const SECRET = 'test-secret';
const REPORT = { orderId: 'order_1', paymentId: 'pay_1' };
const signature = createHmac('sha256', SECRET)
  .update('order_1|pay_1')
  .digest('hex');

/** The gateway over a client that never leaves this process. */
function world(payment: Record<string, unknown>) {
  const request = jest.fn(() => Promise.resolve(payment));
  const client = {
    keyId: () => 'rzp_public',
    keySecret: () => SECRET,
    request,
  };
  return {
    request,
    gateway: new RazorpayGateway({} as never, client as never),
  };
}

describe('RazorpayGateway.verifyPayment', () => {
  it('answers FAILED for a wrong signature, without asking Razorpay', async () => {
    const w = world({});
    const answer = await w.gateway.verifyPayment({
      ...REPORT,
      signature: 'no',
    });
    expect(answer).toMatchObject({ status: 'FAILED' });
    expect(answer.refusal).toBeTruthy();
    expect(w.request).not.toHaveBeenCalled();
  });

  it("answers FAILED for another order's payment", async () => {
    const w = world({ id: 'pay_1', order_id: 'order_2', status: 'captured' });
    const answer = await w.gateway.verifyPayment({ ...REPORT, signature });
    expect(answer.status).toBe('FAILED');
    expect(answer.refusal).toBeTruthy();
  });

  it.each([
    ['captured', 'CAPTURED'],
    ['authorized', 'AUTHORIZED'],
    ['failed', 'FAILED'],
  ])('reads %s as %s, with no refusal', async (status, expected) => {
    const w = world({
      id: 'pay_1',
      order_id: 'order_1',
      amount: 94400,
      status,
    });
    const answer = await w.gateway.verifyPayment({ ...REPORT, signature });
    expect(answer).toMatchObject({ status: expected, amount: 944 });
    expect(answer.refusal).toBeUndefined();
  });
});
