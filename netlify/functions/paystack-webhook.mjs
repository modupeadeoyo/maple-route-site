// Paystack webhook: a backup in case the buyer closes the page before returning to the site.
import crypto from "node:crypto";
import { settle } from "../lib/core.mjs";

export default async req => {
  if (req.method !== "POST") return new Response("ok");
  const raw = await req.text();
  const sig = req.headers.get("x-paystack-signature") || "";
  const good = crypto.createHmac("sha512", String(process.env.PAYSTACK_SECRET_KEY || "").trim()).update(raw).digest("hex");
  if (!process.env.PAYSTACK_SECRET_KEY || sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return new Response("bad signature", { status: 401 });
  let ev; try { ev = JSON.parse(raw); } catch { return new Response("bad body", { status: 400 }); }
  if (ev.event === "charge.success" && ev.data && ev.data.reference) {
    try { await settle(ev.data.reference); } catch (e) { console.error("webhook settle failed", e && e.message); }
  }
  return new Response("ok");
};

export const config = { path: "/api/paystack-webhook" };
