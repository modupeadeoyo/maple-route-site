// Shared helpers for Maple Route buyer accounts (email login + AI marking credits).
import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

export const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const normEmail = e => String(e || "").trim().toLowerCase();
export const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200;
export const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
export const key = email => "b_" + sha(email).slice(0, 40);

export const buyers = () => getStore({ name: "mr-buyers", consistency: "strong" });
export const misc = () => getStore({ name: "mr-misc", consistency: "strong" });

export const YEAR = 365 * 24 * 3600 * 1000;

export async function getBuyer(email) {
  const b = await buyers().get(key(email), { type: "json" });
  if (!b) return null;
  // Two balances: "free" (included with a kit, capped per day, expires) and "paid" (bought, no caps, no expiry).
  if (b.free === undefined) { b.free = b.credits || 0; b.paid = b.paid || 0; b.freeExpires = b.expires; }
  if (b.freeExpires && Date.now() > b.freeExpires) b.free = 0;
  b.paid = b.paid || 0;
  b.credits = b.free + b.paid;
  return b;
}
export const saveBuyer = (email, b) => buyers().setJSON(key(email), b);

// Session token: base64url(email|expiry).signature, signed with SESSION_SECRET.
const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET missing");
  return s;
};
const b64 = s => Buffer.from(s).toString("base64url");
export function signToken(email, days = 30) {
  const body = b64(`${email}|${Date.now() + days * 864e5}`);
  const sig = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}
export function readToken(tok) {
  const [body, sig] = String(tok || "").split(".");
  if (!body || !sig) return null;
  const good = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const [email, exp] = Buffer.from(body, "base64url").toString().split("|");
  if (!email || Date.now() > Number(exp)) return null;
  return email;
}
export const bearer = req => (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");

// Simple counter in the misc store, used for rate limits.
export async function bump(k) {
  const s = misc(); const n = (Number(await s.get(k)) || 0) + 1; await s.set(k, String(n)); return n;
}
export const today = () => new Date().toISOString().slice(0, 10);

// Add bought (paid) markings once per payment reference. Returns the new balance or null if already done.
export async function creditPaid(email, markings, ref, note) {
  const m = misc(); const k = "pay_" + sha(ref);
  if (await m.get(k)) return null;
  const cur = (await getBuyer(email)) || { free: 0, paid: 0, purchases: [] };
  cur.paid = (cur.paid || 0) + markings;
  const save = { ...cur }; delete save.credits;
  save.purchases = [...(cur.purchases || []), { product: note || "AI markings", kind: "paid", add: markings, ref, at: new Date().toISOString() }].slice(-50);
  await saveBuyer(email, save);
  await m.set(k, "1");
  return { free: cur.free || 0, paid: cur.paid };
}

export const PRICE_NGN = () => Number(process.env.MARKING_PRICE_NGN || 150);
export const MIN_MARKINGS = () => Number(process.env.MIN_MARKINGS || 20);

export async function paystack(path, opts = {}) {
  const r = await fetch("https://api.paystack.co" + path, {
    ...opts, headers: { authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY, "content-type": "application/json", ...(opts.headers || {}) }
  });
  return r.json();
}

// Check a Paystack transaction and credit it if it is a genuine, fully paid marking purchase.
export async function settle(reference) {
  const v = await paystack("/transaction/verify/" + encodeURIComponent(reference));
  const d = v && v.data;
  if (!v || !v.status || !d) return { ok: false, error: "We couldn't confirm this payment yet." };
  if (d.status !== "success") return { ok: false, error: "This payment wasn't completed." };
  const md = d.metadata || {};
  const markings = Math.floor(Number(md.markings));
  const email = normEmail(md.mr_email || (d.customer && d.customer.email));
  if (!(markings > 0) || !validEmail(email)) return { ok: false, error: "This payment isn't linked to AI markings." };
  if (d.currency !== "NGN" || Number(d.amount) < markings * PRICE_NGN() * 100) return { ok: false, error: "The amount paid doesn't match. Please contact hello@themapleroute.com." };
  const res = await creditPaid(email, markings, "paystack:" + d.reference, `${markings} AI markings (Paystack)`);
  return { ok: true, email, markings, already: res === null, balance: res };
}
