import { env } from '../config/env.js';
import { mockProvider } from './mock.js';
import { stripeProvider } from './stripe.js';
import type { PaymentProvider } from './types.js';

export function paymentProvider(): PaymentProvider {
  return env.PAYMENTS_PROVIDER === 'stripe' ? stripeProvider : mockProvider;
}

export type { PaymentProvider, CheckoutSession } from './types.js';
