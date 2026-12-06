// Records why a Paystack kit checkout could not start (reason text only, no personal data).
import { misc } from "../lib/core.mjs";
export default async req => {
  const reason = (await req.text()).slice(0, 200);
  await misc().setJSON("kitfail_last", { reason, at: new Date().toISOString() });
  console.error("kit checkout fallback:", reason);
  return new Response("ok");
};
export const config = { path: "/api/pay/kit-fail" };
