# Clover online payments: what we need from you

Customers pay on **Clover's own secure checkout page**, and the money goes straight into your Clover account. The website never sees card numbers.

We need **3 items** from your Clover dashboard. It takes about 15 minutes.

## What to send us

| # | Item | Looks like |
| --- | --- | --- |
| 1 | **Merchant ID** | 13 letters/numbers, e.g. `A1B2C3D4E5F6G` |
| 2 | **Private token** (type "Hosted checkout") | a long code |
| 3 | **Webhook signing secret** | a long code, shown after saving the webhook |

**Send them securely**: a password-manager share (1Password, Bitwarden) or by phone. Not by plain email or text. Anyone with the private token can charge your account.

## Before you start

- Sign in at **www.clover.com** as the account **owner** or an **admin**.
- Turn on **two-factor authentication**. Clover hides API tokens without it.
- Allow location access if the browser asks.

## Step 1: Merchant ID and private token (items 1 and 2)

1. **Settings** (top right) → **View all settings**.
2. Under **Ecommerce**, open **Ecommerce API Tokens**.
3. **Create New Token** → Integration type **Hosted checkout** → **Create Token**.
4. Copy the **Merchant ID** and the **Private token**.

The "public token" is not needed.

> Clover allows **one** ecommerce token per account. If you already use one for another online service, tell us before deleting it.

## Step 2: Webhook signing secret (item 3)

The webhook is how Clover tells the website an order is paid. We'll send you the address once the site is online; it looks like `https://api.YOUR-DOMAIN.com/api/webhooks/clover`.

1. **Settings** → **View all settings** → **Ecommerce** → **Hosted Checkout**.
2. In **Webhook**, paste our address into **Webhook URL**.
3. **Generate** → **Save**, then copy the **Signing Secret**.

## Step 3: Leave redirect URLs blank

On the same **Hosted Checkout** page, leave **Success** and **Failure** redirect URLs **empty**. The website supplies them per order, and anything entered here overrides that.

## Optional: test before going live

Clover has a free test (sandbox) account:

1. Create a developer account at **www.clover.com/global-developer-home**.
2. Turn on **Sandbox** → **Test Merchants** → **Launch Dashboard**.
3. Repeat Steps 1–2 there and send us those values marked **TEST**.

We'll run a test order with Clover's test card, then switch to your live account.

## After going live

- **Money**: online orders appear under **Transactions** and pay out on your normal Clover schedule.
- **Refunds**: issue them in the Clover dashboard, then mark the order **Cancelled** on the staff board.
- **Lost or leaked token**: create a new one (Step 1) and send it to us.

---

### Developer notes

```bash
PAYMENTS_PROVIDER=clover
CLOVER_ENVIRONMENT=production   # "sandbox" for TEST values
CLOVER_MERCHANT_ID=...          # item 1
CLOVER_PRIVATE_TOKEN=...        # item 2
CLOVER_WEBHOOK_SECRET=...       # item 3
```

- Hosts: sandbox `https://apisandbox.dev.clover.com`, production `https://api.clover.com`. Clover's docs only state the sandbox host; confirm production on the first live test, and set `CLOVER_API_BASE` to override.
- Webhook `POST /api/webhooks/clover`, verified via `Clover-Signature: t=...,v1=...` (HMAC-SHA256 of `t.rawBody`). The event's `data` field is the checkout session id stored on the order.
- Tax is sent as its own line item, so no Clover tax-rate setup is needed.
- Sessions expire after 15 minutes with no "expired" event; abandoned orders stay `pending_payment` until staff cancel them. Clover sends no refund event either.
- On the first sandbox payment, confirm the webhook JSON keys (`type`, `status`, `id`, `data`, `merchantId`); the parser also accepts capitalised keys.
