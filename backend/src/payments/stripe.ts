import Stripe from 'stripe';
import { env } from '../config/env.js';
import type { OrderDoc } from '../models/Order.js';
import type { CheckoutSession, PaymentProvider } from './types.js';

let client: Stripe | null = null;

export function stripeClient(): Stripe {
  if (!client) {
    if (!env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not configured');
    client = new Stripe(env.STRIPE_SECRET_KEY);
  }
  return client;
}

function frontendUrl(path: string): string {
  return `${env.FRONTEND_URL.replace(/\/$/, '')}${path}`;
}

/**
 * Stripe Checkout (hosted page). The site never touches card data, which satisfies
 * the PRD's "PCI-compliant provider; no card data stored" requirement.
 */
export const stripeProvider: PaymentProvider = {
  name: 'stripe',
  async createCheckout(order: OrderDoc): Promise<CheckoutSession> {
    const stripe = stripeClient();
    const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60; // Stripe minimum is 30 minutes

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = order.items.map((it) => ({
      quantity: it.quantity,
      price_data: {
        currency: order.currency,
        unit_amount: it.unitPriceCents,
        product_data: {
          name: it.name,
          ...(it.selectedOptions.length
            ? { description: it.selectedOptions.map((s) => `${s.groupName}: ${s.optionName}`).join(', ') }
            : {}),
        },
      },
    }));

    if (order.taxCents > 0) {
      lineItems.push({
        quantity: 1,
        price_data: {
          currency: order.currency,
          unit_amount: order.taxCents,
          product_data: { name: `Sales tax (${(env.TAX_RATE * 100).toFixed(2).replace(/\.?0+$/, '')}%)` },
        },
      });
    }

    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        line_items: lineItems,
        customer_email: order.customer.email,
        client_reference_id: order.orderNumber,
        metadata: { orderId: String(order._id), orderNumber: order.orderNumber },
        payment_intent_data: {
          description: `${order.orderNumber} - pickup ${order.pickupTime.toISOString()}`,
          metadata: { orderId: String(order._id), orderNumber: order.orderNumber },
        },
        success_url: frontendUrl(`/order/${order._id}?token=${order.accessToken}&checkout=success`),
        cancel_url: frontendUrl(`/checkout?order=${order._id}&checkout=cancelled`),
        expires_at: expiresAt,
      },
      { idempotencyKey: `checkout-${order._id}` },
    );

    if (!session.url) throw new Error('Stripe did not return a checkout URL');
    return { checkoutUrl: session.url, sessionId: session.id, expiresAt: new Date(expiresAt * 1000) };
  },
};

/** Verifies the webhook signature and returns the typed event. Throws on a bad signature. */
export function constructStripeEvent(rawBody: Buffer, signature: string): Stripe.Event {
  if (!env.STRIPE_WEBHOOK_SECRET) throw new Error('STRIPE_WEBHOOK_SECRET is not configured');
  return stripeClient().webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
}
