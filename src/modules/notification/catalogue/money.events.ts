import {
  IN_APP,
  PUSH,
  PUSH_SMS,
  PUSH_SMS_EMAIL,
  type EventDefinition,
} from './event-definition';

/** The matrix rows for refunds, the wallet and payouts. */
export const MONEY_EVENTS = {
  // -------------------------------------------------------------- money
  'refund.initiated': {
    description: 'Refund initiated',
    variables: ['bookingCode', 'amount', 'mode'],
    customer: PUSH_SMS_EMAIL,
    admin: IN_APP,
  },
  'refund.completed': {
    description: 'Refund settled',
    variables: ['bookingCode', 'amount', 'mode'],
    customer: PUSH_SMS_EMAIL,
    admin: IN_APP,
  },
  /** The gateway did not take it and it is not tried again (26-12-2026). */
  'refund.failed': {
    description: 'Refund could not be sent',
    variables: ['bookingCode', 'amount', 'reason'],
    admin: IN_APP,
  },
  'wallet.credited': {
    description: 'Wallet credited',
    variables: ['amount', 'balance', 'reason'],
    customer: PUSH,
  },
  'payout.paid': {
    description: 'Weekly payout settled',
    variables: ['cycleFrom', 'cycleTo', 'net', 'utr'],
    instructor: PUSH_SMS,
  },
  'payout.failed': {
    description: 'Payout transfer failed',
    variables: ['cycleFrom', 'cycleTo', 'reason'],
    instructor: PUSH_SMS,
    admin: IN_APP,
  },
} as const satisfies Record<string, EventDefinition>;
