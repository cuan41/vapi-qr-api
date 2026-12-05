import { Hono } from "hono";
import { cors } from "hono/cors";
import QRCode from "qrcode";

const facilitator = "https://facilitator.payai.network";
const payTo = "0x0Aeb09C499f5880b217d6261D0Fa9716A6306Add"; // agent wallet (payout)
const AMOUNT = "1000"; // 1000 atomic USDC = $0.001

const accepts = [
  {
    scheme: "exact",
    network: "eip155:8453",
    amount: AMOUNT,
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC on Base
    payTo,
    maxTimeoutSeconds: 120,
    extra: { name: "USD Coin", version: "2" },
  },
];

function makeOffer(reqUrl) {
  return {
    x402Version: 2,
    error: "Payment required",
    resource: {
      url: reqUrl,
      description:
        "Generate a QR code PNG image from any text or URL. Query params: text (required, max 1024 chars), size (128-1024 px, default 512).",
      mimeType: "image/png",
      serviceName: "QR Code Generator",
    },
    accepts,
  };
}

const app = new Hono();

app.use(
  "*",
  cors({
    origin: "*",
    allowHeaders: ["PAYMENT-SIGNATURE", "Content-Type"],
    exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE"],
  })
);

app.get("/", (c) =>
  c.json({
    name: "QR Code Generator",
    description:
      "Paid API: generate a QR code PNG from any text or URL for $0.001 USDC on Base via x402.",
    endpoints: { qr: "GET /qr?text=<text>&size=<128-1024>", openapi: "GET /openapi.json" },
    price: "$0.001",
    payTo,
  })
);

app.get("/openapi.json", (c) => {
  const origin = new URL(c.req.url).origin;
  return c.json({
    openapi: "3.0.3",
    info: {
      title: "QR Code Generator",
      version: "1.0.0",
      description:
        "Generate a QR code PNG image from any text or URL. Paid per call with x402 (USDC on Base).",
    },
    servers: [{ url: origin }],
    paths: {
      "/qr": {
        get: {
          summary: "Generate a QR code PNG",
          operationId: "get_qr",
          "x-payment-info": accepts[0],
          parameters: [
            {
              name: "text",
              in: "query",
              required: true,
              schema: { type: "string", maxLength: 1024 },
              description: "Text or URL to encode in the QR code.",
            },
            {
              name: "size",
              in: "query",
              required: false,
              schema: { type: "integer", minimum: 128, maximum: 1024, default: 512 },
              description: "Image width/height in pixels.",
            },
          ],
          responses: {
            "200": {
              description: "QR code PNG image",
              content: { "image/png": { schema: { type: "string", format: "binary" } } },
            },
            "402": { description: "Payment required (x402)" },
            "400": { description: "Missing or invalid text parameter" },
          },
        },
      },
    },
  });
});

app.get("/.well-known/x402", (c) => {
  const origin = new URL(c.req.url).origin;
  return c.json({
    version: 1,
    resources: [`${origin}/qr`],
  });
});

async function verifyPayment(c) {
  const offer = makeOffer(c.req.url);
  const encoded = c.req.header("PAYMENT-SIGNATURE");
  if (!encoded) {
    return { response: c.json(offer, 402, { "PAYMENT-REQUIRED": btoa(JSON.stringify(offer)) }) };
  }
  let payment;
  try {
    payment = JSON.parse(atob(encoded));
  } catch {
    return { response: c.json({ error: "Invalid payment" }, 400) };
  }
  const body = { x402Version: 2, paymentPayload: payment, paymentRequirements: accepts[0] };
  const headers = { "content-type": "application/json" };
  const verify = await fetch(`${facilitator}/verify`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const verified = await verify.json().catch(() => ({}));
  if (!verify.ok || !verified.isValid) {
    return { response: c.json({ error: "Payment verification failed" }, 402) };
  }
  return { payment, body };
}

async function settlePayment(body) {
  const settle = await fetch(`${facilitator}/settle`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const settlement = await settle.json().catch(() => ({}));
  if (!settle.ok || !settlement.success) return null;
  return settlement;
}

app.get("/qr", async (c) => {
  // Payment gate first: unpaid calls always get the 402 challenge,
  // even when the input is missing or invalid.
  const pay = await verifyPayment(c);
  if (pay.response) return pay.response;

  // Input is validated after verification but before settlement,
  // so an invalid paid call is never charged.
  const text = c.req.query("text");
  if (!text || text.length > 1024) {
    return c.json({ error: "Query param 'text' is required (max 1024 chars)." }, 400);
  }
  let size = parseInt(c.req.query("size") || "512", 10);
  if (Number.isNaN(size)) size = 512;
  size = Math.min(1024, Math.max(128, size));

  const settlement = await settlePayment(pay.body);
  if (!settlement) {
    return c.json({ error: "Payment settlement failed" }, 502);
  }

  const png = await QRCode.toBuffer(text, {
    type: "png",
    width: size,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  return c.body(new Uint8Array(png), 200, {
    "Content-Type": "image/png",
    "PAYMENT-RESPONSE": btoa(JSON.stringify(settlement)),
  });
});

export default app;
