import {
  mintCodeOtherThan,
  mintSessionCodes,
  withCustomerCodes,
} from './session-codes';

describe('mintSessionCodes', () => {
  it('makes two different four-digit codes', () => {
    for (let i = 0; i < 2_000; i += 1) {
      const { checkInOtp, checkOutOtp } = mintSessionCodes();

      expect(checkInOtp).toMatch(/^\d{4}$/);
      expect(checkOutOtp).toMatch(/^\d{4}$/);
      expect(checkOutOtp).not.toBe(checkInOtp);
    }
  });

  it('wraps past 9999 and keeps the leading zeros', () => {
    for (let i = 0; i < 2_000; i += 1) {
      const code = mintCodeOtherThan('9999');

      expect(code).toMatch(/^\d{4}$/);
      expect(code).not.toBe('9999');
    }
  });
});

describe('withCustomerCodes', () => {
  const seen = (status: string) => {
    const { checkInOtp, checkOutOtp } = withCustomerCodes({
      status,
      checkInOtp: '1111',
      checkOutOtp: '2222',
    });
    return [checkInOtp, checkOutOtp];
  };

  it.each(['PENDING_PAYMENT', 'CONFIRMED', 'ASSIGNED', 'EN_ROUTE'])(
    '%s shows the Start OTP only',
    (status) => expect(seen(status)).toEqual(['1111', null]),
  );

  it('IN_PROGRESS shows the End OTP only', () => {
    expect(seen('IN_PROGRESS')).toEqual([null, '2222']);
  });

  it.each([
    'COMPLETED',
    'CANCELLED_BY_CUSTOMER',
    'CANCELLED_BY_TEACHER',
    'CANCELLED_BY_ADMIN',
    'NO_SHOW_CUSTOMER',
  ])('%s shows neither', (status) => expect(seen(status)).toEqual([null, null]));

  it('keeps the rest of the session', () => {
    expect(
      withCustomerCodes({
        id: 's1',
        status: 'COMPLETED',
        checkInOtp: '1111',
        checkOutOtp: '2222',
      }).id,
    ).toBe('s1');
  });
});
