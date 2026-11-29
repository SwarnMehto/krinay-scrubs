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

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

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

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
