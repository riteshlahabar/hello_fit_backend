import { supportMessageWhere } from './support-message.query';
import { supportMessageView } from './support-message.view';
import {
  cleanLine,
  cleanMobile,
  cleanOptionalLine,
  cleanText,
  messageNumber,
  parseMessageNumber,
} from './support.rules';

describe('message number', () => {
  it('is padded, and read back in any spelling', () => {
    expect(messageNumber(123)).toBe('SUP-000123');
    expect(messageNumber(1_234_567)).toBe('SUP-1234567');
    for (const text of ['SUP-000123', 'sup-123', ' 123 ', '000123']) {
      expect(parseMessageNumber(text)).toBe(123);
    }
  });

  it('is not read out of other text or a mobile number', () => {
    for (const text of ['HF-000123', '9876543210', 'refund', '']) {
      expect(parseMessageNumber(text)).toBeNull();
    }
  });
});

describe('what a person typed', () => {
  it('loses control characters but keeps its lines', () => {
    expect(cleanText('  a\u0000b\r\nc\td\u0007 ')).toBe('ab\nc\td');
    expect(cleanText('योग ₹500 🙂')).toBe('योग ₹500 🙂');
    expect(cleanLine(' Asha \n  Patil ')).toBe('Asha Patil');
  });

  it('is left for the validator when it is not text', () => {
    const notText = { a: 1 };
    expect(cleanText(notText)).toBe(notText);
    expect(cleanMobile(5)).toBe(5);
  });

  it('is "not sent" when an optional field is empty', () => {
    for (const value of ['', '   ', null]) {
      expect(cleanOptionalLine(value)).toBeUndefined();
      expect(cleanMobile(value)).toBeUndefined();
    }
  });
});

describe('mobile', () => {
  it('takes the ways an Indian number is written', () => {
    for (const text of ['9876543210', '+91 98765 43210', '09876543210', '91-9876543210']) {
      expect(cleanMobile(text)).toBe('9876543210');
    }
  });

  it('does not cut a wrong number down to a right one', () => {
    expect(cleanMobile('123459876543210')).toBe('123459876543210');
    expect(cleanMobile('98765x43210')).toBe('98765x43210');
  });
});

describe('admin filters', () => {
  it('reads both days in India, the last one included', () => {
    expect(
      supportMessageWhere({ from: '24-12-2026', to: '24-12-2026' }).createdAt,
    ).toEqual({
      gte: new Date('2026-12-23T18:30:00.000Z'),
      lt: new Date('2026-12-24T18:30:00.000Z'),
    });
  });

  it('refuses a range that ends before it starts', () => {
    expect(() =>
      supportMessageWhere({ from: '25-12-2026', to: '24-12-2026' }),
    ).toThrow('must not be after');
  });

  it('asks for nothing when no filter is set', () => {
    expect(supportMessageWhere({ q: '  ' })).toEqual({});
  });
});

describe('admin row', () => {
  const row = {
    id: 'x',
    number: 7,
    name: 'Asha',
    mobile: '9876543210',
    email: null,
    topic: 'BOOKING' as const,
    bookingRef: 'HF-000009',
    message: 'Hello there',
    status: 'NEW' as const,
    createdAt: new Date('2026-12-24T19:00:00.000Z'),
    booking: null,
  };

  it('prints India time and marks a typed booking as not verified', () => {
    expect(supportMessageView(row)).toMatchObject({
      number: 'SUP-000007',
      createdAt: '25-12-2026 00:30:00',
      booking: 'HF-000009',
      bookingVerified: false,
    });
  });

  it('prefers the linked booking', () => {
    expect(
      supportMessageView({ ...row, bookingRef: null, booking: { code: 'HF-000001' } }),
    ).toMatchObject({ booking: 'HF-000001', bookingVerified: true });
  });
});
