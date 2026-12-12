# Environment variables

Copy `.env.example` to `.env`. Values are validated at startup by `src/config/env.ts`; the server refuses to start and prints each problem if something is missing or invalid.

## What you need to add before going live

### Database (MongoDB Atlas or any MongoDB 6+)

| Variable | Example | Notes |
| --- | --- | --- |
| `MONGODB_URI` | `mongodb+srv://greenhands:<password>@cluster0.abcde.mongodb.net/green_hands?retryWrites=true&w=majority` | Create a free Atlas cluster, add a database user, allow the API host's IP (or `0.0.0.0/0` while testing), and paste the SRV string. Database name `green_hands` is created on first write. Locally the default `mongodb://127.0.0.1:27017/green_hands` works with the MongoDB service already installed on this machine. |

After pointing at the new database, run `npm run seed` once to load the menu, gallery and admin user.

### Payments (Clover Hosted Checkout)

The restaurant uses Clover. What they send us and where to find it is in [CLOVER_SETUP.md](CLOVER_SETUP.md).

| Variable | Value |
| --- | --- |
| `PAYMENTS_PROVIDER` | `clover` |
| `CLOVER_ENVIRONMENT` | `sandbox` (test merchant) or `production` |
| `CLOVER_MERCHANT_ID` | Merchant ID from Ecommerce API Tokens |
| `CLOVER_PRIVATE_TOKEN` | Private token of type "Hosted checkout" |
| `CLOVER_WEBHOOK_SECRET` | Signing secret from Hosted Checkout → Webhook |
| `CLOVER_API_BASE` | Optional host override |

Webhook URL to give the restaurant: `https://<api-host>/api/webhooks/clover`.

### Payments (Stripe Checkout, alternative)

| Variable | Example | Where to get it |
| --- | --- | --- |
| `PAYMENTS_PROVIDER` | `stripe` | `mock` is for local development only and is refused when `NODE_ENV=production`. |
| `STRIPE_SECRET_KEY` | `sk_test_…` then `sk_live_…` | Stripe Dashboard → Developers → API keys. Use the **test** key until the final pass, then the live key. |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` | Stripe Dashboard → Developers → Webhooks → Add endpoint `https://<api-host>/api/webhooks/stripe` with events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.succeeded`, `charge.refunded`. The signing secret is shown after creating the endpoint. For local testing: `stripe listen --forward-to localhost:4000/api/webhooks/stripe` prints a temporary `whsec_…`. |
| `TAX_RATE` | `0.06` | Maryland sales tax on prepared food. |
| `CURRENCY` | `usd` | |

Stripe needs the restaurant's business details and bank account entered in the Stripe Dashboard before live payments are enabled. The site never sees card numbers; Stripe's hosted page handles them.

### URLs and CORS

| Variable | Local | Production |
| --- | --- | --- |
| `FRONTEND_URL` | `http://localhost:3000` | `https://www.green-hands-african-resturant.com` (the deployed Next.js site). Used for Stripe success/cancel redirects and email links. |
| `API_URL` | `http://localhost:4000` | `https://api.green-hands-african-resturant.com` |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | The deployed site origin(s), comma-separated, no trailing slashes. |

### Admin login

| Variable | Notes |
| --- | --- |
| `JWT_SECRET` | Long random string (`openssl rand -base64 48`). Changing it logs every admin out. |
| `JWT_EXPIRES_IN` | `12h` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Used **once** by `npm run seed` to create the owner account if it does not exist. Change the password after first login (or re-run with a new email). |

### Email (Brevo)

Transactional email goes through Brevo's SMTP relay. The API speaks plain SMTP (nodemailer), so no Brevo SDK or API key is needed.

| Variable | Value | Where to get it |
| --- | --- | --- |
| `EMAIL_TRANSPORT` | `smtp` (`console` in dev prints emails to the server log) | |
| `SMTP_HOST` | `smtp-relay.brevo.com` | Fixed. |
| `SMTP_PORT` | `587` | Fixed (STARTTLS). `465` with `SMTP_SECURE=true` also works. |
| `SMTP_SECURE` | `false` | |
| `SMTP_USER` | Your Brevo account login email | Brevo -> SMTP & API -> SMTP tab shows the login. |
| `SMTP_PASS` | An SMTP key (`xsmtpsib-...`) | Brevo -> SMTP & API -> SMTP -> "Generate a new SMTP key". This is **not** the API key. |
| `EMAIL_FROM` | `"Green Hands African Restaurant <orders@yourdomain.com>"` | The address (or its domain) must be added and verified under Brevo -> Senders & IP. Authenticate the domain (DKIM/DMARC records) so order emails do not land in spam. |
| `RESTAURANT_NOTIFY_EMAIL` | `greenhandsrestaurant@yahoo.com` | Where new-order and contact-form notifications go. |

Brevo's free plan caps daily sends (300/day at the time of writing). Each paid order sends two emails (customer + restaurant) plus one when marked ready, so an upgrade is only needed past roughly 100 orders a day.

### Pickup rules

| Variable | Default | Meaning |
| --- | --- | --- |
| `TIMEZONE` | `America/New_York` | |
| `PICKUP_LEAD_MINUTES` | `20` | Earliest pickup is this many minutes from now. |
| `PICKUP_SLOT_MINUTES` | `15` | Slot spacing. |
| `PICKUP_MAX_DAYS_AHEAD` | `7` | How far ahead customers may order. |
| `PICKUP_LAST_SLOT_BEFORE_CLOSE_MINUTES` | `15` | Last slot ends this long before closing. |

Opening hours themselves live in `src/config/restaurant.ts`.

### Server

| Variable | Default |
| --- | --- |
| `NODE_ENV` | `development` (`production` on the host) |
| `PORT` | `4000` |

## Frontend (`green-hands/.env.local`)

| Variable | Local | Production |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | `https://api.green-hands-african-resturant.com` |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | `https://www.green-hands-african-resturant.com` (canonical URLs, sitemap, Open Graph) |

## Minimal production checklist

1. MongoDB Atlas cluster → `MONGODB_URI`; run `npm run seed`.
2. Clover → `CLOVER_MERCHANT_ID`, `CLOVER_PRIVATE_TOKEN`, `CLOVER_WEBHOOK_SECRET`, `PAYMENTS_PROVIDER=clover` (see CLOVER_SETUP.md).
3. Brevo → `EMAIL_TRANSPORT=smtp`, `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_USER`, `SMTP_PASS` (SMTP key), verified `EMAIL_FROM` sender.
4. `FRONTEND_URL`, `API_URL`, `CORS_ORIGINS` set to the deployed hostnames.
5. Strong `JWT_SECRET`, real `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
6. Deploy the site with `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL`.
7. Place a test order against the Clover sandbox merchant, confirm the webhook marks it paid and both emails arrive, then switch to `CLOVER_ENVIRONMENT=production` with the live values.
