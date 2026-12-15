import { env } from '../config/env.js';
import type { OrderDoc } from '../models/Order.js';
import type { CheckoutSession, PaymentProvider } from './types.js';

/**
 * Development-only gateway. The "checkout URL" is a tiny page served by this API
 * (see routes/dev.ts) with Pay / Cancel buttons that drive the same order state
 * changes a real Stripe webhook would. Lets the React app build the full flow
 * without Stripe keys. Refused in production by config validation.
 */
export const mockProvider: PaymentProvider = {
  name: 'mock',
  async createCheckout(order: OrderDoc): Promise<CheckoutSession> {
    const sessionId = `mock_cs_${order._id}`;
    return {
      checkoutUrl: `${env.API_URL.replace(/\/$/, '')}/api/dev/mock-checkout/${order._id}?token=${order.accessToken}`,
      sessionId,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    };
  },
};
