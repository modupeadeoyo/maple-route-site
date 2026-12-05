// Returns the signed-in buyer's remaining AI markings.
import { json, bearer, readToken, getBuyer } from "../lib/core.mjs";

export default async req => {
  const email = readToken(bearer(req));
  if (!email) return json(401, { error: "Please sign in again." });
  const b = await getBuyer(email);
  return json(200, { email, credits: b ? b.credits : 0, free: b ? b.free : 0, paid: b ? b.paid : 0, freeExpires: b && b.freeExpires ? new Date(b.freeExpires).toISOString().slice(0, 10) : null });
};

export const config = { path: "/api/me" };
