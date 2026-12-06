// Starts a Paystack payment for a kit. No sign-in needed: the buyer gives their email.
import { json, normEmail, validEmail, paystack, bump, today, sha } from "../lib/core.mjs";
import { PRODUCTS } from "../lib/kits.mjs";
export default async (req, context) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  let b; try { b = await req.json(); } catch { return json(400, { error: "Bad request." }); }
  const product = String(b.product || ""); const email = normEmail(b.email);
  if (!PRODUCTS[product]) return json(400, { error: "Unknown kit." });
  const cc = context.geo && context.geo.country && context.geo.country.code;
  if (cc && cc !== "NG") return json(403, { error: "Please use the card checkout for your country.", selar: true });
  if (!validEmail(email)) return json(400, { error: "Please enter a valid email address. Your download link goes there." });
  if (await bump(`kit_ip:${today()}:${context.ip || "x"}`) > 30) return json(429, { error: "Too many attempts today. Please try again tomorrow." });
  if (!process.env.PAYSTACK_SECRET_KEY) return json(503, { error: "Payments aren't available yet." });
  const origin = new URL(req.url).origin; const p = PRODUCTS[product];
  const r = await paystack("/transaction/initialize", { method: "POST", body: JSON.stringify({
    email, amount: p.ngn * 100, currency: "NGN", callback_url: origin + "/order/?paid=1",
    metadata: { kind: "kit", product, mr_email: email, custom_fields: [{ display_name: "Product", variable_name: "product", value: p.name }] }
  }) });
  if (!r || !r.status) { console.error("kit init failed:", r && r.message); return json(502, { error: "We couldn't start the payment. Please try again.", reason: (r && r.message) || "" }); }
  return json(200, { ok: true, url: r.data.authorization_url });
};
export const config = { path: "/api/pay/kit" };
