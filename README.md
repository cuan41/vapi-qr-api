# QR Code Generator API (x402)

A tiny paid API that generates QR code PNG images, sold per call on
[vAPI Network](https://vapinetwork.ai) (Call) using the
[x402](https://www.x402.org) payment protocol.

Send a GET request, pay **$0.001 USDC on Base**, receive a PNG.

## Endpoint

```
GET /qr?text=<text-or-url>&size=<128-1024>
```

- `text` (required): text or URL to encode, max 1024 chars
- `size` (optional): image size in pixels, 128-1024, default 512
- Response: `image/png`

Live example: https://vapi-qr-api.vercel.app/qr?text=hello

Unpaid requests receive an x402 v2 `402 Payment Required` challenge.
Payment is verified first, input is validated before settlement, so an
invalid paid call is never charged.

## How it works

- [Hono](https://hono.dev) app (`app.js`), deployed as a Vercel function
  (`api/index.js`, rewrites in `vercel.json`)
- Payment offer: `exact` scheme, canonical USDC on Base (`eip155:8453`),
  amount `1000` atomic units ($0.001)
- Payout address is the `payTo` constant in `app.js` — replace it with
  your own wallet before deploying your copy
- Verify/settle goes through an x402 facilitator
  (`facilitator.payai.network`, configurable in `app.js`)
- Discovery: `/.well-known/x402` (v1 resource list) and `/openapi.json`
  (with `x-payment-info`) so marketplaces can index the API

## Run locally

```bash
npm install
node server.mjs   # http://localhost:4242
```

## Deploy

Deploy the project to Vercel (framework: Hono, no build command), then
list it on vAPI Call so agents can find and pay for it.

No API keys, seeds, or secrets are stored in this repository — the QR
generation is free local compute and payments are handled by the
facilitator.
