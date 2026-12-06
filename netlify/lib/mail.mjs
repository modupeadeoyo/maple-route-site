// Sends email through the Maple Route Zoho mailbox.
import nodemailer from "nodemailer";
export async function sendMail({ to, subject, text, html }) {
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.zoho.com", port: Number(process.env.SMTP_PORT || 465), secure: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
  await t.sendMail({ from: process.env.MAIL_FROM, to, subject, text, html });
}
export const shell = inner => {
  const M = "#7A1F1F", GREY = "#6B6662";
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#F6EEEA">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6EEEA;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:8px;border-top:6px solid ${M}">
<tr><td style="padding:28px 32px 8px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:800;letter-spacing:2px;color:${M}">MAPLE ROUTE</td></tr>
${inner}
<tr><td style="padding:16px 32px 24px;border-top:1px solid #EEE4DF;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${GREY}"><a href="https://themapleroute.com/practice-checker/" style="color:${M};font-weight:700;text-decoration:none">Open the practice studio</a> &nbsp;·&nbsp; <a href="https://themapleroute.com" style="color:${GREY};text-decoration:none">themapleroute.com</a><br>Maple Route · TCF Canada preparation · hello@themapleroute.com</td></tr>
</table></td></tr></table></body></html>`;
};
