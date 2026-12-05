// Step 2 of buyer login: check the emailed code and return a 30-day session token.
import { json, normEmail, misc, sha, signToken, getBuyer } from "../lib/core.mjs";

export default async req => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  let b; try { b = await req.json(); } catch { return json(400, { error: "Bad request." }); }
  const email = normEmail(b.email); const code = String(b.code || "").replace(/\D/g, "");
  const s = misc(); const k = "lc_" + sha(email);
  const rec = await s.get(k, { type: "json" });
  if (!rec || Date.now() > rec.exp) return json(400, { error: "This code has expired. Ask for a new one." });
  if (rec.tries >= 5) { await s.delete(k); return json(400, { error: "Too many attempts. Ask for a new code." }); }
  if (sha(code + email) !== rec.h) { rec.tries++; await s.setJSON(k, rec); return json(400, { error: "That code isn't right. Check the latest email from us." }); }
  await s.delete(k);
  const buyer = await getBuyer(email);
  return json(200, { ok: true, token: signToken(email), email, credits: buyer ? buyer.credits : 0 });
};

export const config = { path: "/api/verify" };
