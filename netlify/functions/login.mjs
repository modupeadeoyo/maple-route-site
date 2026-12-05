// Step 1 of buyer login: email a 6-digit code to a buyer's address.
// Env: SMTP_USER, SMTP_PASS (Zoho app password), MAIL_FROM (e.g. "Maple Route <hello@themapleroute.com>").
// Optional: SMTP_HOST (default smtp.zoho.com), SMTP_PORT (default 465).
import nodemailer from "nodemailer";
import crypto from "node:crypto";
import { json, normEmail, validEmail, getBuyer, misc, sha, bump, today } from "../lib/core.mjs";

export default async (req, context) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  let b; try { b = await req.json(); } catch { return json(400, { error: "Bad request." }); }
  const email = normEmail(b.email);
  if (!validEmail(email)) return json(400, { error: "Please enter a valid email address." });

  const ip = context.ip || "unknown";
  if (await bump(`lg_ip:${today()}:${ip}`) > 20) return json(429, { error: "Too many requests today. Please try again tomorrow." });
  if (await bump(`lg_em:${today()}:${sha(email)}`) > 5) return json(429, { error: "We've already sent several codes today. Please check your inbox and spam folder." });

  const buyer = await getBuyer(email);
  const same = { ok: true, message: "If this email bought a Maple Route kit, a 6-digit code is on its way. It's valid for 15 minutes." };
  if (!buyer) return json(200, same);

  const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
  await misc().setJSON("lc_" + sha(email), { h: sha(code + email), exp: Date.now() + 15 * 60 * 1000, tries: 0 });

  try {
    const t = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.zoho.com", port: Number(process.env.SMTP_PORT || 465), secure: true,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
    await t.sendMail({
      from: process.env.MAIL_FROM, to: email,
      subject: `Your Maple Route login code: ${code}`,
      text: `Your Maple Route login code is ${code}.\n\nEnter it on the practice studio page to use your AI markings. It's valid for 15 minutes.\n\nIf you didn't ask for this, you can ignore this email.\n\nMaple Route\nthemapleroute.com`
    });
  } catch (e) {
    const detail = (context.deploy && context.deploy.context !== "production")
      ? { detail: String(e && e.message || e).slice(0, 300), hasUser: !!process.env.SMTP_USER, hasPass: !!process.env.SMTP_PASS, from: process.env.MAIL_FROM || null } : {};
    return json(502, { error: "We couldn't send the email just now. Please try again in a few minutes.", ...detail });
  }
  return json(200, same);
};

export const config = { path: "/api/login" };
