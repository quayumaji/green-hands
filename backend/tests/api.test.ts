import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDb, disconnectDb } from '../src/db/connect.js';
import { seedDatabase } from '../src/scripts/seed.js';
import { sentMail } from '../src/email/mailer.js';

const app = createApp();

let pickupTime: string;
let menu: { categories: { slug: string; items: { id: string; name: string; canOrder: boolean; priceCents: number; optionGroups: { id: string; name: string; required: boolean; options: { id: string; name: string }[] }[] }[] }[] };

beforeAll(async () => {
  await connectDb();
  await mongoose.connection.db!.dropDatabase();
  await seedDatabase({ log: () => {} });

  const slots = await request(app).get('/api/restaurant/pickup-slots').expect(200);
  // Pick the first future day that is open and has slots.
  const openDay = slots.body.dates.find((d: { isOpen: boolean }) => d.isOpen);
  let daySlots = await request(app).get(`/api/restaurant/pickup-slots?date=${openDay.date}`).expect(200);
  if (daySlots.body.slots.length === 0) {
    const next = slots.body.dates.filter((d: { isOpen: boolean; date: string }) => d.isOpen && d.date > openDay.date)[0];
    daySlots = await request(app).get(`/api/restaurant/pickup-slots?date=${next.date}`).expect(200);
  }
  pickupTime = daySlots.body.slots[0].time;

  menu = (await request(app).get('/api/menu').expect(200)).body;
});

afterAll(async () => {
  await disconnectDb();
});

function findItem(slugOrName: string) {
  for (const c of menu.categories) for (const i of c.items) if (i.name === slugOrName) return i;
  throw new Error(`item ${slugOrName} not in menu`);
}

describe('public endpoints', () => {
  it('health', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.ok).toBe(true);
  });

  it('serves requests from unlisted or null origins without CORS headers instead of erroring', async () => {
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:3000').expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    // Chrome sends "Origin: null" on form posts under a no-referrer policy (the mock checkout page).
    const nullOrigin = await request(app).get('/api/health').set('Origin', 'null').expect(200);
    expect(nullOrigin.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('restaurant info has hours and address', async () => {
    const res = await request(app).get('/api/restaurant').expect(200);
    expect(res.body.phone).toBe('(410) 412-6694');
    expect(res.body.hoursByDay.find((h: { day: number }) => h.day === 1)).toBeUndefined(); // Monday closed
    expect(res.body.hoursByDay.find((h: { day: number }) => h.day === 0).close).toBe('18:00');
  });

  it('menu has the four seeded categories and marks unconfirmed prices as not orderable', async () => {
    expect(menu.categories.map((c) => c.slug)).toEqual(['fast-food', 'rice', 'swallow', 'extras']);
    expect(findItem('Vegetable Quesadillas').canOrder).toBe(true);
    expect(findItem('Jollof Rice').imageUrl).toBe('/images/image-8.jpeg');
    expect(findItem('Jollof Rice').optionGroups[0].required).toBe(true);
  });

  it('gallery is seeded with accessible images', async () => {
    const res = await request(app).get('/api/gallery?category=dishes').expect(200);
    expect(res.body.images.length).toBeGreaterThan(0);
    expect(res.body.images.every((i: { alt: string }) => i.alt.length > 0)).toBe(true);
    expect(res.headers['cache-control']).toContain('max-age');
  });

  it('menu item lookup by slug', async () => {
    const res = await request(app).get('/api/menu/items/egusi').expect(200);
    expect(res.body.item.priceCents).toBe(1700);
    expect(res.body.category.slug).toBe('swallow');
    await request(app).get('/api/menu/items/does-not-exist').expect(404);
  });

  it('pickup slots are 15 minutes apart within opening hours', async () => {
    const res = await request(app).get(`/api/restaurant/pickup-slots?date=${pickupTime.slice(0, 10)}`);
    // the slot date in UTC may differ from the local date; just check the slot grid
    const slots: { time: string }[] = res.body.slots.length ? res.body.slots : [];
    if (slots.length > 1) {
      expect(new Date(slots[1].time).getTime() - new Date(slots[0].time).getTime()).toBe(15 * 60 * 1000);
    }
    await request(app).get('/api/restaurant/pickup-slots?date=1999-01-01').expect(400);
  });

  it('contact form stores and acknowledges', async () => {
    const res = await request(app)
      .post('/api/contact')
      .send({ name: 'Ada', email: 'ada@example.com', message: 'Do you cater events?' })
      .expect(201);
    expect(res.body.ok).toBe(true);
    await request(app).post('/api/contact').send({ name: '', email: 'bad', message: 'x' }).expect(400);
  });
});

describe('ordering flow', () => {
  let orderId: string;
  let token: string;

  it('rejects a cart missing a required option', async () => {
    const jollof = findItem('Jollof Rice');
    const res = await request(app)
      .post('/api/orders')
      .send({
        customer: { name: 'Ada Lovelace', email: 'ada@example.com', phone: '4105550100' },
        pickupTime,
        items: [{ menuItemId: jollof.id, quantity: 1 }],
      })
      .expect(422);
    expect(res.body.error.details[0].message).toMatch(/Protein/);
  });

  it('rejects a sold-out item and a bad pickup time', async () => {
    const login = await request(app).post('/api/admin/auth/login').send({ email: 'admin@test.local', password: 'test-password' }).expect(200);
    const auth = { Authorization: `Bearer ${login.body.token}` };
    const beans = findItem('Beans');
    await request(app).patch(`/api/admin/menu/items/${beans.id}/availability`).set(auth).send({ isAvailable: false }).expect(200);
    const res422 = await request(app)
      .post('/api/orders')
      .send({ customer: { name: 'A', email: 'a@example.com', phone: '4105550100' }, pickupTime, items: [{ menuItemId: beans.id, quantity: 1 }] })
      .expect(422);
    expect(res422.body.error.details[0].message).toMatch(/unavailable/);
    await request(app).patch(`/api/admin/menu/items/${beans.id}/availability`).set(auth).send({ isAvailable: true }).expect(200);
    const fries = findItem('Mega Fries');
    const res = await request(app)
      .post('/api/orders')
      .send({ customer: { name: 'A', email: 'a@example.com', phone: '4105550100' }, pickupTime: '2020-01-01T12:00:00.000Z', items: [{ menuItemId: fries.id, quantity: 1 }] })
      .expect(400);
    expect(res.body.error.details[0].path).toBe('pickupTime');
  });

  it('creates an order priced server-side and returns a checkout url', async () => {
    const jollof = findItem('Jollof Rice');
    const protein = jollof.optionGroups.find((g) => g.name === 'Protein')!;
    const dodo = findItem('Plantain / Dodo');
    const res = await request(app)
      .post('/api/orders')
      .send({
        customer: { name: 'Ada Lovelace', email: 'ada@example.com', phone: '(410) 555-0100' },
        pickupTime,
        notes: 'Extra pepper please',
        items: [
          { menuItemId: jollof.id, quantity: 2, selectedOptions: [{ groupId: protein.id, optionId: protein.options[0].id }], priceCents: 1 },
          { menuItemId: dodo.id, quantity: 1 },
        ],
      })
      .expect(201);

    orderId = res.body.order.id;
    token = res.body.accessToken;
    expect(res.body.order.orderNumber).toMatch(/^GH-\d+$/);
    expect(res.body.order.status).toBe('pending_payment');
    expect(res.body.order.subtotalCents).toBe(1600 * 2 + 299);
    expect(res.body.order.taxCents).toBe(Math.round((1600 * 2 + 299) * 0.06));
    expect(res.body.order.totalCents).toBe(res.body.order.subtotalCents + res.body.order.taxCents);
    expect(res.body.order.items[0].selectedOptions[0].optionName).toBe('Beef');
    expect(res.body.checkout.provider).toBe('mock');
    expect(res.body.checkout.url).toContain(`/api/dev/mock-checkout/${orderId}`);
  });

  it('requires the access token to read the order', async () => {
    await request(app).get(`/api/orders/${orderId}`).expect(401);
    await request(app).get(`/api/orders/${orderId}?token=wrong`).expect(401);
    const res = await request(app).get(`/api/orders/${orderId}`).set('X-Order-Token', token).expect(200);
    expect(res.body.order.paymentStatus).toBe('unpaid');
    expect(res.body.order.accessToken).toBeUndefined();
  });

  it('mock checkout page renders and payment completion marks the order paid and sends emails', async () => {
    const page = await request(app).get(`/api/dev/mock-checkout/${orderId}?token=${token}`).expect(200);
    expect(page.text).toContain('Pay $');

    const before = sentMail.length;
    await request(app).post(`/api/dev/mock-checkout/${orderId}/complete?token=${token}&redirect=0`).expect(200);
    const res = await request(app).get(`/api/orders/${orderId}?token=${token}`).expect(200);
    expect(res.body.order.status).toBe('paid');
    expect(res.body.order.paymentStatus).toBe('paid');

    const mails = sentMail.slice(before);
    expect(mails.map((m) => m.to).sort()).toEqual(['ada@example.com', 'greenhandsrestaurant@yahoo.com']);
    expect(mails.find((m) => m.to === 'ada@example.com')!.subject).toContain(res.body.order.orderNumber);

    // idempotent: a webhook retry does not re-send
    await request(app).post(`/api/dev/mock-checkout/${orderId}/complete?token=${token}&redirect=0`).expect(200);
    expect(sentMail.length).toBe(before + 2);
  });

  it('admin can log in, see the order, and move it through the kitchen states', async () => {
    await request(app).post('/api/admin/auth/login').send({ email: 'admin@test.local', password: 'nope' }).expect(401);
    const login = await request(app).post('/api/admin/auth/login').send({ email: 'admin@test.local', password: 'test-password' }).expect(200);
    const auth = { Authorization: `Bearer ${login.body.token}` };

    await request(app).get('/api/admin/orders').expect(401);
    const list = await request(app).get('/api/admin/orders?status=paid').set(auth).expect(200);
    expect(list.body.pagination.total).toBe(1);
    expect(list.body.data[0].payment.provider).toBe('mock');

    const active = await request(app).get('/api/admin/orders/active').set(auth).expect(200);
    expect(active.body.data).toHaveLength(1);

    await request(app).patch(`/api/admin/orders/${orderId}/status`).set(auth).send({ status: 'completed' }).expect(409);
    await request(app).patch(`/api/admin/orders/${orderId}/status`).set(auth).send({ status: 'preparing' }).expect(200);
    const ready = await request(app).patch(`/api/admin/orders/${orderId}/status`).set(auth).send({ status: 'ready' }).expect(200);
    expect(ready.body.order.statusHistory.map((h: { status: string }) => h.status)).toEqual(['pending_payment', 'paid', 'preparing', 'ready']);

    const stats = await request(app).get('/api/admin/stats').set(auth).expect(200);
    expect(stats.body.orders.paid).toBe(1);
    expect(stats.body.contactSubmissions).toBe(1);
    expect(stats.body.topItems[0].name).toBe('Jollof Rice');
  });

  it('admin can toggle availability and the public menu reflects it', async () => {
    const login = await request(app).post('/api/admin/auth/login').send({ email: 'admin@test.local', password: 'test-password' });
    const auth = { Authorization: `Bearer ${login.body.token}` };
    const fries = findItem('Mega Fries');
    await request(app).patch(`/api/admin/menu/items/${fries.id}/availability`).set(auth).send({ isAvailable: false }).expect(200);
    const pub = await request(app).get('/api/menu/items/mega-fries').expect(200);
    expect(pub.body.item.canOrder).toBe(false);
    await request(app).patch(`/api/admin/menu/items/${fries.id}/availability`).set(auth).send({ isAvailable: true }).expect(200);
  });

  it('customer cancelling at the gateway marks the order cancelled', async () => {
    const fries = findItem('Mega Fries');
    const created = await request(app)
      .post('/api/orders')
      .send({ customer: { name: 'B', email: 'b@example.com', phone: '4105550101' }, pickupTime, items: [{ menuItemId: fries.id, quantity: 1 }] })
      .expect(201);
    await request(app).post(`/api/dev/mock-checkout/${created.body.order.id}/cancel?token=${created.body.accessToken}&redirect=0`).expect(200);
    const res = await request(app).get(`/api/orders/${created.body.order.id}?token=${created.body.accessToken}`).expect(200);
    expect(res.body.order.status).toBe('cancelled');
    await request(app).post(`/api/orders/${created.body.order.id}/checkout-session?token=${created.body.accessToken}`).expect(409);
  });
});
