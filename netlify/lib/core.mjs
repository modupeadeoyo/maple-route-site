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
    ...opts, headers: { authorization: "Bearer " + String(process.env.PAYSTACK_SECRET_KEY || "").trim(), "content-type": "application/json", ...(opts.headers || {}) }
  });
  return r.json();
}

// Check a Paystack transaction and fulfil it: kits (download + included markings) or bought markings.
export async function settle(reference, origin = "https://themapleroute.com") {
  const v = await paystack("/transaction/verify/" + encodeURIComponent(reference));
  const d = v && v.data;
  if (!v || !v.status || !d) return { ok: false, error: "We couldn't confirm this payment yet." };
  if (d.status !== "success") return { ok: false, error: "This payment wasn't completed." };
  const md = d.metadata || {};
  const email = normEmail(md.mr_email || (d.customer && d.customer.email));
  if (!validEmail(email)) return { ok: false, error: "This payment has no email attached. Please contact hello@themapleroute.com." };
  if (md.kind === "kit") return settleKit(d, md, email, origin);
  const markings = Math.floor(Number(md.markings));
  if (!(markings > 0)) return { ok: false, error: "This payment isn't linked to AI markings." };
  if (d.currency !== "NGN" || Number(d.amount) < markings * PRICE_NGN() * 100) return { ok: false, error: "The amount paid doesn't match. Please contact hello@themapleroute.com." };
  const res = await creditPaid(email, markings, "paystack:" + d.reference, `${markings} AI markings (Paystack)`);
  return { ok: true, email, markings, already: res === null, balance: res };
}

async function settleKit(d, md, email, origin) {
  const { PRODUCTS, downloadsFor, includedMarkings } = await import("./kits.mjs");
  const p = PRODUCTS[md.product];
  if (!p) return { ok: false, error: "Unknown kit." };
  if (d.currency !== "NGN" || Number(d.amount) < p.ngn * 100) return { ok: false, error: "The amount paid doesn't match. Please contact hello@themapleroute.com." };
  const downloads = downloadsFor(md.product, email, origin);
  const m = misc(); const k = "kit_" + sha("paystack:" + d.reference);
  let first = false;
  if (!(await m.get(k))) {
    first = true;
    const cur = (await getBuyer(email)) || { free: 0, paid: 0, purchases: [] };
    cur.free = (cur.free || 0) + includedMarkings(); cur.freeExpires = Date.now() + YEAR;
    const save = { ...cur }; delete save.credits; delete save.expires;
    save.purchases = [...(cur.purchases || []), { product: p.name, kind: "free", add: includedMarkings(), ref: "paystack:" + d.reference, at: new Date().toISOString() }].slice(-50);
    await saveBuyer(email, save);
    await m.set(k, "1");
    try { await sendKitEmail(email, p, downloads); } catch (e) { console.error("kit email failed", e && e.message); }
  }
  return { ok: true, kind: "kit", email, product: p.name, markings: includedMarkings(), downloads, token: signToken(email), first };
}

async function sendKitEmail(email, p, downloads) {
  const { sendMail, shell } = await import("./mail.mjs");
  const { includedMarkings } = await import("./kits.mjs");
  const M = "#7A1F1F", INK = "#1D1B1A";
  const btns = downloads.map(x => `<tr><td style="padding:6px 32px"><a href="${x.url}" style="display:block;text-align:center;background:${M};color:#fff;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;text-decoration:none;border-radius:6px;padding:13px 0">Download the ${x.title}</a></td></tr>`).join("");
  const html = shell(`<tr><td style="padding:8px 32px 6px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:${INK}">Thank you for buying the ${p.name}. Your download is ready:</td></tr>${btns}
<tr><td style="padding:14px 32px 24px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:${INK}">Your kit also includes <b>${includedMarkings()} AI markings</b>. On the practice studio page, choose <b>Email me a code</b> and sign in with this email address.<br><br>The download links work for 30 days. Save the PDFs somewhere safe. If a link expires, reply to this email and we'll send a new one.</td></tr>`);
  const text = `Thank you for buying the ${p.name}.\n\n` + downloads.map(x => `${x.title}: ${x.url}`).join("\n") + `\n\nYour kit includes ${includedMarkings()} AI markings. Sign in at https://themapleroute.com/practice-checker/ with this email.\n\nLinks work for 30 days.\n\nMaple Route`;
  await sendMail({ to: email, subject: "Your Maple Route download is ready", text, html });
}
