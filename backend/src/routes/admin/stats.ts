import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../../lib/validate.js';
import { badRequest } from '../../lib/errors.js';
import { parseDateString, zonedToUtc, toDateString } from '../../lib/hours.js';
import { Order } from '../../models/Order.js';
import { ContactMessage } from '../../models/ContactMessage.js';

export const adminStatsRouter = Router();

const query = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Numbers behind the PRD success metrics (orders per week, conversion inputs, contact submissions). */
adminStatsRouter.get('/', async (req, res) => {
  const q = parse(query, req.query);
  const now = new Date();
  const toStr = q.to ?? toDateString(now);
  const fromStr = q.from ?? toDateString(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000));
  const from = parseDateString(fromStr);
  const to = parseDateString(toStr);
  if (!from || !to) throw badRequest('Invalid date range');
  const start = zonedToUtc(from.year, from.month, from.day, 0, 0);
  const end = new Date(zonedToUtc(to.year, to.month, to.day, 0, 0).getTime() + 24 * 60 * 60 * 1000);
  if (end <= start) throw badRequest('`to` must be on or after `from`');
  const range = { createdAt: { $gte: start, $lt: end } };

  const [byStatus, paidAgg, contactCount, topItems] = await Promise.all([
    Order.aggregate<{ _id: string; count: number }>([{ $match: range }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.aggregate<{ _id: null; count: number; revenueCents: number }>([
      { $match: { ...range, 'payment.status': 'paid' } },
      { $group: { _id: null, count: { $sum: 1 }, revenueCents: { $sum: '$totalCents' } } },
    ]),
    ContactMessage.countDocuments(range),
    Order.aggregate<{ _id: string; name: string; quantity: number }>([
      { $match: { ...range, 'payment.status': 'paid' } },
      { $unwind: '$items' },
      { $group: { _id: '$items.menuItemId', name: { $first: '$items.name' }, quantity: { $sum: '$items.quantity' } } },
      { $sort: { quantity: -1 } },
      { $limit: 10 },
    ]),
  ]);

  const statusCounts = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  const created = byStatus.reduce((n, s) => n + s.count, 0);
  const paid = paidAgg[0]?.count ?? 0;
  res.json({
    range: { from: fromStr, to: toStr },
    orders: {
      created,
      paid,
      revenueCents: paidAgg[0]?.revenueCents ?? 0,
      averageOrderCents: paid ? Math.round((paidAgg[0]?.revenueCents ?? 0) / paid) : 0,
      /** cart-to-paid: of orders that reached checkout, how many paid */
      checkoutToPaidRate: created ? Number((paid / created).toFixed(3)) : 0,
      byStatus: statusCounts,
    },
    contactSubmissions: contactCount,
    topItems: topItems.map((t) => ({ menuItemId: String(t._id), name: t.name, quantity: t.quantity })),
  });
});
