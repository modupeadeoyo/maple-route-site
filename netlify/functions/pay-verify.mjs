// Called when the buyer returns from Paystack: confirms the payment and adds the markings.
import { json, settle } from "../lib/core.mjs";

export default async req => {
  const ref = new URL(req.url).searchParams.get("reference") || "";
  if (!/^[A-Za-z0-9._=-]{6,100}$/.test(ref)) return json(400, { error: "Missing payment reference." });
  const r = await settle(ref, new URL(req.url).origin);
  return json(r.ok ? 200 : 400, r);
};

export const config = { path: "/api/pay/verify" };
