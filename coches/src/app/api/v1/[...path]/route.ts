import { and, count, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import * as account from "@/actions/account";
import * as chat from "@/actions/chat";
import { toggleFavorite } from "@/actions/favorites";
import { countView, revealPhone } from "@/actions/listing-public";
import * as listings from "@/actions/listings";
import { sendAppeal, sendReport } from "@/actions/reports";
import { createSellerReview, replySellerReview } from "@/actions/reviews";
import * as searches from "@/actions/searches";
import type { ActionState } from "@/components/ui";
import { unreadCount } from "@/components/header";
import { isLegalSlug, legalDoc } from "@/content/legal";
import { getGuide, listGuides } from "@/components/content/guides-data";
import { isCategory } from "@/data/catalog";
import { getLocale } from "@/i18n/server";
import { TERMS_VERSION, isDemo } from "@/lib/brand";
import { card, full } from "@/lib/api-dto";
import { getConversation, inbox, markRead, thread, twoWay } from "@/lib/chat-core";
import { createDraft, adLimit, adsUsed, mine, OWNER_DELETED } from "@/lib/listing-core";
import { canRenew, effectiveStatus, FIELDS } from "@/lib/listing-rules";
import { pickAd } from "@/lib/ads";
import { forgetPhone, rememberPhone } from "@/lib/push";
import { appealDeadline } from "@/lib/moderation";
import { exportUser } from "@/lib/account-core";
import { countListings, estimate, getListing, hydrate, isLive, LISTING_DAYS, searchListings } from "@/lib/listings";
import { RETENTION } from "@/lib/jobs";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { scamRisks } from "@/lib/scam";
import { pathToFilters } from "@/lib/search";
import { currentUser, myDealer } from "@/lib/session";
import { transferCost } from "@/lib/transfer";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ path: string[] }> };
const L = schema.listings;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const err = (code: string, status: number) => json({ error: code }, status);
const idOf = (s?: string) => (s && /^\d{1,9}$/.test(s) ? Number(s) : 0);

const adFor = async (...a: Parameters<typeof pickAd>) => { const x = await pickAd(...a); return x && { id: x.id, title: x.title, body: x.body, cta: x.cta, image: x.imageKey, advertiser: x.advertiser, payer: x.payer, province: x.province, make: x.make }; };
/** Reads for the phone app. Private ones answer 401 without a session. */
export async function GET(req: Request, ctx: Ctx) {
  const [a, b] = (await ctx.params).path, q = new URL(req.url).searchParams, u = await currentUser(), l = await getLocale();
  const live = and(eq(L.status, "active"), gt(L.expiresAt, new Date()));
  switch (a) {
    case "home": {
      const n = sql<number>`count(*)::int`;
      const [prov, [{ total }], latest, home] = await Promise.all([
        db.select({ p: L.province, n }).from(L).where(and(live, eq(L.category, "coches"))).groupBy(L.province).orderBy(desc(n)).limit(5),
        db.select({ total: n }).from(L).where(live),
        db.select().from(L).where(live).orderBy(sql`${L.publishedAt} desc nulls last`, desc(L.id)).limit(12).then(hydrate),
        db.select().from(L).where(and(live, isNotNull(L.homeUntil), gt(L.homeUntil, new Date()))).orderBy(sql`random()`).limit(6).then(hydrate),
      ]);
      return json({ provinces: prov, total, latest: latest.map(card), featured: home.map(card), ad: await adFor("home"), demo: isDemo() });
    }
    case "search": {
      const f = pathToFilters((q.get("p") ?? "").slice(0, 1000));
      if (!f) return err("bad_path", 400);
      if (q.get("count")) return json({ total: await countListings(f) });
      const r = await searchListings(f);
      return json({ items: r.items.map(card), total: r.total, pages: r.pages, ad: f.page === 1 ? await adFor("results", f) : null });
    }
    case "listing": {
      const x = await getListing(idOf(b)), own = !!u && x?.sellerId === u.id;
      if (!x || !(isLive(x) || x.status === "sold" || own)) return err("notFound", 404);
      const R = schema.sellerReviews;
      const [history, [rev], reviews, seller, dealer, rel] = await Promise.all([
        db.select({ price: schema.priceHistory.price, at: schema.priceHistory.createdAt }).from(schema.priceHistory).where(eq(schema.priceHistory.listingId, x.id)).orderBy(schema.priceHistory.createdAt).limit(30),
        db.select({ n: sql<number>`count(*)::int`, avg: sql<number>`coalesce(avg(${R.rating}), 0)::float` }).from(R).where(and(eq(R.sellerId, x.sellerId), isNull(R.hiddenAt))),
        db.select({ id: R.id, rating: R.rating, body: R.body, reply: R.reply, at: R.createdAt }).from(R).where(and(eq(R.sellerId, x.sellerId), isNull(R.hiddenAt))).orderBy(desc(R.id)).limit(10),
        db.query.user.findFirst({ where: eq(schema.user.id, x.sellerId), columns: { name: true, createdAt: true } }),
        x.dealerId ? db.query.dealers.findFirst({ where: eq(schema.dealers.id, x.dealerId) }) : null,
        db.select().from(L).where(and(live, eq(L.category, x.category), ne(L.id, x.id), or(eq(L.model, x.model), eq(L.body, x.body)))).orderBy(sql`(${L.model} = ${x.model} and ${L.make} = ${x.make}) desc`, sql`abs(${L.price} - ${x.price})`).limit(8).then(hydrate),
      ]);
      const verified = dealer?.status === "verified";
      return json({
        listing: full(x), mine: own, history, related: rel.map(card), ad: isLive(x) && !own ? await adFor("listing", x) : null, reviews,
        seller: { name: dealer?.name ?? seller?.name.split(" ")[0] ?? "", since: seller?.createdAt, reviews: rev.n, rating: rev.avg, pro: !!x.dealerId, verified,
          // Trader identity must be shown to buyers (DSA art. 30)
          trader: verified ? { legalName: dealer.legalName, nif: dealer.nif, registry: dealer.registry, address: `${dealer.address}, ${dealer.postalCode} ${dealer.city}`, email: dealer.email, phone: dealer.phone, hours: dealer.hours, description: dealer.description } : null },
      });
    }
    case "legal": return b && isLegalSlug(b) ? json(legalDoc(b, l, { listingDays: LISTING_DAYS, keep: RETENTION, google: !!process.env.GOOGLE_CLIENT_ID })) : err("notFound", 404);
    case "guides": {
      if (b) { const g = await getGuide(b); return g ? json({ title: g.a.title, body: g.a.body, updatedAt: g.a.updatedAt }) : err("notFound", 404); }
      return json({ items: (await listGuides(l)).map(({ slug, title, excerpt, topic }) => ({ slug, title, excerpt, topic })) });
    }
    case "valuation": {
      const c = q.get("category") ?? "", year = idOf(q.get("year") ?? ""), km = Number(q.get("km"));
      if (!isCategory(c) || !q.get("make") || !q.get("model") || !year || !Number.isInteger(km) || km < 0) return err("invalid", 400);
      if (!(await rateLimit(`valuation:${u?.id ?? (await clientIp())}`, u ? 120 : 1000, 3600))) return err("tooMany", 429);
      return json({ result: await estimate({ category: c, make: q.get("make")!, model: q.get("model")!, year, km, fuel: q.get("fuel") || undefined }) });
    }
    case "transfer": return json({ result: transferCost({ province: q.get("province") ?? "", price: Number(q.get("price")) || 0, year: Number(q.get("year")) || 0, fuel: q.get("fuel") || undefined, cc: Number(q.get("cc")) || null, cvf: Number(q.get("cvf")) || null, seller: q.get("seller") === "profesional" ? "profesional" : "particular" }) });
  }
  if (!u) return err("login", 401);
  switch (a) {
    case "me": {
      const [unread, dealer, favs, [{ n }]] = await Promise.all([unreadCount(u.id), myDealer(u.id), db.select({ id: schema.favorites.listingId }).from(schema.favorites).where(eq(schema.favorites.userId, u.id)), db.select({ n: count() }).from(schema.notifications).where(and(eq(schema.notifications.userId, u.id), isNull(schema.notifications.readAt)))]);
      return json({ name: u.name, email: u.email, phone: u.phone, province: u.province, locale: u.locale, emailMessages: u.emailMessages, emailAlerts: u.emailAlerts, marketingOptIn: u.marketingOptIn, dealer: dealer && { name: dealer.name, status: dealer.status }, unread, notices: n, favorites: favs.map((f) => f.id), termsVersion: TERMS_VERSION });
    }
    case "mine": {
      const [rows, dealer, used] = await Promise.all([db.select().from(L).where(and(eq(L.sellerId, u.id), sql`not (${L.status} = 'removed' and coalesce(${L.statusReason}, '') = ${OWNER_DELETED})`)).orderBy(desc(L.updatedAt), desc(L.id)).limit(200).then(hydrate), myDealer(u.id), adsUsed(u.id)]);
      const ids = rows.map((r) => r.id), chats = ids.length ? await db.select({ id: schema.conversations.listingId, n: count() }).from(schema.conversations).where(inArray(schema.conversations.listingId, ids)).groupBy(schema.conversations.listingId) : [];
      return json({ used, limit: adLimit(dealer), items: rows.map((r) => ({ ...card(r), title: r.make ? card(r).title : "", status: effectiveStatus(r), reason: r.statusReason, views: r.views, phoneViews: r.phoneViews, chats: chats.find((c) => c.id === r.id)?.n ?? 0, expiresAt: r.expiresAt, canRenew: canRenew(r) })) });
    }
    case "edit": {
      const [r] = await db.select().from(L).where(mine(u.id, idOf(b)));
      if (!r || r.status === "removed") return err("notFound", 404);
      const photos = await db.select({ id: schema.photos.id, key: schema.photos.key }).from(schema.photos).where(eq(schema.photos.listingId, r.id)).orderBy(schema.photos.position, schema.photos.id);
      return json({ id: r.id, status: effectiveStatus(r), dealer: !!r.dealerId, report: r.reportStatus, reason: r.statusReason, photos, fields: Object.fromEntries(FIELDS.map((f) => [f, r[f]])) });
    }
    case "favorites": {
      const F = schema.favorites, rows = await db.select().from(F).where(eq(F.userId, u.id)).orderBy(desc(F.createdAt)).limit(200);
      const cars = rows.length ? await hydrate(await db.select().from(L).where(inArray(L.id, rows.map((r) => r.listingId)))) : [];
      return json({ items: rows.flatMap((r) => { const c = cars.find((x) => x.id === r.listingId); return c && (isLive(c) || c.status === "sold") ? [{ ...card(c), was: r.priceWhenSaved }] : []; }) });
    }
    case "searches": return json({ items: await db.select({ id: schema.savedSearches.id, name: schema.savedSearches.name, path: schema.savedSearches.path, alerts: schema.savedSearches.alerts }).from(schema.savedSearches).where(eq(schema.savedSearches.userId, u.id)).orderBy(desc(schema.savedSearches.createdAt)) });
    case "inbox": { const r = await inbox(u.id, 1, 100); return json({ items: r.items.map((c) => ({ id: c.id, name: c.name, unread: c.unread, last: c.last, photo: c.photo ?? null, title: [c.listing.modelName, c.listing.version].filter(Boolean).join(" "), make: c.listing.make })) }); }
    case "thread": {
      const c = await getConversation(u.id, idOf(b));
      if (!c) return err("notFound", 404);
      const other = c.buyerId === u.id ? c.sellerId : c.buyerId;
      const [x, t, person, dealer, review, both] = await Promise.all([getListing(c.listingId), thread(u.id, c.id, idOf(q.get("after") ?? "")), db.query.user.findFirst({ where: eq(schema.user.id, other), columns: { name: true } }), db.query.dealers.findFirst({ where: eq(schema.dealers.ownerId, other), columns: { name: true } }), db.query.sellerReviews.findFirst({ where: eq(schema.sellerReviews.conversationId, c.id) }), twoWay(c.id)]);
      await markRead(u.id, c);
      const buyer = c.buyerId === u.id;
      return json({ ...t, messages: t.messages.map((m) => ({ ...m, risks: m.mine ? [] : scamRisks(m.body) })), listing: x && card(x), buyer, name: (buyer && dealer?.name) || person?.name || "", blocked: c.blockedBy === u.id ? "me" : c.blockedBy ? "other" : null, canReview: buyer && both && !review, review: review && !review.hiddenAt ? { id: review.id, rating: review.rating, body: review.body, reply: review.reply } : null });
    }
    case "notifications": return json({ items: await db.select().from(schema.notifications).where(eq(schema.notifications.userId, u.id)).orderBy(desc(schema.notifications.createdAt)).limit(100).then((r) => r.map(({ id, kind, data, href, readAt, createdAt }) => ({ id, kind, data, href, read: !!readAt, at: createdAt }))) });
    case "decisions": return json({ items: (await db.select().from(schema.decisions).where(eq(schema.decisions.userId, u.id)).orderBy(desc(schema.decisions.createdAt)).limit(100)).map((d) => ({ id: d.id, targetType: d.targetType, targetId: d.targetId, action: d.action, ground: d.ground, facts: d.facts, automated: d.automated, appealStatus: d.appealStatus, appealResponse: d.appealResponse, at: d.createdAt, until: appealDeadline(d) })) });
    case "export": return (await rateLimit(`export:${u.id}`, 10, 3600)) ? json(await exportUser(u.id)) : err("tooMany", 429);
    case "market": {
      const year = idOf(q.get("year") ?? ""), km = Number(q.get("km")), c = q.get("category") ?? "";
      if (!isCategory(c) || !q.get("make") || !q.get("model") || !year || !Number.isInteger(km) || km < 0) return json({ result: null });
      return json({ result: await listings.marketFor({ category: c, make: q.get("make")!, model: q.get("model")!, year, km, fuel: q.get("fuel") || undefined, excludeId: idOf(q.get("exclude") ?? "") || undefined }) });
    }
  }
  return err("notFound", 404);
}

/** Writes: a fixed list of the same actions the site uses, so rules, limits and texts are shared. Body: JSON object. */
type Body = Record<string, unknown>;
const n = (v: unknown) => (typeof v === "number" ? v : NaN), s = (v: unknown) => (typeof v === "string" ? v : "");
const form = (b: Body) => { const f = new FormData(); for (const [k, v] of Object.entries(b)) { if (v === true) f.set(k, "1"); else if (typeof v === "string" || typeof v === "number") f.set(k, String(v)); } return f; };
const ACTIONS: Record<string, (b: Body) => Promise<unknown>> = {
  "favorite": (b) => toggleFavorite(n(b.id)), "view": (b) => countView(n(b.id)), "phone": (b) => revealPhone(n(b.id)),
  "chat.start": (b) => chat.startConversation(n(b.id), s(b.body), typeof b.offer === "number" ? b.offer : undefined), "chat.send": (b) => chat.sendMessage(n(b.id), s(b.body)), "chat.offer": (b) => chat.makeOffer(n(b.id), n(b.amount)),
  "chat.answer": (b) => chat.respondOffer(n(b.id), b.accept === true), "chat.block": (b) => chat.blockConversation(n(b.id), b.on === true), "review": (b) => createSellerReview(null, form(b)), "review.reply": (b) => replySellerReview(null, form(b)),
  "search.save": (b) => searches.saveSearch(s(b.path), s(b.name), b.alerts === true), "search.alerts": (b) => searches.setSearchAlerts(n(b.id), b.on === true), "search.delete": (b) => searches.deleteSearch(n(b.id)),
  "listing.save": (b) => listings.saveListing(n(b.id), (b.fields && typeof b.fields === "object" ? b.fields : {}) as Record<string, unknown>), "listing.submit": (b) => listings.submitListing(n(b.id)),
  "listing.move": (b) => listings.moveListing(n(b.id), s(b.move) as never), "listing.delete": (b) => listings.deleteListing(n(b.id)), "listing.create": async (b) => {
    const u = (await currentUser())!, c = s(b.category);
    if (!isCategory(c) || !(await rateLimit(`draft:${u.id}`, 40, 3600))) return { error: "invalid" };
    const [{ d }] = await db.select({ d: count() }).from(L).where(and(eq(L.sellerId, u.id), eq(L.status, "draft")));
    return d >= 50 ? { error: "drafts" } : { ok: true, data: { id: await createDraft(u.id, c) } };
  },
  "report": (b) => sendReport(null, form(b)), "appeal": (b) => sendAppeal(null, form(b)), "profile": (b) => account.saveProfile(null, form(b)), "password": (b) => account.changePassword(null, form(b)), "notifications.read": () => account.markNotifications(),
  "push.on": async (b) => rememberPhone((await currentUser())!.id, s(b.token)), "push.off": async (b) => forgetPhone((await currentUser())!.id, s(b.token)),
  "account.delete": (b) => account.deleteAccount(null, form(b)),
};
const PUBLIC = new Set(["view", "phone", "report"]);
export async function POST(req: Request, ctx: Ctx) {
  // JSON only: another site cannot send it from a browser without a CORS preflight, which this API never allows
  if (!req.headers.get("content-type")?.startsWith("application/json")) return err("type", 415);
  const name = (await ctx.params).path.join("/"), act = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;
  if (!act) return err("notFound", 404);
  if (!PUBLIC.has(name) && !(await currentUser())) return err("login", 401);
  const b = await req.text().then((t) => (t.length > 40_000 ? null : JSON.parse(t || "{}"))).catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) return err("body", 400);
  try { return json((await act(b as Body)) as ActionState ?? { ok: true }); }
  catch (e) {
    // Site actions finish with a redirect; for the app that simply means success
    if (typeof (e as { digest?: unknown })?.digest === "string" && (e as { digest: string }).digest.startsWith("NEXT_REDIRECT")) return json({ ok: true });
    throw e;
  }
}
