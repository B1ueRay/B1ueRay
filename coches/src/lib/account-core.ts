import "server-only";
import { desc, eq, inArray, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { removeImage } from "./images";
import { dropFiles } from "./listing-core";

/** Erases a user. Orders stay without a name (accounting); ads paid by the user are stopped because nobody can manage them. */
export async function eraseUser(userId: string) {
  const files = await db.transaction(async (tx) => {
    const [u] = await tx.select().from(s.user).where(eq(s.user.id, userId)).for("update");
    if (!u) return null;
    const cars = await tx.select({ id: s.listings.id, report: s.listings.reportKey }).from(s.listings).where(eq(s.listings.sellerId, userId));
    const photos = cars.length ? await tx.select({ key: s.photos.key }).from(s.photos).where(inArray(s.photos.listingId, cars.map((c) => c.id))) : [];
    const [dealer] = await tx.select({ logo: s.dealers.logoKey }).from(s.dealers).where(eq(s.dealers.ownerId, userId));
    await tx.update(s.adCampaigns).set({ status: "ended", endsAt: new Date() }).where(eq(s.adCampaigns.ownerId, userId));
    await tx.delete(s.outbox).where(eq(s.outbox.to, u.email));
    await tx.delete(s.user).where(eq(s.user.id, userId));
    return { photos, reports: cars.map((c) => c.report).filter((x): x is string => !!x), logo: dealer?.logo };
  });
  if (!files) return;
  await dropFiles(files.photos);
  await Promise.allSettled([...files.reports.map((r) => dropFiles([], r)), ...(files.logo ? [removeImage(files.logo)] : [])]);
}

/** Everything we hold about the user, for access and portability requests (GDPR arts. 15 and 20). */
export async function exportUser(userId: string) {
  const [[u], accounts, sessions, dealer, listings, favorites, searches, notifications, conversations, written, received, models, orders, campaigns, reports, decisions, phones] = await Promise.all([
    db.select().from(s.user).where(eq(s.user.id, userId)),
    db.select({ provider: s.account.providerId, createdAt: s.account.createdAt }).from(s.account).where(eq(s.account.userId, userId)),
    db.select({ createdAt: s.session.createdAt, expiresAt: s.session.expiresAt, ipAddress: s.session.ipAddress, userAgent: s.session.userAgent }).from(s.session).where(eq(s.session.userId, userId)),
    db.select().from(s.dealers).where(eq(s.dealers.ownerId, userId)), db.select().from(s.listings).where(eq(s.listings.sellerId, userId)),
    db.select().from(s.favorites).where(eq(s.favorites.userId, userId)), db.select().from(s.savedSearches).where(eq(s.savedSearches.userId, userId)), db.select().from(s.notifications).where(eq(s.notifications.userId, userId)),
    db.select().from(s.conversations).where(or(eq(s.conversations.buyerId, userId), eq(s.conversations.sellerId, userId))).orderBy(desc(s.conversations.id)),
    db.select().from(s.sellerReviews).where(eq(s.sellerReviews.authorId, userId)), db.select().from(s.sellerReviews).where(eq(s.sellerReviews.sellerId, userId)),
    db.select().from(s.modelReviews).where(eq(s.modelReviews.authorId, userId)), db.select().from(s.orders).where(eq(s.orders.userId, userId)), db.select().from(s.adCampaigns).where(eq(s.adCampaigns.ownerId, userId)),
    db.select().from(s.reports).where(eq(s.reports.reporterId, userId)), db.select().from(s.decisions).where(eq(s.decisions.userId, userId)),
    db.select({ token: s.pushTokens.token, createdAt: s.pushTokens.createdAt }).from(s.pushTokens).where(eq(s.pushTokens.userId, userId)),
  ]);
  const ids = listings.map((l) => l.id), cIds = conversations.map((c) => c.id);
  const [photos, prices, messages] = await Promise.all([
    ids.length ? db.select().from(s.photos).where(inArray(s.photos.listingId, ids)) : [], ids.length ? db.select().from(s.priceHistory).where(inArray(s.priceHistory.listingId, ids)) : [],
    cIds.length ? db.select().from(s.messages).where(inArray(s.messages.conversationId, cIds)).orderBy(s.messages.id) : [],
  ]);
  // Other people's account ids are not this user's data
  const who = (id: string) => (id === userId ? "me" : "other");
  return {
    exportedAt: new Date().toISOString(), profile: u, access: accounts, sessions, dealer: dealer[0] ?? null,
    listings: listings.map((l) => ({ ...l, photos: photos.filter((p) => p.listingId === l.id), prices: prices.filter((p) => p.listingId === l.id) })),
    favorites, savedSearches: searches, notifications, pushDevices: phones,
    conversations: conversations.map(({ buyerId, sellerId, blockedBy, ...c }) => ({ ...c, role: buyerId === userId ? "buyer" : "seller", blockedByMe: blockedBy === userId, messages: messages.filter((m) => m.conversationId === c.id).map(({ senderId, ...m }) => ({ ...m, from: who(senderId) })), sellerIsMe: sellerId === userId })),
    reviewsWritten: written.map(({ sellerId: _s, ...r }) => (void _s, r)), reviewsReceived: received.map(({ authorId: _a, ...r }) => (void _a, r)), modelReviews: models,
    orders, campaigns, reports, decisions: decisions.map(({ moderatorId: _m, ...d }) => (void _m, d)),
  };
}
