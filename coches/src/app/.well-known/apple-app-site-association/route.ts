export const dynamic = "force-dynamic";
/** Lets iPhones open ad links in the app. Needs APPLE_TEAM_ID. */
export function GET() {
  const id = process.env.APPLE_TEAM_ID;
  if (!id) return new Response(null, { status: 404 });
  return Response.json({ applinks: { details: [{ appIDs: [`${id}.${process.env.APP_ID || "es.rodavo.app"}`], components: [{ "/": "/anuncio/*" }] }] } });
}
