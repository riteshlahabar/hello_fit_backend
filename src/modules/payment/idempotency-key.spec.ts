import { orderIdempotencyKey } from './idempotency-key';

describe('orderIdempotencyKey', () => {
  it('keeps the same key of two orders apart, and always fits the column', () => {
    const long = 'k'.repeat(120);
    expect(orderIdempotencyKey('a', 'k')).not.toBe(
      orderIdempotencyKey('b', 'k'),
    );
    expect(orderIdempotencyKey('a', long)).not.toBe(
      orderIdempotencyKey('b', long),
    );
    expect(orderIdempotencyKey('a', long).length).toBeLessThanOrEqual(120);
  });
});
