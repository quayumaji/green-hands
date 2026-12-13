# Green Hands API Reference

| | |
| --- | --- |
| Version | 1.1 (2026-11-14) |
| Base URL | `http://localhost:4000` locally. Production URL to be provided. |
| Consumed by | `green-hands` (Next.js site) |
| Supersedes | `FRONTEND_API_PRD.md` v1.0 (written for a React/Vite app on port 5173) |

Everything below is implemented and covered by `tests/api.test.ts`.

## 1. Ground rules

- **Transport:** JSON over HTTPS. Send `Content-Type: application/json` with every body.
- **CORS:** only origins listed in `CORS_ORIGINS` get CORS headers. Local default: `http://localhost:3000`.
- **Money:** integers in cents (`priceCents: 1600` = $16.00). Currency `usd`.
- **Time:** ISO-8601 UTC strings. Restaurant time zone `America/New_York`. Human labels (`label`, `pickupTimeLabel`) are returned so the client never does time-zone math.
- **Ids:** 24-char MongoDB ObjectIds in `id`. Slugs are stable and used as URL segments by the site (`/menu/jollof-rice`, `/menu#rice`).
- **Prices are never trusted from the client.** Orders carry item ids, quantities and option ids only; the server re-prices and adds Maryland sales tax (`TAX_RATE`, default 6%).
- **No customer accounts.** An order is read back with a per-order `accessToken`.
- **Images:** `imageUrl` / gallery `url` are either absolute URLs or site-relative paths such as `/images/image-8.jpeg`, which the Next.js site serves from `public/images`.
- **Caching:** `GET /api/menu`, `/api/restaurant` and `/api/gallery` send `Cache-Control: public, max-age=60|300, stale-while-revalidate`. Pickup slots, orders and anything with a body are `no-store`.

### Error shape

```json
{ "error": { "code": "BAD_REQUEST", "message": "Validation failed", "details": [{ "path": "customer.email", "message": "Invalid email" }] } }
```

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | Invalid input; `details[]` lists zod-style paths (`items.0.quantity`, `pickupTime`) |
| 401 | `UNAUTHORIZED` | Missing/invalid admin JWT or order access token |
| 403 | `FORBIDDEN` | Admin account disabled or lacks role |
| 404 | `NOT_FOUND` | Unknown id, slug or route |
| 409 | `CONFLICT` | Illegal status transition, duplicate slug, order not payable |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 KB |
| 422 | `UNPROCESSABLE` | Cart problems (sold out, missing required option, unknown option); one `details[]` entry per problem |
| 429 | – | Rate limit: 30 / 15 min per IP for orders and contact, 10 for admin login |
| 502 | `PAYMENT_GATEWAY_ERROR` | Stripe could not create a Checkout Session |
| 500 | `INTERNAL` | Unexpected |

### Pagination (admin lists)

`?page=1&limit=20` (max 100) → `{ "data": [...], "pagination": { "page", "limit", "total", "totalPages" } }`.

## 2. Public endpoints

### `GET /api/health`

`{ "ok": true, "service": "green-hands-api", "env": "development", "time": "..." }`

### `GET /api/restaurant`

Business details, hours, pickup rules and the active payment provider. The site fetches this in its root layout (cached 60 s) for the footer, contact page and the open/closed badge.

```json
{
  "name": "Green Hands African Restaurant",
  "tagline": "Honest West and East African food, cooked from scratch with real spices and a family-kitchen welcome.",
  "category": "Restaurant / Fast food",
  "address": { "line1": "7900 Governor Ritchie Highway", "line2": "No. E113", "city": "Glen Burnie", "state": "MD", "postalCode": "21061", "country": "US", "formatted": "7900 Governor Ritchie Highway, No. E113, Glen Burnie, MD 21061" },
  "phone": "(410) 412-6694",
  "phoneE164": "+14104126694",
  "email": "greenhandsrestaurant@yahoo.com",
  "instagram": "greenhandsresturant",
  "timezone": "America/New_York",
  "hours": [ { "days": "Monday", "hours": "Closed" }, { "days": "Tuesday - Saturday", "hours": "11:00 am - 8:00 pm" }, { "days": "Sunday", "hours": "11:00 am - 6:00 pm" } ],
  "hoursByDay": [ { "day": 0, "open": "11:00", "close": "18:00" }, { "day": 2, "open": "11:00", "close": "20:00" } ],
  "isOpenNow": false,
  "localDate": "2026-11-14",
  "pickup": { "leadMinutes": 20, "slotMinutes": 15, "maxDaysAhead": 7 },
  "taxRate": 0.06,
  "currency": "usd",
  "paymentsProvider": "mock"
}
```

`hoursByDay.day` is the JavaScript weekday (0 = Sunday); missing days are closed.

### `GET /api/restaurant/pickup-slots?date=YYYY-MM-DD`

The only valid source of pickup times. `date` defaults to today (restaurant local). Slots are `PICKUP_SLOT_MINUTES` apart, start `PICKUP_LEAD_MINUTES` from now, and end `PICKUP_LAST_SLOT_BEFORE_CLOSE_MINUTES` before closing.

```json
{
  "date": "2026-11-14", "isOpen": true, "open": "11:00", "close": "20:00",
  "slots": [ { "time": "2026-11-14T16:00:00.000Z", "label": "11:00 AM" } ],
  "dates": [ { "date": "2026-11-14", "weekday": 6, "isOpen": true, "open": "11:00", "close": "20:00" }, { "date": "2026-11-16", "weekday": 1, "isOpen": false, "open": null, "close": null } ]
}
```

The site renders `dates` as a horizontal date strip (closed days disabled), then calls again with the chosen date to fill the time grid. It submits the chosen slot's `time` unchanged.

### `GET /api/menu`

Full menu grouped by category in display order. Unavailable items are included with `canOrder: false`.

```json
{
  "categories": [
    {
      "id": "…", "name": "Rice plates", "slug": "rice", "description": "Served with plantains and your choice of protein, where listed.", "sortOrder": 1, "isActive": true,
      "items": [
        {
          "id": "…", "categoryId": "…", "name": "Jollof Rice", "slug": "jollof-rice",
          "description": "Rice cooked with fresh tomatoes…", "priceCents": 1600, "isPriceConfirmed": true,
          "imageUrl": "/images/image-8.jpeg", "imageAlt": "Jollof rice cooked with red and green peppers",
          "dietaryLabels": ["spicy"], "isAvailable": true, "isFeatured": true, "sortOrder": 0, "canOrder": true,
          "optionGroups": [
            { "id": "…", "name": "Protein", "required": true, "minSelect": 1, "maxSelect": 1,
              "options": [ { "id": "…", "name": "Beef", "priceDeltaCents": 0, "isAvailable": true } ] }
          ]
        }
      ]
    }
  ]
}
```

- Seeded categories and slugs: `fast-food` (Fast food & snacks), `rice` (Rice plates), `swallow` (Soups & swallow), `extras`. The site's category pills and `/menu#<slug>` anchors are built from this list; nothing is hard-coded.
- `dietaryLabels` values: `vegetarian`, `vegan`, `spicy`, `gluten-free`, `halal`, `contains-nuts`.
- `canOrder` = `isAvailable && isPriceConfirmed`.
- `optionGroups`: `maxSelect: 1` renders as a select; `>1` as checkboxes. Line price = `priceCents + Σ priceDeltaCents`.

### `GET /api/menu/featured`

Up to 8 available items flagged `isFeatured` → `{ "items": [...] }`.

### `GET /api/menu/items/:idOrSlug`

`{ "item": {...}, "category": {...} }` for deep links such as `/menu/egusi`. 404 if unknown.

### `POST /api/orders` – create order and start payment

Request:

```json
{
  "customer": { "name": "Ada Lovelace", "email": "ada@example.com", "phone": "(410) 555-0100" },
  "pickupTime": "2026-11-14T17:00:00.000Z",
  "notes": "Extra pepper please",
  "items": [
    { "menuItemId": "…", "quantity": 2, "selectedOptions": [{ "groupId": "…", "optionId": "…" }], "notes": "no onions" },
    { "menuItemId": "…", "quantity": 1 }
  ]
}
```

Validation: name 1–100, valid email, phone 7–30 chars, 1–50 lines, quantity 1–50, notes ≤ 500 (order) / ≤ 200 (line). `pickupTime` must be exactly a `time` from pickup-slots (400 with `path: "pickupTime"`). Cart problems → 422.

Response `201`:

```json
{
  "order": {
    "id": "6af8160cbbccb7c4bf6f4a25", "orderNumber": "GH-1002", "status": "pending_payment",
    "customer": { "name": "…", "email": "…", "phone": "…" },
    "pickupTime": "2026-11-14T17:00:00.000Z", "pickupDate": "2026-11-14", "pickupTimeLabel": "12:00 PM",
    "notes": "…",
    "items": [ { "menuItemId": "…", "name": "Jollof Rice", "unitPriceCents": 1600, "quantity": 1, "lineTotalCents": 1600, "notes": "", "selectedOptions": [ { "groupId": "…", "groupName": "Protein", "optionId": "…", "optionName": "Beef", "priceDeltaCents": 0 } ] } ],
    "subtotalCents": 3099, "taxCents": 186, "totalCents": 3285, "currency": "usd",
    "paymentStatus": "unpaid", "receiptUrl": null, "createdAt": "…"
  },
  "accessToken": "W4JbFQpSLrYNKMmpOgWtfAmEZi73RupO",
  "checkout": { "provider": "stripe", "url": "https://checkout.stripe.com/c/pay/cs_test_…", "expiresAt": "…" }
}
```

The site stores `order.id` + `accessToken` in localStorage, then `window.location.assign(checkout.url)`.

### `GET /api/orders/:id?token=<accessToken>`

Same `order` shape (never the token). Token may also be sent as `X-Order-Token`. 401 without it.

### `POST /api/orders/:id/checkout-session?token=<accessToken>`

New checkout session for a `pending_payment` order (customer backed out). `{ "checkout": {...} }`. 409 if no longer payable.

### `POST /api/contact`

```json
{ "name": "Ada", "email": "ada@example.com", "phone": "", "subject": "Catering", "message": "Do you cater events?", "website": "" }
```

`website` is a honeypot (hidden field, must stay empty). `201 { "ok": true, "id": "…" }`. Message 5–3000 chars. Stored for the admin inbox and emailed to `RESTAURANT_NOTIFY_EMAIL`.

### `GET /api/gallery?category=dishes`

```json
{ "categories": ["interior", "dishes", "events", "customers"], "images": [ { "id": "…", "url": "/images/image-12.jpeg", "alt": "Egusi soup…", "caption": "Egusi", "category": "dishes" } ] }
```

Seeded with 8 dish photos. Admin adds more via `/api/admin/gallery`.

## 3. Order status model

```
pending_payment ──(gateway webhook)──▶ paid ──▶ preparing ──▶ ready ──▶ completed
       │                                 │          │           │
       ├─▶ payment_failed                └──────────┴───────────┴──▶ cancelled (admin)
       └─▶ cancelled (customer backed out / session expired)
```

`paymentStatus` is separate: `unpaid`, `paid`, `failed`, `refunded`.

## 4. The ordering flow (as implemented in the site)

1. **Menu** `/menu` – `GET /api/menu` (ISR, 60 s). Option groups rendered inline on each card; required single-choice groups preselect the first option.
2. **Bag** – client state in localStorage (`green-hands-cart-v2`). Tax preview uses `taxRate` from `/api/restaurant`.
3. **Checkout** `/checkout` – `GET /api/restaurant/pickup-slots`, customer details, `POST /api/orders`, redirect to `checkout.url`.
4. **Return from the gateway** – the site serves:
   - `/order/:id?token=…&checkout=success` – polls `GET /api/orders/:id` every 2 s for up to 60 s while `pending_payment`; clears the bag once paid.
   - `/checkout?order=:id&checkout=cancelled` – keeps the bag, offers "Try paying again" (`POST /api/orders/:id/checkout-session`) using the stored token.
5. **Email link** – the confirmation email links to `/order/:id?token=…`, which works on a fresh visit.
6. **Admin link in restaurant emails** – `/admin/orders/:id` opens the order in the staff dashboard.

## 5. Mock gateway (local development)

With `PAYMENTS_PROVIDER=mock`, `checkout.url` is `/api/dev/mock-checkout/:id?token=…` on this API: a page with **Pay** and **Cancel** buttons that perform exactly what Stripe's webhook would and redirect to the site's success / cancel routes. Never available in production (config validation refuses it).

## 6. Admin endpoints

All require `Authorization: Bearer <jwt>` (12 h expiry) except login. The site's dashboard at `/admin` stores the token in localStorage and returns staff to `/admin/login` on any 401.

| Method | Path | Body / Query | Returns |
| --- | --- | --- | --- |
| POST | `/api/admin/auth/login` | `{ email, password }` | `{ token, expiresIn, user }` |
| GET | `/api/admin/auth/me` | | `{ user }` |
| GET | `/api/admin/orders` | `?status=&pickupDate=&q=&sort=-createdAt&page=&limit=` | paginated admin orders |
| GET | `/api/admin/orders/active` | | `{ data }` paid/preparing/ready, soonest pickup first |
| GET | `/api/admin/orders/:id` | | `{ order }` |
| PATCH | `/api/admin/orders/:id/status` | `{ status }` | `{ order }`; 409 with `details.allowed[]` |
| GET/POST | `/api/admin/menu/categories` | `{ name, slug?, description?, sortOrder?, isActive? }` | |
| PATCH/DELETE | `/api/admin/menu/categories/:id` | | 409 on delete if it still has items |
| GET/POST | `/api/admin/menu/items` | full item body | |
| GET/PATCH/DELETE | `/api/admin/menu/items/:id` | `optionGroups` replaces the whole array | |
| PATCH | `/api/admin/menu/items/:id/availability` | `{ isAvailable }` | one-tap sold-out toggle |
| GET | `/api/admin/contact-messages` | `?status=&page=&limit=` | |
| PATCH/DELETE | `/api/admin/contact-messages/:id` | `{ status: new\|read\|replied\|archived }` | |
| GET/POST | `/api/admin/gallery` | `{ url, alt, caption?, category, sortOrder?, isActive? }`; `url` is an absolute URL or a `/images/...` path | |
| PATCH/DELETE | `/api/admin/gallery/:id` | | |
| GET | `/api/admin/stats` | `?from=&to=` (default last 7 days) | orders, revenue, conversion, top items |

Admin order shape = public order + `payment { provider, status, checkoutSessionId, paymentIntentId, paidAt, receiptUrl }`, `statusHistory[]`, `notifications`, `updatedAt`.

Allowed transitions: `paid → preparing | ready | cancelled`, `preparing → ready | cancelled`, `ready → completed | cancelled`, `pending_payment → cancelled`, `payment_failed → cancelled`.

## 7. Known gaps

| Item | Status |
| --- | --- |
| Admin dashboard UI | Built in the site at `/admin` (login, live board, orders, menu editor with sold-out switch, gallery, inbox, stats). Restaurant emails link to `/admin/orders/:id`. |
| Prices | Taken from the website's menu (e.g. Jollof $16.00). The older PRD listed $26.99; confirm with the restaurant. |
| Vegetable Quesadillas | Orderable at $14.99 and labelled vegetarian; the printed menu also lists chicken. Confirm ingredients. |
| Dietary labels | Provisional. |
| Drinks / appetizers / soups pages | Not seeded; add in admin and they appear automatically. |
| Photos | Served from the site's `public/images`; swap for a CDN when professional photos arrive. |
| SMS notifications | Not implemented (Twilio could be added behind `email/`). |
