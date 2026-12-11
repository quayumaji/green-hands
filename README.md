# Green Hands African Restaurant - Backend API

Node 22 + Express 5 + TypeScript + MongoDB (Mongoose). Payments through Clover Hosted Checkout (Stripe also supported). Restaurant setup: [docs/CLOVER_SETUP.md](docs/CLOVER_SETUP.md).
The API contract the Next.js site builds against is in [docs/API.md](docs/API.md). Every setting is explained in [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md).

## Quick start

```bash
npm install
cp .env.example .env        # defaults work for local dev (mock payments, console email)
npm run seed                # loads the menu, gallery photos and creates the admin user from .env
npm run dev                 # http://localhost:4000
```

MongoDB must be reachable at `MONGODB_URI` (default `mongodb://127.0.0.1:27017/green_hands`).

## Scripts

| Script              | What it does                                                              |
| ------------------- | ------------------------------------------------------------------------- |
| `npm run dev`       | Start with hot reload (tsx watch)                                         |
| `npm run build`     | Compile to `dist/`                                                        |
| `npm start`         | Run the compiled server                                                   |
| `npm run seed`      | Upsert menu categories/items/gallery by slug or URL; create admin user; hide categories and items the seed no longer lists |
| `npm test`          | Vitest + Supertest suite against `green_hands_test` db                    |
| `npm run typecheck` | `tsc --noEmit`                                                            |

## Layout

```
src/
  config/      env.ts (validated env), restaurant.ts (address, hours, socials)
  db/          Mongo connection
  models/      Mongoose schemas: Category, MenuItem, Order, ContactMessage, GalleryImage, AdminUser, Counter
  lib/         errors, validation (zod), money, opening hours + pickup slots, serializers
  services/    orderService.ts - pricing, order creation, payment state changes, status transitions
  payments/    PaymentProvider interface, stripe.ts (Checkout + webhook verification), mock.ts (dev)
  email/       nodemailer transport + templates (customer confirmation, restaurant alert, ready, contact form)
  middleware/  admin JWT auth, error handler
  routes/      public/*, admin/*, webhooks.ts (Stripe), dev.ts (mock checkout page)
  scripts/     seed.ts + seedData.ts (menu + gallery, mirrored by the site's offline fallback)
tests/         API tests
docs/          API.md, ENVIRONMENT.md
```

## Menu data

`src/scripts/seedData.ts` is the source of truth for the catalogue at launch. Slugs (`fast-food`, `rice`, `swallow`, `extras`; `jollof-rice`, `egusi`, …) are referenced by the site's anchors and deep links. Item images point at `/images/*.jpeg` in the site's `public` folder. After launch, staff edit the menu through the admin API; re-running the seed updates names/prices/options but keeps `isAvailable` as staff set it.

## Payments

- `PAYMENTS_PROVIDER=stripe`: `POST /api/orders` creates a Stripe Checkout Session and returns its URL. Stripe calls `POST /api/webhooks/stripe` which marks the order paid and sends the confirmation emails. Register the webhook at `https://<api-host>/api/webhooks/stripe` with `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.succeeded`, `charge.refunded`. Locally: `stripe listen --forward-to localhost:4000/api/webhooks/stripe`.
- `PAYMENTS_PROVIDER=mock` (dev only): the checkout URL is a page served by this API with Pay / Cancel buttons. Refused in production.

Prices are integer cents; the server re-prices every cart from the database and adds `TAX_RATE` (default 6%, Maryland).

## Email

`EMAIL_TRANSPORT=console` logs messages to stdout. `EMAIL_TRANSPORT=smtp` sends via the `SMTP_*` settings; production uses Brevo's SMTP relay (see docs/ENVIRONMENT.md). Notifications go to `RESTAURANT_NOTIFY_EMAIL` for every paid order and contact-form message; customers get a confirmation and a "ready for pickup" email.

## Admin

Admin users log in with email + password (`POST /api/admin/auth/login`) and receive a JWT for the `/api/admin/*` routes. The seed script creates the first owner from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The staff dashboard lives in the Next.js site at `/admin` (board, orders, menu, gallery, messages).

## Deploying

Any Node host works (Render, Railway, Fly, a VPS). Set the env vars from `.env.example` (see docs/ENVIRONMENT.md), point `MONGODB_URI` at MongoDB Atlas, set `PAYMENTS_PROVIDER=stripe`, `EMAIL_TRANSPORT=smtp`, `CORS_ORIGINS` and `FRONTEND_URL` to the deployed site, and register the Stripe webhook.
