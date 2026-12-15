import type { HydratedDocument } from 'mongoose';
import type { CategoryDoc } from '../models/Category.js';
import type { MenuItemDoc } from '../models/MenuItem.js';
import type { OrderDoc } from '../models/Order.js';
import { formatTimeLabel, toDateString } from './hours.js';

type AnyDoc<T> = HydratedDocument<T> | (T & { _id: unknown });

const id = (v: unknown) => String(v);

export function serializeCategory(c: AnyDoc<CategoryDoc>) {
  return {
    id: id(c._id),
    name: c.name,
    slug: c.slug,
    description: c.description,
    sortOrder: c.sortOrder,
    isActive: c.isActive,
  };
}

export function serializeMenuItem(m: AnyDoc<MenuItemDoc>, { admin = false } = {}) {
  return {
    id: id(m._id),
    categoryId: id(m.categoryId),
    name: m.name,
    slug: m.slug,
    description: m.description,
    priceCents: m.priceCents,
    isPriceConfirmed: m.isPriceConfirmed,
    imageUrl: m.imageUrl,
    imageAlt: m.imageAlt,
    dietaryLabels: m.dietaryLabels,
    isAvailable: m.isAvailable,
    isFeatured: m.isFeatured,
    sortOrder: m.sortOrder,
    /** True only when the item can actually be added to a cart. */
    canOrder: m.isAvailable && m.isPriceConfirmed,
    optionGroups: (m.optionGroups ?? [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((g) => ({
        id: id(g._id),
        name: g.name,
        required: g.required,
        minSelect: g.minSelect,
        maxSelect: g.maxSelect,
        options: (g.options ?? [])
          .filter((o) => admin || o.isAvailable)
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((o) => ({ id: id(o._id), name: o.name, priceDeltaCents: o.priceDeltaCents, isAvailable: o.isAvailable })),
      })),
    ...(admin ? { createdAt: (m as HydratedDocument<MenuItemDoc> & { createdAt?: Date }).createdAt, updatedAt: (m as HydratedDocument<MenuItemDoc> & { updatedAt?: Date }).updatedAt } : {}),
  };
}

function serializeOrderItems(o: OrderDoc) {
  return o.items.map((it) => ({
    menuItemId: id(it.menuItemId),
    name: it.name,
    unitPriceCents: it.unitPriceCents,
    quantity: it.quantity,
    lineTotalCents: it.lineTotalCents,
    notes: it.notes,
    selectedOptions: it.selectedOptions.map((s) => ({
      groupId: id(s.groupId),
      groupName: s.groupName,
      optionId: id(s.optionId),
      optionName: s.optionName,
      priceDeltaCents: s.priceDeltaCents,
    })),
  }));
}

/** What the customer may see about their own order. No tokens, no gateway ids. */
export function serializePublicOrder(o: OrderDoc) {
  return {
    id: id(o._id),
    orderNumber: o.orderNumber,
    status: o.status,
    customer: { name: o.customer.name, email: o.customer.email, phone: o.customer.phone },
    pickupTime: o.pickupTime.toISOString(),
    pickupDate: toDateString(o.pickupTime),
    pickupTimeLabel: formatTimeLabel(o.pickupTime),
    notes: o.notes,
    items: serializeOrderItems(o),
    subtotalCents: o.subtotalCents,
    taxCents: o.taxCents,
    totalCents: o.totalCents,
    currency: o.currency,
    paymentStatus: o.payment.status,
    receiptUrl: o.payment.receiptUrl ?? null,
    createdAt: o.createdAt.toISOString(),
  };
}

export function serializeAdminOrder(o: OrderDoc) {
  return {
    ...serializePublicOrder(o),
    payment: {
      provider: o.payment.provider,
      status: o.payment.status,
      checkoutSessionId: o.payment.checkoutSessionId ?? null,
      paymentIntentId: o.payment.paymentIntentId ?? null,
      paidAt: o.payment.paidAt?.toISOString() ?? null,
      receiptUrl: o.payment.receiptUrl ?? null,
    },
    statusHistory: o.statusHistory.map((h) => ({ status: h.status, at: h.at.toISOString(), by: h.by })),
    notifications: {
      customerConfirmationSentAt: o.notifications?.customerConfirmationSentAt?.toISOString() ?? null,
      restaurantNotifiedAt: o.notifications?.restaurantNotifiedAt?.toISOString() ?? null,
    },
    updatedAt: o.updatedAt.toISOString(),
  };
}
