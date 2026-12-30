export const dynamic = "force-dynamic";
/** Lets Android open ad links in the app. Needs ANDROID_CERT_SHA256: one or more fingerprints, separated by commas. */
export function GET() {
  const prints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!prints.length) return new Response(null, { status: 404 });
  return Response.json([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: process.env.APP_ID || "es.rodavo.app", sha256_cert_fingerprints: prints } }]);
}
