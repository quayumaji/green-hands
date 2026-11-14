import { Router } from 'express';
import { env } from '../../config/env.js';
import { parse } from '../../lib/validate.js';
import { serializePublicOrder } from '../../lib/serializers.js';
import { createOrder, createOrderSchema, findOrderForCustomer, recreateCheckout } from '../../services/orderService.js';

export const ordersRouter = Router();

function tokenFrom(req: { query: Record<string, unknown>; headers: Record<string, unknown> }): string | undefined {
  const q = req.query.token;
  if (typeof q === 'string' && q) return q;
  const h = req.headers['x-order-token'];
  return typeof h === 'string' && h ? h : undefined;
}

/** Step 3-4 of the ordering flow: validates the cart, prices it server-side, creates the order and a checkout session. */
ordersRouter.post('/', async (req, res) => {
  const input = parse(createOrderSchema, req.body);
  const { order, checkoutUrl, expiresAt } = await createOrder(input);
  res.status(201).json({
    order: serializePublicOrder(order),
    /** Store this with the order id; it is required to read the order back. */
    accessToken: order.accessToken,
    checkout: { provider: env.PAYMENTS_PROVIDER, url: checkoutUrl, expiresAt: expiresAt?.toISOString() ?? null },
  });
});

/** Order status for the confirmation page. Needs ?token= (or X-Order-Token header). */
ordersRouter.get('/:id', async (req, res) => {
  const order = await findOrderForCustomer(req.params.id as string, tokenFrom(req));
  res.json({ order: serializePublicOrder(order) });
});

/** Customer cancelled at the gateway and wants to try paying again. */
ordersRouter.post('/:id/checkout-session', async (req, res) => {
  const order = await findOrderForCustomer(req.params.id as string, tokenFrom(req));
  const { checkoutUrl, expiresAt } = await recreateCheckout(order);
  res.json({ checkout: { provider: env.PAYMENTS_PROVIDER, url: checkoutUrl, expiresAt: expiresAt?.toISOString() ?? null } });
});
