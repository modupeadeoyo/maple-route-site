// Starts a Paystack payment for bought AI markings. The buyer must be signed in.
import { json, bearer, readToken, PRICE_NGN, MIN_MARKINGS, paystack } from "../lib/core.mjs";

export default async (req, context) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const email = readToken(bearer(req));
  if (!email) return json(401, { error: "Please sign in first." });
  let b; try { b = await req.json(); } catch { return json(400, { error: "Bad request." }); }
  const n = Math.floor(Number(b.markings));
  if (!(n >= MIN_MARKINGS()) || n > 2000) return json(400, { error: `Choose between ${MIN_MARKINGS()} and 2000 markings.` });
  if (!process.env.PAYSTACK_SECRET_KEY) return json(503, { error: "Payments aren't available yet." });
  const origin = new URL(req.url).origin;
  const r = await paystack("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email, amount: n * PRICE_NGN() * 100, currency: "NGN",
      callback_url: origin + "/practice-checker/?paid=1",
      metadata: { markings: n, mr_email: email, custom_fields: [{ display_name: "AI markings", variable_name: "markings", value: String(n) }] }
    })
  });
  if (!r || !r.status) {
    console.error("paystack init failed:", r && r.message);
    const dbg = context && context.deploy && context.deploy.context !== "production" ? { detail: r && r.message, keyPrefix: String(process.env.PAYSTACK_SECRET_KEY || "").slice(0, 8) } : {};
    return json(502, { error: "We couldn't start the payment. Please try again.", ...dbg });
  }
  return json(200, { ok: true, url: r.data.authorization_url, reference: r.data.reference });
};

export const config = { path: "/api/pay/init" };
