import { hideCodes, maskEmail, maskMobile, pathOnly } from './mask';

describe('what a log line may carry', () => {
  it('keeps only the last four digits of a mobile', () => {
    expect(maskMobile('9876543210')).toBe('****3210');
    expect(maskMobile('1234')).toBe('****');
  });

  it('keeps the first letter and the domain of an email', () => {
    expect(maskEmail('asha@example.com')).toBe('a***@example.com');
    expect(maskEmail('nonsense')).toBe('****');
  });

  it('hides an OTP and a session code inside a message', () => {
    expect(hideCodes('Your code is 482913.')).toBe('Your code is ****.');
    expect(hideCodes('Start OTP 0042, call 9876543210')).toBe(
      'Start OTP ****, call ****',
    );
    expect(hideCodes('Session 2 of 12')).toBe('Session 2 of 12');
  });

  it('drops the query from a path', () => {
    expect(pathOnly('/api/v1/admin/customers?q=9876543210')).toBe(
      '/api/v1/admin/customers',
    );
    expect(pathOnly('/api/v1/health')).toBe('/api/v1/health');
  });
});
