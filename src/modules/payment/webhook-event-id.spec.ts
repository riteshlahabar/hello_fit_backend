import { webhookEventId } from './webhook-event-id';

const event = (type: string, paymentId = 'pay_1') => ({
  event: type,
  payload: { payment: { entity: { id: paymentId } } },
});

describe('webhookEventId', () => {
  it('uses the header Razorpay sends', () => {
    expect(webhookEventId('evt_9', event('payment.captured'), '{}')).toBe(
      'evt_9',
    );
  });

  it('keeps authorized and captured of one payment apart', () => {
    const authorized = webhookEventId(undefined, event('payment.authorized'), 'a');
    const captured = webhookEventId(' ', event('payment.captured'), 'b');
    expect(authorized).not.toBe(captured);
  });

  it('keeps two refunds of one payment apart', () => {
    const refund = (id: string) => ({
      event: 'refund.processed',
      payload: { refund: { entity: { id } }, payment: { entity: { id: 'pay_1' } } },
    });
    const first = webhookEventId(undefined, refund('rfnd_1'), 'a');
    expect(first).not.toBe(webhookEventId(undefined, refund('rfnd_2'), 'b'));
    expect(first).toBe(webhookEventId(undefined, refund('rfnd_1'), 'c'));
  });

  it('answers the same id when a delivery is repeated', () => {
    const once = webhookEventId(undefined, event('payment.captured'), 'a');
    const again = webhookEventId(undefined, event('payment.captured'), 'a');
    expect(once).toBe(again);
  });

  it('falls back to the body when the event names nothing', () => {
    expect(webhookEventId(undefined, {}, 'x')).toBe(
      webhookEventId(undefined, {}, 'x'),
    );
    expect(webhookEventId(undefined, {}, 'x')).not.toBe(
      webhookEventId(undefined, {}, 'y'),
    );
  });

  it('fits the column', () => {
    const long = 'e'.repeat(400);
    expect(webhookEventId(long, {}, '').length).toBeLessThanOrEqual(160);
    expect(webhookEventId(long, {}, '')).not.toBe(webhookEventId(`${long}f`, {}, ''));
  });
});
