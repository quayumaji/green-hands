import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '../../lib/errors.js';
import { objectId, paginate, paginationQuery, parse } from '../../lib/validate.js';
import { serializeAdminOrder } from '../../lib/serializers.js';
import { parseDateString, zonedToUtc } from '../../lib/hours.js';
import { ORDER_STATUSES, Order, type OrderDoc } from '../../models/Order.js';
import { transitionOrderStatus } from '../../services/orderService.js';

export const adminOrdersRouter = Router();

const listQuery = paginationQuery.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  /** Filter by pickup date (restaurant local time), YYYY-MM-DD */
  pickupDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** Search order number, customer name, email or phone */
  q: z.string().trim().max(100).optional(),
  sort: z.enum(['pickupTime', '-pickupTime', 'createdAt', '-createdAt']).default('-createdAt'),
});

adminOrdersRouter.get('/', async (req, res) => {
  const { page, limit, status, pickupDate, q, sort } = parse(listQuery, req.query);
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (pickupDate) {
    const d = parseDateString(pickupDate);
    if (d) {
      const start = zonedToUtc(d.year, d.month, d.day, 0, 0);
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      filter.pickupTime = { $gte: start, $lt: end };
    }
  }
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ orderNumber: rx }, { 'customer.name': rx }, { 'customer.email': rx }, { 'customer.phone': rx }];
  }
  const sortSpec = sort.startsWith('-') ? { [sort.slice(1)]: -1 as const } : { [sort]: 1 as const };
  const [total, orders] = await Promise.all([
    Order.countDocuments(filter),
    Order.find(filter).sort(sortSpec).skip((page - 1) * limit).limit(limit),
  ]);
  res.json(paginate(orders.map((o) => serializeAdminOrder(o as unknown as OrderDoc)), total, page, limit));
});

/** Live board for the kitchen: everything paid but not yet completed, soonest pickup first. */
adminOrdersRouter.get('/active', async (_req, res) => {
  const orders = await Order.find({ status: { $in: ['paid', 'preparing', 'ready'] } }).sort({ pickupTime: 1 });
  res.json({ data: orders.map((o) => serializeAdminOrder(o as unknown as OrderDoc)) });
});

adminOrdersRouter.get('/:id', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const order = await Order.findById(id);
  if (!order) throw notFound('Order');
  res.json({ order: serializeAdminOrder(order as unknown as OrderDoc) });
});

const statusBody = z.object({ status: z.enum(ORDER_STATUSES) });

adminOrdersRouter.patch('/:id/status', async (req, res) => {
  const id = parse(objectId, req.params.id);
  const { status } = parse(statusBody, req.body);
  const order = await Order.findById(id);
  if (!order) throw notFound('Order');
  const updated = await transitionOrderStatus(order as unknown as OrderDoc, status, `admin:${req.admin!.email}`);
  res.json({ order: serializeAdminOrder(updated) });
});
