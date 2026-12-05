// Called by the Zapier "Selar new sale" automation. Adds AI marking credits to the buyer's email.
// Env: SALE_SECRET (shared with the Zapier code step). Optional CREDIT_MAP as JSON, e.g.
// {"marking pack 150":150,"marking pack 50":50,"kit":50}. Keys are matched against the product name
// (case-insensitive, first match wins, so list the most specific keys first).
import { json, normEmail, validEmail, getBuyer, saveBuyer, misc, sha, YEAR } from "../lib/core.mjs";

const DEFAULT_MAP = { "150 ai markings": 150, "50 ai markings": 50, "bundle": 50, "writing kit": 50, "speaking kit": 50 };

export default async req => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const s = process.env.SALE_SECRET;
  if (!s || req.headers.get("x-mr-secret") !== s) return json(401, { error: "Unauthorised." });
  let b; try { b = await req.json(); } catch { return json(400, { error: "Bad request." }); }
  const email = normEmail(b.email); const product = String(b.product || "").toLowerCase();
  if (!validEmail(email)) return json(400, { error: "No valid buyer email." });

  let map = DEFAULT_MAP; try { if (process.env.CREDIT_MAP) map = JSON.parse(process.env.CREDIT_MAP); } catch {}
  const hit = Object.keys(map).find(k => product.includes(k.toLowerCase()));
  if (!hit) return json(200, { ok: true, credited: 0, note: "Product does not carry AI markings." });
  const add = Number(map[hit]) || 0;

  // Idempotency: the same order is only credited once, even if Zapier retries.
  const ref = "order_" + sha(String(b.order || "") + "|" + email + "|" + product);
  const m = misc();
  if (b.order && await m.get(ref)) return json(200, { ok: true, credited: 0, note: "Already credited." });

  const cur = (await getBuyer(email)) || { credits: 0, purchases: [] };
  cur.credits = (cur.credits || 0) + add;
  cur.expires = Date.now() + YEAR;
  cur.purchases = [...(cur.purchases || []), { product: b.product || "", add, at: new Date().toISOString() }].slice(-50);
  await saveBuyer(email, cur);
  if (b.order) await m.set(ref, "1");
  return json(200, { ok: true, credited: add, balance: cur.credits });
};

export const config = { path: "/api/sale" };
