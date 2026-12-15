import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import { HttpError, badRequest, conflict, notFound, unprocessable } from '../lib/errors.js';
import { isValidPickupTime } from '../lib/hours.js';
import { calcTaxCents } from '../lib/money.js';
import { objectId } from '../lib/validate.js';
import { MenuItem, type MenuItemDoc } from '../models/MenuItem.js';
import { ADMIN_TRANSITIONS, Order, type OrderDoc, type OrderStatus } from '../models/Order.js';
import { nextSequence } from '../models/Counter.js';
import { paymentProvider } from '../payments/index.js';
import { sendMail } from '../email/mailer.js';
import { customerConfirmation, orderReady, restaurantNewOrder } from '../email/templates.js';

export const createOrderSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(200),
    phone: z.string().trim().min(7).max(30),
  }),
  /** ISO-8601 instant taken from GET /api/restaurant/pickup-slots */
  pickupTime: z.string().datetime({ offset: true }),
  notes: z.string().trim().max(500).default(''),
  items: z
    .array(
      z.object({
        menuItemId: objectId,
        quantity: z.number().int().min(1).max(50),
        selectedOptions: z.array(z.object({ groupId: objectId, optionId: objectId })).max(20).default([]),
        notes: z.string().trim().max(200).default(''),
      }),
    )
    .min(1, 'Cart is empty')
    .max(50),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

interface PricedItem {
  menuItemId: Types.ObjectId;
  name: string;
  unitPriceCents: number;
  quantity: number;
  selectedOptions: { groupId: Types.ObjectId; groupName: string; optionId: Types.ObjectId; optionName: string; priceDeltaCents: number }[];
  lineTotalCents: number;
  notes: string;
}

/** Re-prices the cart from the database so the client can never set its own prices. */
async function priceItems(items: CreateOrderInput['items']): Promise<PricedItem[]> {
  const ids = [...new Set(items.map((i) => i.menuItemId))];
  const docs = await MenuItem.find({ _id: { $in: ids } });
  const byId = new Map(docs.map((d) => [String(d._id), d as unknown as MenuItemDoc]));
  const problems: { path: string; message: string }[] = [];
  const priced: PricedItem[] = [];

  items.forEach((input, idx) => {
    const path = `items.${idx}`;
    const item = byId.get(input.menuItemId);
    if (!item) {
      problems.push({ path, message: 'Menu item no longer exists' });
      return;
    }
    if (!item.isAvailable) {
      problems.push({ path, message: `${item.name} is currently unavailable` });
      return;
    }
    if (!item.isPriceConfirmed) {
      problems.push({ path, message: `${item.name} cannot be ordered online yet` });
      return;
    }

    const selected: PricedItem['selectedOptions'] = [];
    let deltas = 0;
    const groups = item.optionGroups ?? [];
    const knownGroupIds = new Set(groups.map((g) => String(g._id)));

    for (const sel of input.selectedOptions) {
      if (!knownGroupIds.has(sel.groupId)) problems.push({ path: `${path}.selectedOptions`, message: `Unknown option group ${sel.groupId} for ${item.name}` });
    }

    for (const group of groups) {
      const picks = input.selectedOptions.filter((s) => s.groupId === String(group._id));
      const distinct = new Set(picks.map((p) => p.optionId));
      if (distinct.size !== picks.length) problems.push({ path: `${path}.selectedOptions`, message: `Duplicate option in "${group.name}"` });
      const min = group.required ? Math.max(1, group.minSelect) : group.minSelect;
      if (picks.length < min) problems.push({ path: `${path}.selectedOptions`, message: `Choose at least ${min} option(s) for "${group.name}"` });
      if (picks.length > group.maxSelect) problems.push({ path: `${path}.selectedOptions`, message: `Choose at most ${group.maxSelect} option(s) for "${group.name}"` });

      for (const pick of picks) {
        const option = (group.options ?? []).find((o) => String(o._id) === pick.optionId);
        if (!option) {
          problems.push({ path: `${path}.selectedOptions`, message: `Unknown option ${pick.optionId} in "${group.name}"` });
          continue;
        }
        if (!option.isAvailable) {
          problems.push({ path: `${path}.selectedOptions`, message: `"${option.name}" is currently unavailable` });
          continue;
        }
        deltas += option.priceDeltaCents;
        selected.push({ groupId: group._id, groupName: group.name, optionId: option._id, optionName: option.name, priceDeltaCents: option.priceDeltaCents });
      }
    }

    const unitPriceCents = item.priceCents + deltas;
    priced.push({
      menuItemId: item._id,
      name: item.name,
      unitPriceCents,
      quantity: input.quantity,
      selectedOptions: selected,
      lineTotalCents: unitPriceCents * input.quantity,
      notes: input.notes,
    });
  });

  if (problems.length) throw unprocessable('Some items in the cart cannot be ordered', problems);
  return priced;
}

export interface CreatedOrder {
  order: OrderDoc;
  checkoutUrl: string;
  expiresAt?: Date;
}

export async function createOrder(input: CreateOrderInput, now = new Date()): Promise<CreatedOrder> {
  const pickupTime = new Date(input.pickupTime);
  const pickupCheck = isValidPickupTime(pickupTime, now);
  if (!pickupCheck.ok) throw badRequest(pickupCheck.reason, [{ path: 'pickupTime', message: pickupCheck.reason }]);

  const items = await priceItems(input.items);
  const subtotalCents = items.reduce((sum, i) => sum + i.lineTotalCents, 0);
  const taxCents = calcTaxCents(subtotalCents, env.TAX_RATE);
  const totalCents = subtotalCents + taxCents;
  if (totalCents <= 0) throw badRequest('Order total must be greater than zero');

  const provider = paymentProvider();
  const seq = await nextSequence('orderNumber');
  const order = await Order.create({
    orderNumber: `GH-${1000 + seq}`,
    status: 'pending_payment',
    customer: input.customer,
    pickupTime,
    notes: input.notes,
    items,
    subtotalCents,
    taxCents,
    totalCents,
    currency: env.CURRENCY,
    payment: { provider: provider.name, status: 'unpaid' },
    accessToken: crypto.randomBytes(24).toString('base64url'),
    statusHistory: [{ status: 'pending_payment', at: now, by: 'customer' }],
  });

  try {
    const session = await provider.createCheckout(order as unknown as OrderDoc);
    order.payment.checkoutSessionId = session.sessionId;
    await order.save();
    return { order: order as unknown as OrderDoc, checkoutUrl: session.checkoutUrl, expiresAt: session.expiresAt };
  } catch (err) {
    console.error('[payments] failed to create checkout session', err);
    order.status = 'cancelled';
    order.statusHistory.push({ status: 'cancelled', at: new Date(), by: 'system:checkout-error' });
    await order.save();
    throw new HttpError(502, 'PAYMENT_GATEWAY_ERROR', 'Could not start the payment. Please try again.');
  }
}

/** Creates a fresh checkout session for an unpaid order (customer backed out and returned). */
export async function recreateCheckout(order: OrderDoc): Promise<CreatedOrder> {
  if (order.status !== 'pending_payment') throw conflict(`Order is ${order.status}; a new payment cannot be started`);
  const provider = paymentProvider();
  const session = await provider.createCheckout(order);
  await Order.updateOne({ _id: order._id }, { $set: { 'payment.checkoutSessionId': session.sessionId } });
  return { order, checkoutUrl: session.checkoutUrl, expiresAt: session.expiresAt };
}

export interface PaymentInfo {
  checkoutSessionId?: string;
  paymentIntentId?: string;
  receiptUrl?: string;
  paidAt?: Date;
}

/** Idempotent: safe to call for every webhook retry. Sends confirmation emails on the first successful call. */
export async function markOrderPaid(orderId: string, info: PaymentInfo, by = 'gateway'): Promise<OrderDoc> {
  const order = await Order.findById(orderId);
  if (!order) throw notFound('Order');
  if (order.payment.status === 'paid') return order as unknown as OrderDoc;
  if (order.status !== 'pending_payment') {
    // Payment arrived for an order the restaurant already cancelled; record it so staff can refund.
    console.warn(`[payments] payment received for order ${order.orderNumber} in status ${order.status}`);
  }

  order.status = 'paid';
  order.payment.status = 'paid';
  order.payment.paidAt = info.paidAt ?? new Date();
  if (info.checkoutSessionId) order.payment.checkoutSessionId = info.checkoutSessionId;
  if (info.paymentIntentId) order.payment.paymentIntentId = info.paymentIntentId;
  if (info.receiptUrl) order.payment.receiptUrl = info.receiptUrl;
  order.statusHistory.push({ status: 'paid', at: new Date(), by });
  await order.save();

  await sendOrderNotifications(order as unknown as OrderDoc);
  return order as unknown as OrderDoc;
}

async function sendOrderNotifications(order: OrderDoc): Promise<void> {
  const updates: Record<string, Date> = {};
  try {
    await sendMail(customerConfirmation(order));
    updates['notifications.customerConfirmationSentAt'] = new Date();
  } catch (err) {
    console.error(`[email] customer confirmation failed for ${order.orderNumber}`, err);
  }
  try {
    await sendMail(restaurantNewOrder(order));
    updates['notifications.restaurantNotifiedAt'] = new Date();
  } catch (err) {
    console.error(`[email] restaurant notification failed for ${order.orderNumber}`, err);
  }
  if (Object.keys(updates).length) await Order.updateOne({ _id: order._id }, { $set: updates });
}

export async function markPaymentFailed(orderId: string, by = 'gateway'): Promise<void> {
  const order = await Order.findById(orderId);
  if (!order || order.status !== 'pending_payment') return;
  order.status = 'payment_failed';
  order.payment.status = 'failed';
  order.statusHistory.push({ status: 'payment_failed', at: new Date(), by });
  await order.save();
}

export async function markCheckoutAbandoned(orderId: string, by = 'gateway'): Promise<void> {
  const order = await Order.findById(orderId);
  if (!order || order.status !== 'pending_payment') return;
  order.status = 'cancelled';
  order.statusHistory.push({ status: 'cancelled', at: new Date(), by });
  await order.save();
}

export async function transitionOrderStatus(order: OrderDoc, next: OrderStatus, by: string): Promise<OrderDoc> {
  const allowed = ADMIN_TRANSITIONS[order.status];
  if (!allowed.includes(next)) {
    throw conflict(`Cannot move order from ${order.status} to ${next}`, { allowed });
  }
  const doc = await Order.findById(order._id);
  if (!doc) throw notFound('Order');
  doc.status = next;
  doc.statusHistory.push({ status: next, at: new Date(), by });
  await doc.save();
  if (next === 'ready') {
    sendMail(orderReady(doc as unknown as OrderDoc)).catch((err) => console.error('[email] ready notification failed', err));
  }
  return doc as unknown as OrderDoc;
}

export async function findOrderForCustomer(id: string, token: string | undefined): Promise<OrderDoc> {
  if (!Types.ObjectId.isValid(id)) throw notFound('Order');
  const order = await Order.findById(id);
  if (!order) throw notFound('Order');
  if (!token || token !== order.accessToken) throw new HttpError(401, 'UNAUTHORIZED', 'Missing or invalid order token');
  return order as unknown as OrderDoc;
}
