import { Router } from 'express';
import { env } from '../config/env.js';
import { formatMoney } from '../lib/money.js';
import { findOrderForCustomer, markCheckoutAbandoned, markOrderPaid } from '../services/orderService.js';

/**
 * Only mounted when PAYMENTS_PROVIDER=mock (never in production).
 * Simulates the hosted Stripe Checkout page so the frontend can exercise the
 * full order -> pay -> confirmation flow locally.
 */
export const devRouter = Router();

const frontend = (path: string) => `${env.FRONTEND_URL.replace(/\/$/, '')}${path}`;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

devRouter.get('/mock-checkout/:id', async (req, res) => {
  const order = await findOrderForCustomer(req.params.id as string, req.query.token as string | undefined);
  const token = encodeURIComponent(order.accessToken);
  const rows = order.items
    .map((it) => `<tr><td>${it.quantity} x ${escapeHtml(it.name)}<br><small>${escapeHtml(it.selectedOptions.map((s) => `${s.groupName}: ${s.optionName}`).join(', '))}</small></td><td align="right">${formatMoney(it.lineTotalCents, order.currency)}</td></tr>`)
    .join('');
  res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"><title>Mock checkout</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;max-width:520px;margin:40px auto;padding:0 16px;color:#222}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #eee}
button{padding:12px 20px;font-size:16px;border:0;border-radius:8px;cursor:pointer}.pay{background:#1f6f3f;color:#fff}.cancel{background:#eee}.tag{background:#fde68a;padding:4px 8px;border-radius:6px;font-size:12px}</style></head><body>
<span class="tag">MOCK PAYMENT - development only</span>
<h2>Green Hands - order ${escapeHtml(order.orderNumber)}</h2>
<p>Status: <strong>${escapeHtml(order.status)}</strong></p>
<table>${rows}<tr><td>Tax</td><td align="right">${formatMoney(order.taxCents, order.currency)}</td></tr><tr><td><strong>Total</strong></td><td align="right"><strong>${formatMoney(order.totalCents, order.currency)}</strong></td></tr></table>
<p style="margin-top:24px;display:flex;gap:12px">
<form method="post" action="/api/dev/mock-checkout/${order._id}/complete?token=${token}"><button class="pay" ${order.status !== 'pending_payment' ? 'disabled' : ''}>Pay ${formatMoney(order.totalCents, order.currency)}</button></form>
<form method="post" action="/api/dev/mock-checkout/${order._id}/cancel?token=${token}"><button class="cancel" ${order.status !== 'pending_payment' ? 'disabled' : ''}>Cancel</button></form>
</p></body></html>`);
});

/** Simulates checkout.session.completed. Add ?redirect=0 to get JSON instead of the success redirect. */
devRouter.post('/mock-checkout/:id/complete', async (req, res) => {
  const order = await findOrderForCustomer(req.params.id as string, req.query.token as string | undefined);
  const paid = await markOrderPaid(String(order._id), {
    checkoutSessionId: `mock_cs_${order._id}`,
    paymentIntentId: `mock_pi_${order._id}`,
    receiptUrl: `${env.API_URL}/api/dev/mock-checkout/${order._id}?token=${encodeURIComponent(order.accessToken)}`,
  }, 'mock-gateway');
  if (req.query.redirect === '0') {
    res.json({ ok: true, status: paid.status });
    return;
  }
  res.redirect(303, frontend(`/order/${order._id}?token=${encodeURIComponent(order.accessToken)}&checkout=success`));
});

/** Simulates the customer pressing "back" on the hosted checkout page. */
devRouter.post('/mock-checkout/:id/cancel', async (req, res) => {
  const order = await findOrderForCustomer(req.params.id as string, req.query.token as string | undefined);
  await markCheckoutAbandoned(String(order._id), 'mock-gateway');
  if (req.query.redirect === '0') {
    res.json({ ok: true, status: 'cancelled' });
    return;
  }
  res.redirect(303, frontend(`/checkout?order=${order._id}&checkout=cancelled`));
});
