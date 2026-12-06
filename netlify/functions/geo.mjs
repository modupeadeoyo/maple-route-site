// Tells the page which country the visitor is in, so it can pick the right checkout.
export default async (req, context) => new Response(JSON.stringify({ country: (context.geo && context.geo.country && context.geo.country.code) || "" }), {
  headers: { "content-type": "application/json", "cache-control": "no-store" }
});
export const config = { path: "/api/geo" };
