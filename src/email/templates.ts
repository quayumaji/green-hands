import { env } from '../config/env.js';
import { RESTAURANT } from '../config/restaurant.js';
import type { OrderDoc } from '../models/Order.js';
import { formatMoney } from '../lib/money.js';
import { formatTimeLabel, zonedParts } from '../lib/hours.js';
import type { MailMessage } from './mailer.js';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function pickupLabel(o: OrderDoc): string {
  const p = zonedParts(o.pickupTime);
  const date = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(date);
  return `${day} at ${formatTimeLabel(o.pickupTime)}`;
}

function itemLines(o: OrderDoc): string[] {
  return o.items.map((it) => {
    const opts = it.selectedOptions.map((s) => `${s.groupName}: ${s.optionName}`).join(', ');
    const note = it.notes ? ` (note: ${it.notes})` : '';
    return `${it.quantity} x ${it.name}${opts ? ` [${opts}]` : ''}${note} - ${formatMoney(it.lineTotalCents, o.currency)}`;
  });
}

function totals(o: OrderDoc): string {
  return [
    `Subtotal: ${formatMoney(o.subtotalCents, o.currency)}`,
    `Tax: ${formatMoney(o.taxCents, o.currency)}`,
    `Total paid: ${formatMoney(o.totalCents, o.currency)}`,
  ].join('\n');
}

export function orderStatusUrl(o: OrderDoc): string {
  return `${env.FRONTEND_URL.replace(/\/$/, '')}/order/${o._id}?token=${o.accessToken}`;
}

export function customerConfirmation(o: OrderDoc): MailMessage {
  const lines = itemLines(o);
  const text = [
    `Hi ${o.customer.name},`,
    '',
    `Thank you for your order with ${RESTAURANT.name}. Your payment was received and the kitchen has your order.`,
    '',
    `Order number: ${o.orderNumber}`,
    `Pickup: ${pickupLabel(o)}`,
    `Pickup address: ${RESTAURANT.address.formatted}`,
    '',
    'Your order:',
    ...lines.map((l) => `  - ${l}`),
    '',
    totals(o),
    o.notes ? `\nYour notes: ${o.notes}` : '',
    '',
    `Track your order: ${orderStatusUrl(o)}`,
    '',
    `Questions? Call us at ${RESTAURANT.phone}.`,
    `${RESTAURANT.name}`,
  ]
    .filter((l) => l !== null)
    .join('\n');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#222">
      <h2 style="color:#1f6f3f">Thanks for your order, ${escapeHtml(o.customer.name)}!</h2>
      <p>Your payment was received and the kitchen has your order.</p>
      <p><strong>Order number:</strong> ${escapeHtml(o.orderNumber)}<br/>
         <strong>Pickup:</strong> ${escapeHtml(pickupLabel(o))}<br/>
         <strong>Address:</strong> ${escapeHtml(RESTAURANT.address.formatted)}</p>
      <ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
      <p>${totals(o).split('\n').map(escapeHtml).join('<br/>')}</p>
      ${o.notes ? `<p><em>Your notes: ${escapeHtml(o.notes)}</em></p>` : ''}
      <p><a href="${orderStatusUrl(o)}">Track your order</a></p>
      <p>Questions? Call us at ${escapeHtml(RESTAURANT.phone)}.<br/>${escapeHtml(RESTAURANT.name)}</p>
    </div>`;

  return { to: o.customer.email, subject: `Order ${o.orderNumber} confirmed - pickup ${pickupLabel(o)}`, text, html };
}

export function restaurantNewOrder(o: OrderDoc): MailMessage {
  const lines = itemLines(o);
  const text = [
    `NEW PAID ORDER ${o.orderNumber}`,
    '',
    `Pickup: ${pickupLabel(o)}`,
    `Customer: ${o.customer.name}`,
    `Phone: ${o.customer.phone}`,
    `Email: ${o.customer.email}`,
    '',
    'Items:',
    ...lines.map((l) => `  - ${l}`),
    '',
    totals(o),
    o.notes ? `\nCustomer notes: ${o.notes}` : '',
    '',
    `Manage this order in the admin dashboard: ${env.FRONTEND_URL.replace(/\/$/, '')}/admin/orders/${o._id}`,
  ].join('\n');

  return {
    to: env.RESTAURANT_NOTIFY_EMAIL,
    subject: `New order ${o.orderNumber} - pickup ${formatTimeLabel(o.pickupTime)} - ${formatMoney(o.totalCents, o.currency)}`,
    text,
    html: `<pre style="font-family:Arial,sans-serif;font-size:15px;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
    replyTo: o.customer.email,
  };
}

export function orderReady(o: OrderDoc): MailMessage {
  const text = `Hi ${o.customer.name},\n\nYour order ${o.orderNumber} is ready for pickup at ${RESTAURANT.address.formatted}.\n\nSee you soon!\n${RESTAURANT.name}`;
  return { to: o.customer.email, subject: `Order ${o.orderNumber} is ready for pickup`, text };
}

export function contactFormNotification(m: { name: string; email: string; phone?: string; subject?: string; message: string }): MailMessage {
  const text = [
    `New message from the website contact form`,
    '',
    `Name: ${m.name}`,
    `Email: ${m.email}`,
    m.phone ? `Phone: ${m.phone}` : null,
    m.subject ? `Subject: ${m.subject}` : null,
    '',
    m.message,
  ]
    .filter((l) => l !== null)
    .join('\n');
  return {
    to: env.RESTAURANT_NOTIFY_EMAIL,
    subject: `Website contact: ${m.subject || m.name}`,
    text,
    replyTo: m.email,
  };
}
