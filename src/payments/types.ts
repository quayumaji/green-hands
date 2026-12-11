import type { OrderDoc } from '../models/Order.js';

export interface CheckoutSession {
  /** Where the frontend must redirect the customer to pay. */
  checkoutUrl: string;
  /** Gateway-side id, stored on the order for webhook reconciliation. */
  sessionId: string;
  /** When the gateway will expire the session, if known. */
  expiresAt?: Date;
}

export interface PaymentProvider {
  readonly name: 'stripe' | 'clover' | 'mock';
  createCheckout(order: OrderDoc): Promise<CheckoutSession>;
}
