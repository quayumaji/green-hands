import express, { Router } from 'express';
import type Stripe from 'stripe';
import { env } from '../config/env.js';
import { Order } from '../models/Order.js';
import { constructStripeEvent } from '../payments/stripe.js';
import { parseCloverWebhook, verifyCloverSignature } from '../payments/clover.js';
import { markCheckoutAbandoned, markOrderPaid, markPaymentFailed } from '../services/orderService.js';

export const webhooksRouter = Router();

/**
 * Stripe -> POST /api/webhooks/stripe
 * Must receive the raw body for signature verification, so this router is mounted
 * before express.json() in app.ts. Always answer 2xx once the event is understood,
 * otherwise Stripe retries for up to 3 days.
 */
webhooksRouter.post('/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  if (env.PAYMENTS_PROVIDER !== 'stripe') {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Stripe is not the active payment provider' } });
    return;
  }
  const signature = req.headers['stripe-signature'];
  if (typeof signature !== 'string') {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Missing stripe-signature header' } });
    return;
  }

  let event: Stripe.Event;
  try {
    event = constructStripeEvent(req.body as Buffer, signature);
  } catch (err) {
    console.warn('[stripe] webhook signature verification failed', (err as Error).message);
    res.status(400).json({ error: { code: 'BAD_SIGNATURE', message: 'Invalid signature' } });
    return;
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object;
      const orderId = session.metadata?.orderId;
      if (orderId && session.payment_status === 'paid') {
        await markOrderPaid(orderId, {
          checkoutSessionId: session.id,
          paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id,
          paidAt: new Date(event.created * 1000),
        });
      }
      break;
    }
    case 'checkout.session.async_payment_failed': {
      const orderId = event.data.object.metadata?.orderId;
      if (orderId) await markPaymentFailed(orderId, 'stripe');
      break;
    }
    case 'checkout.session.expired': {
      const orderId = event.data.object.metadata?.orderId;
      if (orderId) await markCheckoutAbandoned(orderId, 'stripe:expired');
      break;
    }
    case 'charge.succeeded': {
      // Attach the receipt URL once the charge exists (arrives separately from the checkout event).
      const charge = event.data.object;
      const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
      if (pi && charge.receipt_url) {
        await Order.updateOne({ 'payment.paymentIntentId': pi }, { $set: { 'payment.receiptUrl': charge.receipt_url } });
      }
      break;
    }
    case 'charge.refunded': {
      const charge = event.data.object;
      const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
      if (pi && charge.refunded) {
        await Order.updateOne({ 'payment.paymentIntentId': pi }, { $set: { 'payment.status': 'refunded' } });
      }
      break;
    }
    default:
      break;
  }

  res.json({ received: true });
});

/**
 * Clover Hosted Checkout -> POST /api/webhooks/clover
 * Signed with the merchant's Hosted Checkout signing secret (Clover-Signature: t=...,v1=...).
 * The event carries the checkout session id, which we stored on the order when creating it.
 */
webhooksRouter.post('/clover', express.raw({ type: '*/*' }), async (req, res) => {
  if (env.PAYMENTS_PROVIDER !== 'clover' || !env.CLOVER_WEBHOOK_SECRET) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Clover is not the active payment provider' } });
    return;
  }
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  const signature = req.headers['clover-signature'];
  if (!verifyCloverSignature(raw, typeof signature === 'string' ? signature : undefined, env.CLOVER_WEBHOOK_SECRET)) {
    console.warn('[clover] webhook signature verification failed');
    res.status(400).json({ error: { code: 'BAD_SIGNATURE', message: 'Invalid signature' } });
    return;
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
  } catch {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Malformed JSON body' } });
    return;
  }
  const event = parseCloverWebhook(payload);
  if (event.merchantId && env.CLOVER_MERCHANT_ID && event.merchantId !== env.CLOVER_MERCHANT_ID) {
    console.warn(`[clover] webhook for unexpected merchant ${event.merchantId}`);
    res.json({ received: true });
    return;
  }
  if (event.type && event.type !== 'PAYMENT') {
    res.json({ received: true });
    return;
  }

  const order = event.checkoutSessionId ? await Order.findOne({ 'payment.checkoutSessionId': event.checkoutSessionId }) : null;
  if (!order) {
    // Answer 2xx so Clover does not retry forever; log so staff can reconcile in the Clover dashboard.
    console.warn(`[clover] no order for checkout session ${event.checkoutSessionId ?? '(missing)'} (payment ${event.paymentId ?? '?'}, ${event.status})`);
    res.json({ received: true });
    return;
  }

  if (event.status === 'APPROVED') {
    await markOrderPaid(String(order._id), { checkoutSessionId: event.checkoutSessionId, paymentIntentId: event.paymentId }, 'clover');
  } else if (event.status === 'DECLINED' || event.status === 'FAILED') {
    await markPaymentFailed(String(order._id), 'clover');
  }
  res.json({ received: true });
});
