import { refundReport } from './refund-report';

const event = (name: string, entity: Record<string, unknown> = {}) => ({
  event: name,
  payload: {
    refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', status: name.slice(7), ...entity } },
  },
});

describe('refundReport', () => {
  it('reads the two ends of a refund', () => {
    const ids = { gatewayRefundId: 'rfnd_1', gatewayPaymentId: 'pay_1' };
    expect(refundReport(event('refund.processed'))).toEqual({ ...ids, isDone: true });
    expect(refundReport(event('refund.failed'))).toEqual({ ...ids, isDone: false });
  });

  it('reads nothing else', () => {
    expect(refundReport(event('refund.created', { status: 'processed' }))).toBeNull();
    expect(refundReport(event('refund.speed_changed', { status: 'processed' }))).toBeNull();
    expect(refundReport(event('payment.captured'))).toBeNull();
    expect(refundReport({})).toBeNull();
  });

  it('believes no event that contradicts itself or is incomplete', () => {
    expect(refundReport(event('refund.processed', { status: 'pending' }))).toBeNull();
    expect(refundReport(event('refund.failed', { id: undefined }))).toBeNull();
    expect(refundReport({ event: 'refund.failed' })).toBeNull();
  });
});
