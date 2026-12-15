# Green Hands African Restaurant - Frontend PRD & API Contract

| | |
| --- | --- |
| Version | 1.0 (2026-11-12) |
| Audience | Frontend (React) developer |
| Companion to | Green Hands PRD v1.0 (product requirements), `green-hands-backend` (this API) |
| API base URL | `http://localhost:4000` locally; production URL to be provided |
| Status | Ready to build against |

This document tells the frontend team exactly what the backend provides for each page in the product PRD, how the ordering and payment flow works, and which routes the React app must implement for payment redirects. Everything below is implemented and tested in the backend.

---

## 1. Stack and ground rules

- **Stack:** MERN. The API is Express 5 + TypeScript on Node 22 with MongoDB. The frontend is React (Vite recommended), mobile-first per the product PRD.
- **Transport:** JSON over HTTPS. Send `Content-Type: application/json` on every request with a body.
- **CORS:** the API only sends CORS headers for origins listed in its `CORS_ORIGINS` setting. Local default is `http://localhost:5173` and `http://localhost:3000`. Tell the backend owner the deployed frontend origin.
- **Money:** every amount is an **integer in cents** (`priceCents: 2699` = $26.99). Format on the client. Currency is `usd`.
- **Time:** every instant is an ISO-8601 UTC string (`2026-11-12T16:00:00.000Z`). The restaurant's time zone is `America/New_York`; where a human-readable local label matters the API also returns it (`label`, `pickupTimeLabel`), so the client never has to do time-zone math.
- **Ids:** MongoDB ObjectIds as 24-character hex strings in an `id` field.
- **Tax:** Maryland sales tax (6%) is computed by the server and returned on the order. Do not compute it on the client.
- **Prices are never trusted from the client.** The cart you send contains item ids, quantities and chosen options only; the server re-prices everything.
- **No accounts for customers.** Orders are viewed with a per-order access token returned at creation time.
- **Admin:** staff log in with email + password and receive a JWT (`Authorization: Bearer <token>`).

### Error shape

Every non-2xx response has this body:

```json
{
  "error": {
    "code": "BAD_REQUEST",
    "message": "Validation failed",
    "details": [{ "path": "customer.email", "message": "Invalid email" }]
  }
}
```

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | Invalid input; `details[]` lists field paths (zod-style, e.g. `items.0.quantity`) |
| 401 | `UNAUTHORIZED` | Missing/invalid admin token, or missing/invalid order access token |
| 403 | `FORBIDDEN` | Admin account disabled or lacks role |
| 404 | `NOT_FOUND` | Unknown id/slug/route |
| 409 | `CONFLICT` | Illegal status transition, duplicate slug, order not in a payable state |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 KB |
| 422 | `UNPROCESSABLE` | Cart problems: item unavailable, missing required option, unknown option. `details[]` explains each |
| 429 | (express-rate-limit) | Too many order/contact/login attempts from one IP (30 per 15 min for orders and contact, 10 for login) |
| 502 | `PAYMENT_GATEWAY_ERROR` | Stripe could not create a checkout session. Show "try again" |
| 500 | `INTERNAL` | Unexpected. Show a generic error |

### Pagination (admin lists)

Query `?page=1&limit=20` (limit max 100). Response:

```json
{ "data": [...], "pagination": { "page": 1, "limit": 20, "total": 57, "totalPages": 3 } }
```

---

## 2. Page-by-page: what each page needs

| PRD page | Frontend builds | API endpoints |
| --- | --- | --- |
| **Home** | Hero banner with popular dishes, "Order Now" + "View Menu" CTAs, mission intro, open/closed badge | `GET /api/menu/featured`, `GET /api/restaurant` |
| **Menu** | Category tabs/sections, item cards (photo, description, dietary labels, price), "sold out" state, option picker modal (protein, swallow, sauce), add to cart | `GET /api/menu`, `GET /api/menu/items/:idOrSlug` |
| **Cart** | Client-side state (localStorage). Add/remove/update quantity, per-line notes | No API call. Re-fetch `GET /api/menu` on cart open to drop items that went unavailable |
| **Checkout** | Pickup date + time picker, contact details form, order notes, "Pay" button that redirects to the gateway | `GET /api/restaurant/pickup-slots`, `POST /api/orders` |
| **Confirmation** | Order status page after payment (and shareable from the email link) | `GET /api/orders/:id?token=` |
| **About Us** | Static content (story, ingredients). No backend | - |
| **Gallery** | Filterable photo grid (interior, dishes, events, customers) | `GET /api/gallery?category=` |
| **Contact Us** | Address, phone, hours, email, embedded map, contact form | `GET /api/restaurant`, `POST /api/contact` |
| **Admin** (restaurant staff) | Login, live order board, order detail + status buttons, menu availability toggles, menu/gallery editing, contact inbox, simple stats | `/api/admin/*` |

---

## 3. Public endpoints

### 3.1 `GET /api/health`

```json
{ "ok": true, "service": "green-hands-api", "env": "development", "time": "2026-11-12T01:32:38.299Z" }
```

### 3.2 `GET /api/restaurant`

Business details, hours and pickup rules. Cache for the session.

```json
{
  "name": "Green Hands African Restaurant",
  "tagline": "Honest West and East African food, cooked from scratch with real spices and a family-kitchen welcome.",
  "category": "Restaurant / Fast food",
  "address": {
    "line1": "7900 Governor Ritchie Highway", "line2": "No. E113",
    "city": "Glen Burnie", "state": "MD", "postalCode": "21061", "country": "US",
    "formatted": "7900 Governor Ritchie Highway, No. E113, Glen Burnie, MD 21061"
  },
  "phone": "(410) 412-6694",
  "phoneE164": "+14104126694",
  "email": "greenhandsrestaurant@yahoo.com",
  "timezone": "America/New_York",
  "hours": [
    { "days": "Monday", "hours": "Closed" },
    { "days": "Tuesday - Saturday", "hours": "11:00 am - 8:00 pm" },
    { "days": "Sunday", "hours": "11:00 am - 6:00 pm" }
  ],
  "hoursByDay": [ { "day": 0, "open": "11:00", "close": "18:00" }, { "day": 2, "open": "11:00", "close": "20:00" } ],
  "isOpenNow": false,
  "localDate": "2026-11-11",
  "pickup": { "leadMinutes": 20, "slotMinutes": 15, "maxDaysAhead": 7 },
  "taxRate": 0.06,
  "currency": "usd",
  "paymentsProvider": "mock"
}
```

`hoursByDay.day` uses JavaScript's day index (0 = Sunday). Days missing from the list are closed. Use `phoneE164` for `tel:` links and `address` for the map embed.

### 3.3 `GET /api/restaurant/pickup-slots?date=YYYY-MM-DD`

The only valid source of pickup times. `date` is optional (defaults to today, restaurant local time). Slots are 15 minutes apart, start at least 20 minutes from now, and end 15 minutes before closing. A date that is closed returns `isOpen: false` and an empty `slots` array.

```json
{
  "date": "2026-11-12",
  "isOpen": true,
  "open": "11:00",
  "close": "20:00",
  "slots": [
    { "time": "2026-11-12T16:00:00.000Z", "label": "11:00 AM" },
    { "time": "2026-11-12T16:15:00.000Z", "label": "11:15 AM" }
  ],
  "dates": [
    { "date": "2026-11-11", "weekday": 3, "isOpen": true,  "open": "11:00", "close": "20:00" },
    { "date": "2026-11-12", "weekday": 4, "isOpen": true,  "open": "11:00", "close": "20:00" },
    { "date": "2026-11-16", "weekday": 1, "isOpen": false, "open": null, "close": null }
  ]
}
```

UI guidance: render `dates` as the date picker (disable `isOpen: false`), then call again with the chosen `date` to fill the time dropdown with `label`s. Submit the chosen slot's `time` string unchanged in `POST /api/orders`. Today may return zero slots late in the day; show "No more pickup times today" and nudge to the next date.

### 3.4 `GET /api/menu`

The full menu grouped by category, in display order. Unavailable items are included with `canOrder: false` so the UI can render "Sold out".

```json
{
  "categories": [
    {
      "id": "6af5...", "name": "Rice Dishes", "slug": "rice-dishes",
      "description": "Choose Jollof, White or Ofada rice, served with plantains and your choice of protein.",
      "sortOrder": 1, "isActive": true,
      "items": [
        {
          "id": "6af5...", "categoryId": "6af5...",
          "name": "Jollof Rice", "slug": "jollof-rice",
          "description": "Rice, fresh tomatoes, tomato paste, pepper, onions, chicken broth, chicken bouillon and oil. Served with plantains.",
          "priceCents": 2699,
          "isPriceConfirmed": true,
          "imageUrl": "", "imageAlt": "",
          "dietaryLabels": ["spicy"],
          "isAvailable": true, "isFeatured": true, "sortOrder": 0,
          "canOrder": true,
          "optionGroups": [
            {
              "id": "6af5...", "name": "Protein", "required": true, "minSelect": 1, "maxSelect": 1,
              "options": [
                { "id": "6af5...", "name": "Beef", "priceDeltaCents": 0, "isAvailable": true },
                { "id": "6af5...", "name": "Stew Chicken", "priceDeltaCents": 0, "isAvailable": true }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

Field notes:

- `dietaryLabels` values: `vegetarian`, `vegan`, `spicy`, `gluten-free`, `halal`, `contains-nuts`. Render as badges.
- `canOrder` is `isAvailable && isPriceConfirmed`. Items with `isPriceConfirmed: false` (currently Vegetable Quesadillas, "price to confirm" in the product PRD) show on the menu without a price and without an Add button.
- `optionGroups` drive the item modal. For each group: if `required`, the customer must choose at least `minSelect` (≥1); never more than `maxSelect`. `maxSelect: 1` means radio buttons; `>1` means checkboxes. Line price = `priceCents + sum(priceDeltaCents of chosen options)`.
- `imageUrl` is empty until the restaurant supplies photos (product PRD open question). Show a placeholder.
- Seeded categories: Fast Food & Snacks, Rice Dishes, Swallow Dishes, Extras. The product PRD's Appetizers/Soups/Specialties/Drinks pages have not been supplied yet; categories are data, so they will appear automatically when added in admin. Do not hard-code category names.

### 3.5 `GET /api/menu/featured`

Up to 8 available items flagged `isFeatured`, for the home hero. Response: `{ "items": [ ...same item shape... ] }`.

### 3.6 `GET /api/menu/items/:idOrSlug`

One item plus its category, for deep links such as `/menu/egusi`. Response: `{ "item": {...}, "category": {...} }`. 404 if unknown.

### 3.7 `POST /api/orders` - create order and start payment

Request:

```json
{
  "customer": { "name": "Ada Lovelace", "email": "ada@example.com", "phone": "(410) 555-0100" },
  "pickupTime": "2026-11-12T16:00:00.000Z",
  "notes": "Extra pepper please",
  "items": [
    {
      "menuItemId": "6af5...",
      "quantity": 2,
      "selectedOptions": [{ "groupId": "6af5...", "optionId": "6af5..." }],
      "notes": "no onions"
    },
    { "menuItemId": "6af5...", "quantity": 1 }
  ]
}
```

Validation: name 1-100 chars, valid email, phone 7-30 chars, 1-50 lines, quantity 1-50, notes ≤500 (order) / ≤200 (line). `pickupTime` must be exactly a `time` value from the pickup-slots endpoint (400 with `path: "pickupTime"` otherwise). Cart problems come back as 422 with one `details[]` entry per problem (e.g. `Choose at least 1 option(s) for "Protein"`, `Mega Fries is currently unavailable`).

Response `201`:

```json
{
  "order": {
    "id": "6af51736739429a75c1be133",
    "orderNumber": "GH-1001",
    "status": "pending_payment",
    "customer": { "name": "Ada Lovelace", "email": "ada@example.com", "phone": "(410) 555-0100" },
    "pickupTime": "2026-11-12T16:00:00.000Z",
    "pickupDate": "2026-11-12",
    "pickupTimeLabel": "11:00 AM",
    "notes": "Extra pepper please",
    "items": [
      {
        "menuItemId": "6af5...", "name": "Jollof Rice",
        "unitPriceCents": 2699, "quantity": 2, "lineTotalCents": 5398, "notes": "no onions",
        "selectedOptions": [ { "groupId": "6af5...", "groupName": "Protein", "optionId": "6af5...", "optionName": "Beef", "priceDeltaCents": 0 } ]
      }
    ],
    "subtotalCents": 5697,
    "taxCents": 342,
    "totalCents": 6039,
    "currency": "usd",
    "paymentStatus": "unpaid",
    "receiptUrl": null,
    "createdAt": "2026-11-12T01:32:40.000Z"
  },
  "accessToken": "W4JbFQpSLrYNKMmpOgWtfAmEZi73RupO",
  "checkout": {
    "provider": "stripe",
    "url": "https://checkout.stripe.com/c/pay/cs_test_...",
    "expiresAt": "2026-11-12T02:02:40.000Z"
  }
}
```

What the frontend must do with it:

1. Persist `order.id` and `accessToken` (localStorage) **before** redirecting; you need them to show the confirmation page.
2. `window.location.assign(checkout.url)`. The customer pays on Stripe's hosted page (Apple Pay / Google Pay / cards). The site never sees card data.
3. Stripe sends the customer back to one of two routes **you must implement** (section 5).

### 3.8 `GET /api/orders/:id?token=<accessToken>`

The order as above (same `order` shape, never the token). Also accepts the token in an `X-Order-Token` header. 401 without a valid token. Poll this on the confirmation page until `status` is no longer `pending_payment` (see section 5).

### 3.9 `POST /api/orders/:id/checkout-session?token=<accessToken>`

For a `pending_payment` order where the customer backed out of Stripe and wants to pay again. Returns `{ "checkout": { "provider", "url", "expiresAt" } }`. 409 if the order is no longer payable (expired/cancelled): build a new order from the cart instead.

### 3.10 `POST /api/contact`

```json
{ "name": "Ada", "email": "ada@example.com", "phone": "", "subject": "Catering", "message": "Do you cater events?", "website": "" }
```

`website` is an anti-spam honeypot: render it hidden and leave it empty. Response `201 { "ok": true, "id": "..." }`. The restaurant receives the message by email and it is stored for the admin inbox. message 5-3000 chars.

### 3.11 `GET /api/gallery?category=dishes`

```json
{
  "categories": ["interior", "dishes", "events", "customers"],
  "images": [ { "id": "...", "url": "https://...", "alt": "Egusi with pounded yam", "caption": "", "category": "dishes" } ]
}
```

Omit `category` for all images. Always render `alt` (accessibility requirement in the product PRD).

---

## 4. Order status model

```
pending_payment ──(Stripe webhook)──▶ paid ──▶ preparing ──▶ ready ──▶ completed
       │                               │           │           │
       ├─▶ payment_failed              └───────────┴───────────┴──▶ cancelled (admin)
       └─▶ cancelled (customer backed out / session expired)
```

| `status` | Customer-facing copy suggestion |
| --- | --- |
| `pending_payment` | "Waiting for payment confirmation..." (spinner; poll) |
| `paid` | "Order received! We'll start cooking shortly." |
| `preparing` | "Your food is being prepared." |
| `ready` | "Ready for pickup at 7900 Governor Ritchie Highway, No. E113." |
| `completed` | "Picked up. Thank you!" |
| `cancelled` | "This order was cancelled." |
| `payment_failed` | "Payment didn't go through." + button to retry (3.9) |

`paymentStatus` is separate (`unpaid`, `paid`, `failed`, `refunded`) and is what the admin uses for refunds.

---

## 5. The ordering flow, step by step

Matches "User flow: ordering" in the product PRD.

1. **Menu** - `GET /api/menu`. Customer filters by category and opens an item; the modal enforces `optionGroups`. Cart lives in client state.
2. **Cart** - adjust quantities. Show subtotal (sum of `priceCents + option deltas` × qty) and "Tax calculated at checkout" or compute a preview with `taxRate` from `/api/restaurant`. The server's figure is authoritative.
3. **Checkout** - `GET /api/restaurant/pickup-slots` for date + time; collect name, email, phone, notes.
4. **Pay** - `POST /api/orders`; store `order.id` + `accessToken`; redirect to `checkout.url`.
5. **Return from Stripe.** The React app must serve these two routes:
   - `/order/:id?token=<accessToken>&checkout=success` - the confirmation page. Call `GET /api/orders/:id?token=`. The Stripe webhook usually lands before the customer is redirected, but not always: if `status` is still `pending_payment`, poll every 2 s for up to 60 s, then show "Taking longer than usual, check your email". Clear the cart once `status` is `paid`.
   - `/checkout?order=<id>&checkout=cancelled` - the customer pressed Back on Stripe. Keep their cart, show "Payment cancelled", offer "Try again" (3.9) or let them edit the cart and create a new order.
6. **Confirmation** - the same `/order/:id?token=` page is linked from the confirmation email, so it must work on a fresh visit with no local state.
7. **Admin route referenced in restaurant emails:** `/admin/orders/:id`.

Emails are sent by the backend (customer confirmation + restaurant notification on payment, "ready for pickup" when staff mark it ready). The frontend does not send email.

---

## 6. Local development without Stripe keys (mock gateway)

When the backend runs with `PAYMENTS_PROVIDER=mock` (the default `.env.example`), `checkout.url` points to a page on the API itself (`/api/dev/mock-checkout/:id?token=`) with **Pay** and **Cancel** buttons. Pay performs exactly what the Stripe webhook would (order → `paid`, emails logged to the API console) and redirects to `/order/:id?token=...&checkout=success` on the frontend; Cancel redirects to `/checkout?order=...&checkout=cancelled`. Build the whole flow against this, then switch the backend to Stripe test keys for a final pass with card `4242 4242 4242 4242`. `GET /api/restaurant` tells you which provider is active (`paymentsProvider`).

Running the API locally:

```bash
git clone <repo> && cd green-hands-backend
npm install
cp .env.example .env
npm run seed          # menu from the product PRD + admin user owner@greenhands.local / change-me
npm run dev           # http://localhost:4000
```

Requires MongoDB on `mongodb://127.0.0.1:27017`.

---

## 7. Admin endpoints (restaurant staff dashboard)

All require `Authorization: Bearer <jwt>` except login. Tokens expire after 12 h; on 401 send the user back to the login screen. The dashboard is a route group in the same React app (`/admin/*`), mobile/tablet friendly because the kitchen will likely use a tablet (product PRD open question: "how the restaurant receives orders").

### Auth

| Method | Path | Body / Query | Returns |
| --- | --- | --- | --- |
| POST | `/api/admin/auth/login` | `{ email, password }` | `{ token, expiresIn, user: { id, email, name, role } }` |
| GET | `/api/admin/auth/me` | | `{ user }` |

### Orders

| Method | Path | Body / Query | Returns |
| --- | --- | --- | --- |
| GET | `/api/admin/orders` | `?status=&pickupDate=YYYY-MM-DD&q=&sort=-createdAt&page=&limit=` | paginated admin orders |
| GET | `/api/admin/orders/active` | | `{ data: [...] }` paid/preparing/ready, soonest pickup first. Poll every 15-30 s for the kitchen board |
| GET | `/api/admin/orders/:id` | | `{ order }` |
| PATCH | `/api/admin/orders/:id/status` | `{ status }` | `{ order }`; 409 with `details.allowed[]` if the transition is illegal |

Admin order shape = public order plus:

```json
{
  "payment": { "provider": "stripe", "status": "paid", "checkoutSessionId": "cs_...", "paymentIntentId": "pi_...", "paidAt": "...", "receiptUrl": "https://..." },
  "statusHistory": [ { "status": "pending_payment", "at": "...", "by": "customer" }, { "status": "paid", "at": "...", "by": "gateway" } ],
  "notifications": { "customerConfirmationSentAt": "...", "restaurantNotifiedAt": "..." },
  "updatedAt": "..."
}
```

Allowed transitions for the status buttons: `paid → preparing | ready | cancelled`, `preparing → ready | cancelled`, `ready → completed | cancelled`, `pending_payment → cancelled`, `payment_failed → cancelled`. Refunds are done in the Stripe dashboard (the webhook then sets `payment.status: refunded`).

### Menu management

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/menu/categories` | includes `itemCount` |
| POST | `/api/admin/menu/categories` | `{ name, slug?, description?, sortOrder?, isActive? }` |
| PATCH | `/api/admin/menu/categories/:id` | partial |
| DELETE | `/api/admin/menu/categories/:id` | 409 if it still has items |
| GET | `/api/admin/menu/items?categoryId=` | includes unavailable options |
| POST | `/api/admin/menu/items` | full item body (below) |
| GET | `/api/admin/menu/items/:id` | |
| PATCH | `/api/admin/menu/items/:id` | partial; `optionGroups`, when sent, replaces the whole array |
| PATCH | `/api/admin/menu/items/:id/availability` | `{ isAvailable }` - the one-tap "sold out" toggle |
| DELETE | `/api/admin/menu/items/:id` | |

Item body:

```json
{
  "categoryId": "...", "name": "Jollof Rice", "slug": "jollof-rice", "description": "...",
  "priceCents": 2699, "isPriceConfirmed": true,
  "imageUrl": "https://...", "imageAlt": "Jollof rice with fried plantain",
  "dietaryLabels": ["spicy"], "isAvailable": true, "isFeatured": true, "sortOrder": 0,
  "optionGroups": [
    { "name": "Protein", "required": true, "minSelect": 1, "maxSelect": 1, "sortOrder": 0,
      "options": [ { "name": "Beef", "priceDeltaCents": 0, "isAvailable": true, "sortOrder": 0 } ] }
  ]
}
```

Images: the API stores URLs only. Upload photos to the frontend's image host (Cloudinary, S3, or static assets) and save the URL. Image compression (product PRD performance requirement) is the frontend/CDN's responsibility.

### Contact inbox

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/contact-messages?status=new&page=&limit=` | paginated |
| PATCH | `/api/admin/contact-messages/:id` | `{ status: "new" | "read" | "replied" | "archived" }` |
| DELETE | `/api/admin/contact-messages/:id` | |

### Gallery

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/gallery` | all images incl. inactive |
| POST | `/api/admin/gallery` | `{ url, alt, caption?, category, sortOrder?, isActive? }` |
| PATCH | `/api/admin/gallery/:id` | partial |
| DELETE | `/api/admin/gallery/:id` | |

### Stats (product PRD success metrics)

`GET /api/admin/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` (defaults to the last 7 days):

```json
{
  "range": { "from": "2026-11-05", "to": "2026-11-11" },
  "orders": { "created": 42, "paid": 38, "revenueCents": 118420, "averageOrderCents": 3116, "checkoutToPaidRate": 0.905, "byStatus": { "paid": 3, "completed": 35, "cancelled": 4 } },
  "contactSubmissions": 6,
  "topItems": [ { "menuItemId": "...", "name": "Jollof Rice", "quantity": 51 } ]
}
```

"Menu-to-cart conversion" is a client-side metric (cart is client state): instrument it with your analytics tool of choice. "Cart-to-paid" is `checkoutToPaidRate` here.

---

## 8. Frontend routes required

| Route | Purpose |
| --- | --- |
| `/` | Home |
| `/menu`, `/menu/:slug` | Menu, item deep link |
| `/cart` (or drawer) | Cart |
| `/checkout` | Pickup time + details; also the Stripe **cancel** return (`?order=&checkout=cancelled`) |
| `/order/:id` | Confirmation / status; Stripe **success** return and email link (`?token=`) |
| `/about`, `/gallery`, `/contact` | Static + gallery + contact form |
| `/admin/login`, `/admin`, `/admin/orders/:id`, `/admin/menu`, `/admin/gallery`, `/admin/messages` | Staff dashboard |

---

## 9. Non-functional requirements the frontend owns

- Mobile-first, one-handed; checkout in as few taps as possible (product PRD goal).
- Accessibility: visible focus, keyboard-navigable option pickers, `alt` on all images (gallery `alt` is provided), colour contrast.
- Performance: lazy-load gallery/menu images; compress before upload.
- Never store card data or call Stripe APIs directly from the browser; the hosted Checkout handles PCI.
- Keep `accessToken` + `order.id` in localStorage only as long as needed for the confirmation page.
- Don't hard-code menu, prices, hours or address; all come from the API.

---

## 10. Open items (carried from the product PRD)

| Item | Current backend behaviour | Needed from the restaurant |
| --- | --- | --- |
| Vegetable Quesadillas price | Seeded with `isPriceConfirmed: false`, not orderable | Price |
| Dietary labels | Provisional (`spicy` on pepper stews, `vegetarian`/`vegan` on plantain, swallows, moin moin) | Confirmation per dish |
| Drinks / soups / appetizers | Not seeded; add in admin when supplied | Menu pages |
| Photos | `imageUrl` empty | Professional photos |
| How the restaurant receives orders | Email to greenhandsrestaurant@yahoo.com + admin board; "ready" email to customer | Decide tablet vs printer; SMS could be added later (Twilio) |
| Payment provider | Stripe Checkout; Square can be swapped in behind the same `PaymentProvider` interface if the restaurant already uses Square POS | Confirm Stripe account |
