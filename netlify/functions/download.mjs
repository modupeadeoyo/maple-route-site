// Serves a purchased kit PDF from a signed, expiring link.
import { readDownloadToken, readKit, FILES } from "../lib/kits.mjs";
export default async req => {
  const r = readDownloadToken(new URL(req.url).searchParams.get("t"));
  if (!r) return new Response("This download link has expired or isn't valid. Email hello@themapleroute.com and we'll send a fresh one.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
  const pdf = readKit(r.file);
  return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${FILES[r.file].filename}"`, "cache-control": "private, no-store" } });
};
export const config = { path: "/api/download" };
