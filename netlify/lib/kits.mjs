// Kit catalogue, encrypted file access and signed download links.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const PRODUCTS = {
  writing: { name: "TCF Canada Writing Kit", ngn: 29900, files: ["writing"], markings: 50 },
  speaking: { name: "TCF Canada Speaking Kit", ngn: 29900, files: ["speaking"], markings: 50 },
  bundle: { name: "TCF Canada Writing + Speaking Kits", ngn: 49900, files: ["writing", "speaking"], markings: 50 }
};
export const FILES = {
  writing: { title: "Writing Kit (PDF)", filename: "Maple_Route_TCF_Canada_Writing_Kit.pdf" },
  speaking: { title: "Speaking Kit (PDF)", filename: "Maple_Route_TCF_Canada_Speaking_Kit.pdf" }
};

const sec = () => process.env.SESSION_SECRET;
export function downloadToken(file, email, days = 30) {
  const body = Buffer.from(`${file}|${email}|${Date.now() + days * 864e5}`).toString("base64url");
  return body + "." + crypto.createHmac("sha256", sec()).update("dl:" + body).digest("base64url");
}
export function readDownloadToken(t) {
  const [body, sig] = String(t || "").split(".");
  if (!body || !sig) return null;
  const good = crypto.createHmac("sha256", sec()).update("dl:" + body).digest("base64url");
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const [file, email, exp] = Buffer.from(body, "base64url").toString().split("|");
  if (!FILES[file] || Date.now() > Number(exp)) return null;
  return { file, email };
}
export function readKit(file) {
  const candidates = [path.join(process.cwd(), "kits", file + ".enc"), path.resolve("kits", file + ".enc"), "/var/task/kits/" + file + ".enc"];
  const p = candidates.find(c => { try { return fs.existsSync(c); } catch { return false; } });
  if (!p) throw new Error("kit file missing");
  const buf = fs.readFileSync(p);
  const key = Buffer.from(process.env.KIT_KEY || "", "base64");
  const iv = buf.subarray(0, 12), tag = buf.subarray(buf.length - 16), ct = buf.subarray(12, buf.length - 16);
  const d = crypto.createDecipheriv("aes-256-gcm", key, iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}
export const downloadsFor = (product, email, origin) =>
  PRODUCTS[product].files.map(f => ({ title: FILES[f].title, url: `${origin}/api/download?t=${downloadToken(f, email)}` }));

// Launch bonus: kits bought before 21 Dec 2026 (Lagos time) include 100 AI markings instead of 50.
export const BONUS_END = Date.parse("2026-12-21T00:00:00+01:00");
export function includedMarkings(now = Date.now()) { return now < BONUS_END ? 100 : 50; }
