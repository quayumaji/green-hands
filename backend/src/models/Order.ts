import { Schema, model, Types, type InferSchemaType } from 'mongoose';

export const ORDER_STATUSES = [
  'pending_payment', // created, awaiting payment at the gateway
  'paid', // payment confirmed by webhook; restaurant notified
  'preparing', // kitchen has started
  'ready', // ready for pickup
  'completed', // picked up
  'cancelled', // cancelled by restaurant, or checkout abandoned/expired
  'payment_failed', // gateway reported a failed payment
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Which transitions the admin API may perform. Webhooks move pending_payment -> paid / payment_failed / cancelled. */
export const ADMIN_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['cancelled'],
  paid: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  payment_failed: ['cancelled'],
};

const selectedOptionSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, required: true },
    groupName: { type: String, required: true },
    optionId: { type: Schema.Types.ObjectId, required: true },
    optionName: { type: String, required: true },
    priceDeltaCents: { type: Number, default: 0 },
  },
  { _id: false },
);

const orderItemSchema = new Schema(
  {
    menuItemId: { type: Schema.Types.ObjectId, ref: 'MenuItem', required: true },
    name: { type: String, required: true },
    /** Base price + option deltas, per unit, frozen at order time. */
    unitPriceCents: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    selectedOptions: { type: [selectedOptionSchema], default: [] },
    lineTotalCents: { type: Number, required: true },
    notes: { type: String, default: '' },
  },
  { _id: false },
);

const statusHistorySchema = new Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    at: { type: Date, required: true },
    by: { type: String, default: 'system' },
  },
  { _id: false },
);

const customerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const paymentSchema = new Schema(
  {
    provider: { type: String, enum: ['stripe', 'clover', 'mock'], required: true },
    checkoutSessionId: { type: String, index: true },
    paymentIntentId: { type: String },
    status: { type: String, enum: ['unpaid', 'paid', 'failed', 'refunded'], default: 'unpaid', required: true },
    paidAt: { type: Date },
    receiptUrl: { type: String },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    status: { type: String, enum: ORDER_STATUSES, default: 'pending_payment', index: true },
    customer: { type: customerSchema, required: true },
    pickupTime: { type: Date, required: true, index: true },
    notes: { type: String, default: '' },
    items: { type: [orderItemSchema], required: true },
    subtotalCents: { type: Number, required: true },
    taxCents: { type: Number, required: true },
    totalCents: { type: Number, required: true },
    currency: { type: String, required: true },
    payment: { type: paymentSchema, required: true },
    /** Random secret that lets the customer view their own order without an account. */
    accessToken: { type: String, required: true, index: true },
    statusHistory: { type: [statusHistorySchema], default: [] },
    notifications: {
      customerConfirmationSentAt: { type: Date },
      restaurantNotifiedAt: { type: Date },
    },
  },
  { timestamps: true },
);

orderSchema.index({ createdAt: -1 });

export type OrderDoc = InferSchemaType<typeof orderSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Order = model('Order', orderSchema);
