import crypto from 'node:crypto';
import { env } from '../config/env.js';
import type { OrderDoc } from '../models/Order.js';
import type { CheckoutSession, PaymentProvider } from './types.js';

/**
 * Clover Hosted Checkout (https://docs.clover.com/dev/docs/hosted-checkout-api).
 *
 * The customer is redirected to a Clover-hosted payment page, so card data never touches
 * this server. Clover then calls POST /api/webhooks/clover with the result, signed with the
 * merchant's Hosted Checkout signing secret.
 */

const SANDBOX_BASE = 'https://apisandbox.dev.clover.com';
const PRODUCTION_BASE = 'https://api.clover.com';

export function cloverBaseUrl(): string {
  if (env.CLOVER_API_BASE) return env.CLOVER_API_BASE.replace(/\/$/, '');
  return env.CLOVER_ENVIRONMENT === 'production' ? PRODUCTION_BASE : SANDBOX_BASE;
}

function frontendUrl(path: string): string {
  return `${env.FRONTEND_URL.replace(/\/$/, '')}${path}`;
}

/** Splits "Ada Lovelace" into first/last for Clover's customer object. */
function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/);
  const firstName = parts.shift() ?? full;
  return { firstName, lastName: parts.join(' ') || '-' };
}

interface CloverCheckoutResponse {
  href?: string;
  checkoutSessionId?: string;
  expirationTime?: number | string;
  message?: string;
  error?: { message?: string; code?: string; type?: string };
}

export const cloverProvider: PaymentProvider = {
  name: 'clover',
  async createCheckout(order: OrderDoc): Promise<CheckoutSession> {
    if (!env.CLOVER_MERCHANT_ID || !env.CLOVER_PRIVATE_TOKEN) throw new Error('Clover credentials are not configured');

    const lineItems = order.items.map((it) => ({
      name: it.name.slice(0, 127),
      price: it.unitPriceCents,
      unitQty: it.quantity,
      note: [it.selectedOptions.map((s) => `${s.groupName}: ${s.optionName}`).join(', '), it.notes].filter(Boolean).join(' | ').slice(0, 255) || undefined,
    }));
    // Tax is charged as its own line so Clover's total matches ours exactly, without
    // depending on a tax-rate id configured in the merchant's Clover account.
    if (order.taxCents > 0) {
      lineItems.push({ name: `Sales tax (${(env.TAX_RATE * 100).toFixed(2).replace(/\.?0+$/, '')}%)`, price: order.taxCents, unitQty: 1, note: undefined });
    }

    const token = encodeURIComponent(order.accessToken);
    const body = {
      customer: { ...splitName(order.customer.name), email: order.customer.email, phoneNumber: order.customer.phone.replace(/[^\d+]/g, '').slice(0, 20) },
      shoppingCart: { lineItems },
      redirectUrls: {
        success: frontendUrl(`/order/${order._id}?token=${token}&checkout=success`),
        failure: frontendUrl(`/order/${order._id}?token=${token}&checkout=failed`),
        cancel: frontendUrl(`/checkout?order=${order._id}&checkout=cancelled`),
      },
    };

    const res = await fetch(`${cloverBaseUrl()}/invoicingcheckoutservice/v1/checkouts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.CLOVER_PRIVATE_TOKEN}`,
        'X-Clover-Merchant-Id': env.CLOVER_MERCHANT_ID,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'green-hands-api/1.0',
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as CloverCheckoutResponse;
    if (!res.ok || !data.href || !data.checkoutSessionId) {
      throw new Error(`Clover checkout failed (${res.status}): ${data.error?.message ?? data.message ?? 'no checkout URL returned'}`);
    }

    const expires = Number(data.expirationTime);
    return {
      checkoutUrl: data.href,
      sessionId: data.checkoutSessionId,
      // Clover sessions last 15 minutes; it returns epoch milliseconds.
      expiresAt: Number.isFinite(expires) && expires > 0 ? new Date(expires) : new Date(Date.now() + 15 * 60 * 1000),
    };
  },
};

/**
 * Verifies the Clover-Signature header: "t=<unix seconds>,v1=<hex HMAC-SHA256 of `${t}.${rawBody}`>".
 * Rejects signatures older than `toleranceSec` to stop replays.
 */
export function verifyCloverSignature(rawBody: Buffer, header: string | undefined, secret: string, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(',').map((kv) => {
      const i = kv.indexOf('=');
      return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()];
    }),
  );
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1 || !/^\d+$/.test(t)) return false;
  if (Math.abs(nowSec - Number(t)) > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.`).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(v1.toLowerCase(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface CloverWebhookEvent {
  type: string;
  status: string;
  paymentId?: string;
  checkoutSessionId?: string;
  merchantId?: string;
  message?: string;
}

/** Reads the webhook body tolerantly: Clover's docs list the fields by label, not by exact key casing. */
export function parseCloverWebhook(payload: Record<string, unknown>): CloverWebhookEvent {
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = payload[k];
      if (typeof v === 'string' && v) return v;
    }
    return undefined;
  };
  return {
    type: (pick('type', 'Type') ?? '').toUpperCase(),
    status: (pick('status', 'Status') ?? '').toUpperCase(),
    paymentId: pick('id', 'Id', 'paymentId'),
    checkoutSessionId: pick('data', 'Data', 'checkoutSessionId'),
    merchantId: pick('merchantId', 'MerchantId'),
    message: pick('message', 'Message'),
  };
}
