import type { NextRequest } from "next/server";
import { countListings } from "@/lib/listings";
import { pathToFilters } from "@/lib/search";
export async function GET(req: NextRequest) {
  const f = pathToFilters((req.nextUrl.searchParams.get("p") || "").slice(0, 1000));
  if (!f) return Response.json({ error: "bad_path" }, { status: 400 });
  return Response.json({ n: await countListings(f) }, { headers: { "cache-control": "public, max-age=30" } });
}
