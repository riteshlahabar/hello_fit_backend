/**
 * The port every payment gateway implements. The spec requires a "pluggable
 * gateway interface so Stripe or PayU can be added", so nothing outside this
 * folder may mention Razorpay.
 */
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface GatewayOrder {
  /** The gateway's order id, handed to the client SDK. */
  orderId: string;
  amount: number;
  currency: string;
  /** Public key the mobile/web SDK needs; never the secret. */
  publicKey?: string;
}

export interface GatewayPaymentDetails {
  paymentId: string;
  orderId: string;
  amount: number;
  status: 'CAPTURED' | 'AUTHORIZED' | 'FAILED';
  method?: string;
  /**
   * Set with `FAILED` when the report itself was refused — a wrong signature,
   * another order's payment. `paymentId` is then only what the client claimed.
   */
  refusal?: string;
  raw: Record<string, unknown>;
}

export interface GatewayRefund {
  refundId: string;
  amount: number;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
}

/**
 * The gateway answered no: **this request gave nothing back**. Any other error
 * from `refund` leaves it open whether the money went.
 */
export class RefundRefused extends Error {
  constructor(
    message: string,
    /** The same request can never succeed, however often it is sent. */
    readonly permanent: boolean,
  ) {
    super(message);
  }
}

export interface PaymentGateway {
  readonly name: string;

  /** The key the client SDK opens an order with; never the secret. */
  publicKey(): string;

  createOrder(input: {
    amount: number;
    currency: string;
    /** Our booking code, so the gateway dashboard is reconcilable. */
    receipt: string;
    notes?: Record<string, string>;
    /** Gives up waiting for the answer after this. */
    timeoutMs: number;
  }): Promise<GatewayOrder>;

  /**
   * Confirms a client-reported payment really happened, by signature and by
   * asking the gateway. Never trust the client's word that it succeeded.
   * A report that does not hold is an answer (`FAILED`), not an exception.
   */
  verifyPayment(input: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): Promise<GatewayPaymentDetails>;

  /** Verifies an inbound webhook's signature against the raw body. */
  verifyWebhookSignature(rawBody: string, signature: string): boolean;

  /**
   * Gives money back once per `refundId`. A request whose answer was lost is
   * sent again with the same `idempotencyKey` and the same amount.
   */
  refund(input: {
    paymentId: string;
    amount: number;
    /** Our refund row's id; `findRefund` looks for it. */
    refundId: string;
    idempotencyKey: string;
  }): Promise<GatewayRefund>;

  /** The refund it made for our `refundId`, or null when there is none. */
  findRefund(input: {
    paymentId: string;
    refundId: string;
  }): Promise<GatewayRefund | null>;
}
