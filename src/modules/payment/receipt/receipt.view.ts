import { formatDate } from '../../../common/dates/format';
import { companyLines, type CompanyContact } from './receipt-company';
import { isZero, rupees } from './receipt.money';
import { paymentFacts, refundRows } from './receipt-payment.view';
import type { ReceiptRecord } from './receipt.repository';
import { taxLines } from './receipt-tax';

export interface Fact {
  label: string;
  value: string;
}

export interface MoneyLine {
  label: string;
  /** Smaller text under the label. */
  note?: string;
  amount: string;
}

export interface RefundRow {
  date: string;
  to: string;
  status: string;
  amount: string;
}

/** The receipt as text, in the order it is printed. */
export interface ReceiptContent {
  number: string;
  date: string;
  company: string[];
  facts: Fact[];
  lines: MoneyLine[];
  total: string;
  payment: Fact[];
  refunds: RefundRow[];
}

type BookingPart = ReceiptRecord['booking'];

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

/** `sessionCount` is the paid ones; a package's free sessions are the rows
 * beyond it. */
function sessionsText(booking: BookingPart): string {
  const paid = plural(booking.sessionCount, 'session', 'sessions');
  const free = booking.sessions.length - booking.sessionCount;
  return free > 0 ? `${paid} + ${free} free` : paid;
}

function trainerNames(booking: BookingPart): string {
  const names = booking.sessions.flatMap((s) => s.instructor?.name ?? []);
  return [...new Set(names)].join(', ');
}

function facts(booking: BookingPart): Fact[] {
  const trainer = trainerNames(booking);

  return [
    { label: 'Customer', value: booking.customer.name },
    { label: 'Booking ID', value: booking.code },
    { label: 'Sessions', value: sessionsText(booking) },
    ...(trainer ? [{ label: 'Trainer', value: trainer }] : []),
  ];
}

function serviceNote(booking: BookingPart): string | undefined {
  const parts = [
    booking.package?.name,
    booking.participantCount > 1
      ? plural(booking.participantCount, 'person', 'people')
      : undefined,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

const addonNote = (booking: BookingPart): string =>
  booking.addons
    .map(({ addon, quantity, unitPrice }) =>
      quantity > 1
        ? `${addon.name} ${quantity} × ${rupees(unitPrice)}`
        : `${addon.name} ${rupees(unitPrice)}`,
    )
    .join(', ');

/** Every amount is a stored column. A charge of zero was never made, so it
 * has no line. */
function moneyLines(record: ReceiptRecord): MoneyLine[] {
  const { booking } = record;
  const lines: MoneyLine[] = [
    {
      label: booking.service.name,
      note: serviceNote(booking),
      amount: rupees(booking.grossAmount),
    },
  ];

  if (!isZero(booking.travelCharge)) {
    lines.push({ label: 'Travel', amount: rupees(booking.travelCharge) });
  }
  if (!isZero(booking.addonAmount)) {
    lines.push({
      label: 'Add-ons',
      note: addonNote(booking) || undefined,
      amount: rupees(booking.addonAmount),
    });
  }
  if (!isZero(booking.discount)) {
    const code = booking.coupon?.code;
    lines.push({
      label: code ? `Discount (coupon ${code})` : 'Discount',
      amount: `-${rupees(booking.discount)}`,
    });
  }

  lines.push(
    { label: 'Taxable value', amount: rupees(record.taxableValue) },
    ...taxLines(record.taxBreakup, booking.tax),
  );

  if (!isZero(booking.walletApplied)) {
    lines.push({
      label: 'Wallet used',
      amount: `-${rupees(booking.walletApplied)}`,
    });
  }
  return lines;
}

export function toReceipt(
  record: ReceiptRecord,
  contact: CompanyContact,
): ReceiptContent {
  return {
    number: record.invoiceNo,
    date: formatDate(record.issuedAt),
    company: companyLines(contact),
    facts: facts(record.booking),
    lines: moneyLines(record),
    total: rupees(record.total),
    payment: paymentFacts(record.booking.payments[0]),
    refunds: refundRows(record.booking.refunds),
  };
}

/** `HF/2026-27/000001` → `HelloFit-receipt-HF-2026-27-000001.pdf`. */
export const receiptFileName = (invoiceNo: string): string =>
  `HelloFit-receipt-${invoiceNo.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
