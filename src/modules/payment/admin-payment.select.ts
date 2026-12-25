/**
 * What the transaction screens read. **No select here names `rawPayload`**:
 * see `AdminPaymentService` for why it never leaves the server.
 */

/** One row of the table. */
export const PAYMENT_ROW = {
  id: true,
  amount: true,
  method: true,
  status: true,
  gateway: true,
  gatewayOrderId: true,
  gatewayPaymentId: true,
  failureReason: true,
  paidAt: true,
  createdAt: true,
  booking: {
    select: {
      id: true,
      code: true,
      paymentStatus: true,
      customer: {
        select: {
          id: true,
          name: true,
          user: { select: { mobile: true } },
        },
      },
      // The provider, from the session rather than the booking: the
      // customer may request one at booking time
      // (`CreateBookingDto.instructorId`) or leave it to assignment,
      // and either way it is the session that carries the answer.
      sessions: {
        orderBy: { sequence: 'asc' },
        take: 1,
        select: {
          instructor: { select: { id: true, name: true } },
        },
      },
    },
  },
} as const;

/** One transaction's file. */
export const PAYMENT_DETAIL = {
  id: true,
  amount: true,
  method: true,
  status: true,
  gateway: true,
  gatewayOrderId: true,
  gatewayPaymentId: true,
  failureReason: true,
  paidAt: true,
  createdAt: true,
  bookingId: true,
  booking: {
    select: {
      id: true,
      code: true,
      payable: true,
      paymentStatus: true,
      customer: {
        select: {
          id: true,
          name: true,
          user: { select: { mobile: true, email: true } },
        },
      },
      service: { select: { name: true } },
      sessions: {
        orderBy: { sequence: 'asc' },
        select: {
          id: true,
          sequence: true,
          sessionDate: true,
          status: true,
          instructor: { select: { id: true, name: true } },
        },
      },
    },
  },
} as const;
