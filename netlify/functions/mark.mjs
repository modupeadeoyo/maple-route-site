// AI marking for Maple Route buyers. Buyers sign in by email (see login.mjs / verify.mjs) and spend credits.
// Env: ANTHROPIC_API_KEY, SESSION_SECRET. Optional: MODEL (default claude-sonnet-5-5),
// DAILY_CAP (free markings across all users, default 300), PER_BUYER_DAY (free markings per buyer, default 20).
// Paid markings have no daily or site-wide cap.
import { getStore } from "@netlify/blobs";
import { bearer, readToken, getBuyer, saveBuyer, sha } from "../lib/core.mjs";

const LIMITS = { "1": [60, 120], "2": [120, 150], "3": [120, 180] };
const SYSTEM = `You are an experienced TCF Canada writing examiner and French tutor. You mark one practice text written by an English-speaking candidate preparing for the TCF Canada (Expression écrite).
Mark against the four criteria examiners use, each scored 0-5:
1. Task: does the text do exactly what the task asks (purpose, addressee, register, every point requested; for Task 3, a fair summary of BOTH documents before the opinion)?
2. Organisation: clear structure, paragraphs, logical links, connectors used correctly.
3. Vocabulary: range and precision for the topic, no repetition, correct word choice.
4. Grammar and spelling: accuracy (agreements, tenses, elisions, prepositions, accents) and range (complex sentences, subjunctive, conditional, relative clauses).
Rules: count words the TCF way (any group of characters between two spaces; the title counts). If the count is outside the limit, say the task risks being marked as not done and cap the total at 8/20. Be honest and specific, never flattering. Score each criterion strictly against the TCF Canada scale, where 10/20 overall is the threshold for NCLC 7 (B2) and 16/20 is NCLC 10 (C1). Corrections: quote the exact wrong phrase, give the corrected French and a short reason in English. Keep fixed-frame phrases the candidate uses if they are correct; only correct real errors.
Reply with JSON only, no markdown, in this shape:
{"word_count":n,"within_limit":true|false,"scores":{"task":n,"organisation":n,"vocabulary":n,"grammar":n},"total":n,"band":"B2","nclc":"7-8","summary":"2-3 sentences in English","strengths":["..."],"corrections":[{"original":"...","corrected":"...","why":"..."}],"priorities":["top 3 things to fix next time"],"improved_version":"the candidate's text, corrected and lightly upgraded, same length and structure"}`;

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export default async (req, context) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  let b; try { b = await req.json(); } catch { return json(400, { error: "Bad request." }); }
  const email = readToken(bearer(req));
  if (!email) return json(401, { error: "Please sign in with the email you used to buy your kit.", signin: true });
  const buyer = await getBuyer(email);
  if (!buyer || !(buyer.credits > 0)) return json(402, { error: "You have no AI markings left. Top up to keep going.", topup: true });
  const task = String(b.task || "").charAt(0); const text = String(b.text || ""); const prompt = String(b.prompt || "");
  if (!LIMITS[task]) return json(400, { error: "Choose a task." });
  if (text.trim().split(/\s+/).length < 20) return json(400, { error: "Write at least 20 words before asking for AI marking." });
  if (text.length > 4000 || prompt.length > 4000) return json(400, { error: "Text too long." });

  const day = new Date().toISOString().slice(0, 10);
  const store = getStore("mark-usage");
  const get = async k => Number(await store.get(k)) || 0;
  const mk = `buyer:${day}:${sha(email).slice(0, 24)}`;
  const [all, mine] = [await get(`all:${day}`), await get(mk)];
  // Use included (free) markings first, within the daily caps; otherwise fall back to paid markings with no cap.
  const freeOk = buyer.free > 0 && all < Number(process.env.DAILY_CAP || 300) && mine < Number(process.env.PER_BUYER_DAY || 20);
  const useFree = freeOk;
  if (!useFree && !(buyer.paid > 0)) {
    if (buyer.free > 0) return json(429, { error: "You've used today's included AI markings. They refresh tomorrow, or top up to keep going now with no daily limit.", topup: true });
    return json(402, { error: "You have no AI markings left. Top up to keep going.", topup: true });
  }

  const [mn, mx] = LIMITS[task];
  const user = `Task ${task} (limit ${mn} to ${mx} words).\n\nTHE EXAM TASK:\n${prompt || "(not provided: judge the text on its own)"}\n\nTHE CANDIDATE'S TEXT:\n${text}`;
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.MODEL || "claude-sonnet-5-5", max_tokens: 2000, system: SYSTEM, messages: [{ role: "user", content: user }] })
  });
  if (!r.ok) return json(502, { error: "The marking service is busy. Please try again in a minute." });
  const data = await r.json();
  const raw = (data.content || []).map(c => c.text || "").join("");
  let result; try { result = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { return json(502, { error: "The marking came back incomplete. Please try again." }); }
  // Level comes from the total, using the official TCF Canada tables (IRCC for NCLC, MIFI for CEFR), so the label always matches the score.
  const sc = result.scores || {}; let total = ["task","organisation","vocabulary","grammar"].reduce((t,k)=>t+Math.max(0,Math.min(5,Number(sc[k])||0)),0);
  if (result.within_limit === false) total = Math.min(total, 8);
  result.total = total;
  result.nclc = total>=16?"10":total>=14?"9":total>=12?"8":total>=10?"7":total>=7?"6":total>=6?"5":total>=4?"4":"below 4";
  result.band = total>=18?"C2":total>=14?"C1":total>=10?"B2":total>=6?"B1":total>=2?"A2":"A1";
  const fresh = (await getBuyer(email)) || buyer;
  if (useFree) { await store.set(`all:${day}`, String(all + 1)); await store.set(mk, String(mine + 1)); fresh.free = Math.max(0, fresh.free - 1); }
  else fresh.paid = Math.max(0, fresh.paid - 1);
  const save = { ...fresh }; delete save.credits; await saveBuyer(email, save);
  result.credits_left = fresh.free + fresh.paid;
  return json(200, result);
};

export const config = { path: "/api/mark" };
