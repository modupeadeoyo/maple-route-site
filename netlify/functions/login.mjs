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
      text: `Your Maple Route login code is ${code}.\n\nEnter it on the practice studio page to use your AI markings. It's valid for 15 minutes.\n\nIf you didn't ask for this, you can ignore this email.\n\nMaple Route\nthemapleroute.com`,
      html: emailHtml(code)
    });
  } catch (e) {
    console.error("login email failed:", String(e && e.message || e).slice(0, 300));
    return json(502, { error: "We couldn't send the email just now. Please try again in a few minutes." });
  }
  return json(200, same);
};

function emailHtml(code) {
  const M = "#7A1F1F", INK = "#1D1B1A", GREY = "#6B6662";
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#F6EEEA">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6EEEA;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:8px;border-top:6px solid ${M}">
<tr><td style="padding:28px 32px 8px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:800;letter-spacing:2px;color:${M}">MAPLE ROUTE</td></tr>
<tr><td style="padding:8px 32px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:${INK}">Here is your login code for AI marking:</td></tr>
<tr><td style="padding:18px 32px"><div style="font-family:Arial,Helvetica,sans-serif;font-size:34px;font-weight:700;letter-spacing:8px;color:${M};background:#F6EEEA;border-radius:6px;padding:14px 0;text-align:center">${code}</div></td></tr>
<tr><td style="padding:0 32px 24px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:${INK}">Enter it on the practice studio page. It's valid for 15 minutes.<br><br><span style="color:${GREY}">If you didn't ask for this code, you can ignore this email.</span></td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #EEE4DF;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${GREY}"><a href="https://themapleroute.com/practice-checker/" style="color:${M};font-weight:700;text-decoration:none">Open the practice studio</a> &nbsp;·&nbsp; <a href="https://themapleroute.com" style="color:${GREY};text-decoration:none">themapleroute.com</a><br>Maple Route · TCF Canada preparation · hello@themapleroute.com</td></tr>
</table></td></tr></table></body></html>`;
}

export const config = { path: "/api/login" };
