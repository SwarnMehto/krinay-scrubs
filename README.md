This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Checkout and shipping

### Public inventory and owner access

`/inventory` displays catalogue variants using live MongoDB inventory. Missing
records or sizes are shown as unconfigured, not as invented stock. A lab-coat
size cannot be purchased until its quantity has been explicitly entered; coat
quantities are stored in the existing inventory model's `topStock`. Existing
orders without the new inventory-tracking marker keep their historical behavior.
Public pages refresh inventory every 15 seconds and on focus; the saving
browser refreshes immediately. Checkout rechecks stock transactionally.

Configure these server-side environment variables before using owner access:

- `INVENTORY_ADMIN_EMAIL=krinayclothing@gmail.com`
- `INVENTORY_OTP_EMAIL=krinayclothing@gmail.com`
- `INVENTORY_AUTH_SECRET`: a unique cryptographically random secret of at
  least 32 characters.
- `RESEND_API_KEY`: the existing Resend API key for the verified sending domain.

The login and recipient addresses are separate settings with no default.
Changing the configured owner invalidates existing owner sessions. Codes expire
after five minutes, are single-use, and have database-backed request and
verification limits. Owner sessions expire after eight hours and can be
revoked by signing out. Existing admin permissions remain unchanged.

Stock edits and their audit records are committed together with a
compare-and-set check. MongoDB must support transactions and permit the
inventory unique index and access-record TTL index. Do not initialize unknown
quantities from catalogue defaults: the owner must enter actual physical stock.
Only the latest 100 stock changes are displayed in the owner history.

Checkout requests require an `x-checkout-idempotency-key` UUIDv4. The browser
keeps its key and a fingerprint in session storage until checkout succeeds.
Retries with the same key and payload return the original order; changing the
payload for an unresolved attempt is blocked. Older clients must send a key.
MongoDB must permit creation of the partial unique
`checkout_idempotency_unique` index; checkout fails closed if it cannot be
ensured. A new key or a different browser session is a new attempt, so this
does not identify the same purchase across devices.

The authenticated shipping screen shows stored quotes, or unavailable when no
quote exists. Provider selection is permanent through this interface and does
not book a shipment. Booking, AWB and pickup APIs are not connected. Existing
shipping activity blocks new selections and booking claims; unknown outcomes
require reconciliation rather than an automatic retry. External dashboard
actions and provider automation cannot be controlled by these database guards.
Legacy Shiprocket fields and tracking remain in use.

For orders created after this integration update, Shiprocket sync is attempted
after confirmation/payment. For a confirmed COD or paid prepaid order with
reserved inventory and no provider selected, the atomic sync claim selects
Shiprocket. An existing Delhivery selection or shipping activity blocks sync.
Existing orders are not automatically synced. The November 2026 panel count
is a local candidate count in India time, not proof of absence from Shiprocket.
The panel lists the candidate order numbers, names and creation dates. November
backfill, including individual sync of existing November orders, is blocked
until authoritative provider reconciliation or idempotency is verified.
An admin may explicitly verify the candidates using Shiprocket's read-only order
list API, independently of the order-sync flag. Results are shown only in the
current page session and can become stale; a failed or incomplete search is
never treated as absence. Verification makes no order-creation, AWB or pickup
request and does not unlock backfill. No live lookup has been tested here.
Lookup authentication requires server-side `SHIPROCKET_API_EMAIL` and
`SHIPROCKET_API_PASSWORD`; missing configuration and sanitized authentication
or provider HTTP error codes appear beside the affected candidate.

All Shiprocket sync is disabled unless `SHIPROCKET_ADMIN_SYNC_ENABLED` is exactly
`true`; it also requires `SHIPROCKET_API_EMAIL`, `SHIPROCKET_API_PASSWORD`, and
`SHIPROCKET_PICKUP_LOCATION`. Do not enable it until Shiprocket confirms for
the account that order creation will not automatically assign an AWB or request
pickup, and the risk of orders created outside this application has been
resolved. The local claim does not prevent duplicate orders created directly in
the Shiprocket dashboard or by other integrations. The adhoc API returns a
shipment ID; it must not be assumed to create only a shipment-free draft. This
integration does not call AWB or pickup APIs.

A sync attempt is claimed atomically. An unknown outcome or a stuck processing
state blocks further attempts and cancellation: inspect the order by its
merchant order number in Shiprocket and reconcile with support before taking
any action. There is no automatic reset or retry control, because a timeout or
failed database write does not prove that the remote order was not created.
An unexpected AWB is retained for tracking and flagged for reconciliation.
Dashboard actions and provider automation remain outside these safeguards.
Authentication failures before order creation are recorded as `failed` and can
be retried after correcting the credentials; errors after dispatch remain
`unknown` and require reconciliation. A repeated COD checkout can re-trigger a
missed eligible sync, guarded by the same atomic claim.
There is no background queue: if the process stops before claiming an order,
an admin can select Shiprocket or use the individual action after checking its
status. Enabling the flag does not scan or automatically sync older orders.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

### Product reviews

Guests may submit without an account. Contact details are private and validated
for format only, not ownership. Guests are limited to one review per normalized
contact and product; signed-in users are limited to one per account and product.
Contact-based and site-wide database rate limits and a honeypot reduce
abuse, but cannot establish identity or prevent determined spam. A verified
purchase requires a signed-in account with a verified contact matching a
delivered order. New valid
reviews publish immediately; legacy pending, rejected and unreviewed records
remain non-public. Authenticated admins can manage reviews at `/admin/reviews`;
deletion is reversible and changes are recorded in each review's audit history.
Unverified contacts can be spoofed, including to block another person's
contact/product pair; monitor abuse and consider ownership verification if needed.

Customers may attach up to three JPEG, PNG or WebP photos, each at most 1 MiB.
The server decodes, validates and resizes these images before uploading them.
The existing Cloudinary server credentials (`CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) are required for photo uploads.
Photos use authenticated delivery and are exposed only after the review is
published. Confirm authenticated Cloudinary uploads and signed delivery in an
isolated test account before using real customer photos. An interrupted upload
may leave an `uploading` review or an orphaned authenticated asset requiring
admin investigation.
The public reviews page loads published reviews across all products in
pages of 100. Product pages show only reviews for that product; totals and
averages include published records only. Review data
and rate-limit buckets are stored in MongoDB; the rate-limit collection needs
its `expiresAt` TTL index (created by Mongoose when automatic index creation is
enabled). No production data migration is required.

Each new review creates a notification to `krinayclothing@gmail.com` via
`RESEND_API_KEY`; `NEXT_PUBLIC_SITE_URL` must be a valid HTTPS site URL for the
admin link. The notification state is saved independently of the review, so a
failed email does not remove a published review. Admins can retry from the
review detail. Retries reuse a Resend idempotency key; after 23 hours from the
first attempt they are blocked because the provider's idempotency window may
have expired. Check Resend delivery and handle these cases manually. A stuck
`sending` state may be retried after five minutes. Confirm real email delivery
and authenticated photo URLs in isolated provider accounts before launch.

### WhatsApp order notifications

Set these server-side environment variables in the appropriate Vercel environment:

- `MSG91_AUTH_KEY`: the MSG91 authentication key.
- `MSG91_WHATSAPP_NUMBER`: `919599443877`, the approved integrated sender.
- `KRINAY_ADMIN_WHATSAPP`: the admin recipient's Indian mobile number. If missing,
  admin notifications fail independently of customer notifications.

`MSG91_SUPPORT_WHATSAPP_NUMBER` is not used by order notifications. Both order
templates use namespace `cb8d0aed_06fc_4666_a1da_8665eae9f946`. An accepted
request is not proof of delivery. Failed notifications can be retried explicitly
by an authorized admin; sending, accepted and unknown outcomes are not retried.
Provider diagnostic codes are retained only when numeric; raw responses and
recipient details are not logged.

#### New MSG91 WhatsApp integration (opt-in)

The legacy integration remains active unless `MSG91_WHATSAPP_V2_ENABLED=true`.
Before enabling it, configure the following server-side variables and verify both
approved templates for the integrated number in MSG91:

- `MSG91_AUTHKEY`: MSG91 auth key.
- `MSG91_WHATSAPP_NUMBER`: integrated sender, including country code.
- `MSG91_ADMIN_WHATSAPP`: authorized admin/test recipient, including country code.
- `MSG91_WHATSAPP_LANGUAGE`: approved template language code, for example `en`.

The new integration uses the official bulk template API and sends after the
existing COD confirmation or prepaid payment/inventory confirmation. MSG91
acceptance is not delivery; check MSG91 delivery reports. Per-channel failed
attempts can be retried by an admin; unknown or in-flight outcomes must be
investigated in MSG91 and are not retried automatically. Sanitized provider
responses, HTTP status and request IDs are stored on order notification attempts;
only an allowlisted diagnostic summary is retained, not raw provider messages.
Legacy attempts also retain HTTP status and safe request IDs when available.

The current admin template mapping does not include a delivery address. Confirm
the approved template's body text, variable order and language in MSG91 before
changing the mapping or enabling V2; do not infer them from the template name.

To test, `MSG91_WHATSAPP_V2_ENABLED` must be exactly `true`. Enabling it also
switches real order notifications to V2, so use an isolated test environment
unless live order notifications have been explicitly approved. Sign in as an
admin and manually POST JSON
`{"channel":"customer"}` or `{"channel":"admin"}` to
`/api/admin/whatsapp-test` from the same origin. Each request sends one real
test message to `MSG91_ADMIN_WHATSAPP` only, not to customers, and does not
create an order. Use this only with the recipient's authorization; confirm both
acceptance and delivery in MSG91 before enabling V2 for live orders. The legacy
variables remain necessary until then.

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
