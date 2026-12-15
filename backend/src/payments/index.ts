import { env } from '../config/env.js';
import { cloverProvider } from './clover.js';
import { mockProvider } from './mock.js';
import { stripeProvider } from './stripe.js';
import type { PaymentProvider } from './types.js';

export function paymentProvider(): PaymentProvider {
  if (env.PAYMENTS_PROVIDER === 'stripe') return stripeProvider;
  if (env.PAYMENTS_PROVIDER === 'clover') return cloverProvider;
  return mockProvider;
}

export type { PaymentProvider, CheckoutSession } from './types.js';
