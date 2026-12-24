import { formatDate } from '../../../common/dates/format';
import { PaymentState } from '../../../generated/prisma/enums';
import { rupees } from './receipt.money';
import type { ReceiptRecord } from './receipt.repository';
import type { Fact, RefundRow } from './receipt.view';

type PaymentPart = ReceiptRecord['booking']['payments'][number];
type RefundPart = ReceiptRecord['booking']['refunds'][number];

/** The states in which no money was taken. Named this way round so a payment
 * refunded in part or in full keeps its method, reference and date. */
export const NOT_TAKEN: PaymentState[] = [
  PaymentState.CREATED,
  PaymentState.AUTHORIZED,
  PaymentState.FAILED,
];

/** Razorpay's own method words, as a person writes them. */
const METHODS: Record<string, string> = {
  upi: 'UPI',
  card: 'Card',
  netbanking: 'Net banking',
  wallet: 'Wallet',
  emi: 'EMI',
  paylater: 'Pay later',
};

function methodText({ gateway, method }: PaymentPart): string {
  if (gateway === 'WALLET') return 'HelloFit wallet';
  if (gateway === 'CASH') return 'Cash';
  if (!method) return 'Online';
  return METHODS[method] ?? method.charAt(0).toUpperCase() + method.slice(1);
}

export function paymentFacts(payment: PaymentPart | undefined): Fact[] {
  if (!payment) return [];

  return [
    { label: 'Payment method', value: methodText(payment) },
    ...(payment.gatewayPaymentId
      ? [{ label: 'Payment reference', value: payment.gatewayPaymentId }]
      : []),
    ...(payment.paidAt
      ? [{ label: 'Paid on', value: formatDate(payment.paidAt) }]
      : []),
  ];
}

export const refundRows = (refunds: RefundPart[]): RefundRow[] =>
  refunds.map((refund) => ({
    date: formatDate(refund.processedAt ?? refund.createdAt),
    to:
      refund.mode === 'WALLET' ? 'HelloFit wallet' : 'Original payment method',
    status: refund.status === 'COMPLETED' ? 'Refunded' : 'In progress',
    amount: rupees(refund.amount),
  }));
