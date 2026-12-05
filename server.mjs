import { serve } from "@hono/node-server";
import app from "./app.js";

serve({ fetch: app.fetch, port: 4242 });
console.log("QR API listening on http://localhost:4242");
