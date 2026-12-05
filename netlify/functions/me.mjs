// Returns the signed-in buyer's remaining AI markings.
import { json, bearer, readToken, getBuyer } from "../lib/core.mjs";

export default async req => {
  const email = readToken(bearer(req));
  if (!email) return json(401, { error: "Please sign in again." });
  const b = await getBuyer(email);
  return json(200, { email, credits: b ? b.credits : 0, expires: b && b.expires ? new Date(b.expires).toISOString().slice(0, 10) : null });
};

export const config = { path: "/api/me" };
