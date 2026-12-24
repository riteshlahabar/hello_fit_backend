import { Decimal } from '@prisma/client/runtime/client';
import { PaymentState } from '../../../generated/prisma/enums';
import { DEFAULT_SETTINGS } from '../../settings/settings.defaults';
import { drawReceipt } from './receipt.pdf';
import { rupees } from './receipt.money';
import { NOT_TAKEN } from './receipt-payment.view';
import type { ReceiptRecord } from './receipt.repository';
import { receiptFileName, toReceipt } from './receipt.view';

const rs = (value: string) => new Decimal(value);
const trainer = (name: string) => ({ instructor: { name } });
const { support } = DEFAULT_SETTINGS;

function record(
  booking: Partial<ReceiptRecord['booking']> = {},
): ReceiptRecord {
  return {
    invoiceNo: 'HF/2026-27/000123',
    // 01:30 on 25-12 in India, still the 24th in UTC.
    issuedAt: new Date('2026-12-24T20:00:00Z'),
    taxableValue: rs('1350'),
    taxBreakup: [
      { type: 'CGST', percent: 9, amount: 121.5 },
      { type: 'SGST', percent: 9, amount: 121.5 },
    ],
    total: rs('1593'),
    booking: {
      code: 'HF-1',
      sessionCount: 1,
      participantCount: 1,
      grossAmount: rs('1400'),
      travelCharge: rs('0'),
      addonAmount: rs('150'),
      discount: rs('200'),
      tax: rs('243'),
      walletApplied: rs('0'),
      customer: { name: 'आशा पाटील' },
      service: { name: 'Yoga' },
      package: null,
      coupon: { code: 'NEW200' },
      addons: [
        { quantity: 1, unitPrice: rs('100'), addon: { name: 'Mat' } },
        { quantity: 2, unitPrice: rs('25'), addon: { name: 'Band' } },
      ],
      sessions: [trainer('Sneha')],
      payments: [],
      refunds: [],
      ...booking,
    },
  };
}

describe('rupees', () => {
  it('groups the Indian way and keeps the paise', () => {
    expect(rupees(rs('0'))).toBe('₹0.00');
    expect(rupees(rs('999.5'))).toBe('₹999.50');
    expect(rupees(rs('1234.05'))).toBe('₹1,234.05');
    expect(rupees(rs('12345678.9'))).toBe('₹1,23,45,678.90');
  });
});

describe('toReceipt', () => {
  it('prints the stored figures in order', () => {
    const receipt = toReceipt(record(), support);
    expect(receipt.lines.map((l) => [l.label, l.amount])).toEqual([
      ['Yoga', '₹1,400.00'],
      ['Add-ons', '₹150.00'],
      ['Discount (coupon NEW200)', '-₹200.00'],
      ['Taxable value', '₹1,350.00'],
      ['CGST 9%', '₹121.50'],
      ['SGST 9%', '₹121.50'],
    ]);
    expect(receipt.lines[1].note).toBe('Mat ₹100.00, Band 2 × ₹25.00');
    expect(receipt.total).toBe('₹1,593.00');
  });

  it('dates in India time', () => {
    expect(toReceipt(record(), support).date).toBe('25-12-2026');
  });

  it('falls back to the booking tax when the split is not stored', () => {
    const plain = { ...record(), taxBreakup: null };
    expect(toReceipt(plain, support).lines.at(-1)).toEqual({
      label: 'Tax',
      amount: '₹243.00',
    });
  });

  it('names the package, its free session and each trainer once', () => {
    const receipt = toReceipt(
      record({
        sessionCount: 2,
        participantCount: 3,
        package: { name: 'Trial' },
        sessions: [trainer('Sneha'), trainer('Rohan'), trainer('Sneha')],
      }),
      support,
    );
    expect(receipt.lines[0].note).toBe('Trial · 3 people');
    expect(receipt.facts.slice(2)).toEqual([
      { label: 'Sessions', value: '2 sessions + 1 free' },
      { label: 'Trainer', value: 'Sneha, Rohan' },
    ]);
  });

  it('leaves the trainer out while nobody is assigned', () => {
    const receipt = toReceipt(
      record({ sessions: [{ instructor: null }] }),
      support,
    );
    expect(receipt.facts.map((f) => f.label)).not.toContain('Trainer');
  });

  it('keeps the payment of a refunded booking', () => {
    expect(NOT_TAKEN).not.toContain(PaymentState.CAPTURED);
    expect(NOT_TAKEN).not.toContain(PaymentState.REFUNDED);
  });

  it('never prints the placeholder company details', () => {
    expect(toReceipt(record(), support).company).toEqual([]);
    expect(
      toReceipt(record(), { ...support, phone: '+91 98 1234 5678' }).company,
    ).toEqual(['+91 98 1234 5678']);
  });
});

describe('the file', () => {
  it('has a safe name', () => {
    expect(receiptFileName('HF/2026-27/000123')).toBe(
      'HelloFit-receipt-HF-2026-27-000123.pdf',
    );
    expect(receiptFileName('a"\r\nb')).toBe('HelloFit-receipt-a-b.pdf');
  });

  it('is a PDF', async () => {
    const body = await drawReceipt(toReceipt(record(), support));
    expect(body.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
