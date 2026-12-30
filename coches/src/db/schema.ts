import {
  boolean, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex,
} from "drizzle-orm/pg-core";

const ts = (n: string) => timestamp(n, { withTimezone: true });
const created = () => ts("created_at").notNull().defaultNow();

/* ---------- Auth (better-auth tables) ---------- */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: created(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  role: text("role").notNull().default("user"), // user | moderator | admin
  locale: text("locale").notNull().default("es"),
  phone: text("phone"),
  province: text("province"),
  blockedAt: ts("blocked_at"),
  blockedReason: text("blocked_reason"),
  termsVersion: text("terms_version"),
  termsAcceptedAt: ts("terms_accepted_at"),
  marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
  emailMessages: boolean("email_messages").notNull().default(true),
  emailAlerts: boolean("email_alerts").notNull().default(true),
});
export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: ts("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: created(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user_idx").on(t.userId)]);
export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: created(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user_idx").on(t.userId)]);
export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: created(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

/* ---------- Dealers ---------- */
export const dealers = pgTable("dealers", {
  id: serial("id").primaryKey(),
  ownerId: text("owner_id").notNull().unique().references(() => user.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  // Trader traceability (DSA art. 30)
  legalName: text("legal_name").notNull(),
  nif: text("nif").notNull(),
  registry: text("registry"),
  address: text("address").notNull(),
  postalCode: text("postal_code").notNull(),
  city: text("city").notNull(),
  province: text("province").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  website: text("website"),
  description: text("description").notNull().default(""),
  hours: text("hours"),
  logoKey: text("logo_key"),
  selfCertifiedAt: ts("self_certified_at"),
  status: text("status").notNull().default("pending"), // pending | verified | rejected | suspended
  statusReason: text("status_reason"),
  plan: text("plan").notNull().default("free"), // see src/lib/products.ts
  planUntil: ts("plan_until"),
  createdAt: created(),
}, (t) => [index("dealers_status_idx").on(t.status, t.province)]);

/* ---------- Listings ---------- */
export const listings = pgTable("listings", {
  id: serial("id").primaryKey(),
  sellerId: text("seller_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  dealerId: integer("dealer_id").references(() => dealers.id, { onDelete: "set null" }),
  status: text("status").notNull().default("draft"), // draft | pending | active | paused | sold | rejected | expired | removed
  statusReason: text("status_reason"),
  category: text("category").notNull().default("coches"),
  make: text("make").notNull(), // slug from src/data/catalog.ts
  model: text("model").notNull(), // slug
  modelName: text("model_name").notNull(), // display name (allows free text)
  version: text("version").notNull().default(""),
  condition: text("condition").notNull().default("used"), // used | km0 | new
  year: integer("year").notNull(),
  month: integer("month"),
  km: integer("km").notNull(),
  price: integer("price").notNull(), // EUR, final price, taxes included
  fuel: text("fuel").notNull(),
  transmission: text("transmission").notNull(),
  body: text("body").notNull(),
  drivetrain: text("drivetrain"),
  powerCv: integer("power_cv"),
  displacement: integer("displacement"),
  doors: integer("doors"),
  seats: integer("seats"),
  color: text("color"),
  badge: text("badge"), // DGT: 0 | ECO | C | B | none
  co2: integer("co2"),
  consumption: doublePrecision("consumption"),
  rangeKm: integer("range_km"),
  itvUntil: date("itv_until"),
  owners: integer("owners"),
  equipment: jsonb("equipment").$type<string[]>().notNull().default([]),
  description: text("description").notNull().default(""),
  serviceBook: boolean("service_book").notNull().default(false),
  accidentFree: boolean("accident_free").notNull().default(false),
  needsRepair: boolean("needs_repair").notNull().default(false),
  imported: boolean("imported").notNull().default(false),
  negotiable: boolean("negotiable").notNull().default(false),
  exchange: boolean("exchange").notNull().default(false),
  vatDeductible: boolean("vat_deductible").notNull().default(false),
  warrantyMonths: integer("warranty_months"),
  // Private: never rendered publicly
  vin: text("vin"),
  plate: text("plate"),
  reportDate: date("report_date"), // date of the DGT report reviewed by a moderator
  reportStatus: text("report_status").notNull().default("none"), // none | pending | verified | rejected
  reportKey: text("report_key"),
  province: text("province").notNull(),
  city: text("city").notNull().default(""),
  phone: text("phone"),
  showPhone: boolean("show_phone").notNull().default(true),
  searchText: text("search_text").notNull().default(""),
  marketPrice: integer("market_price"),
  marketSample: integer("market_sample"),
  deal: text("deal"), // great | good | fair | high | null when sample too small
  views: integer("views").notNull().default(0),
  phoneViews: integer("phone_views").notNull().default(0),
  topUntil: ts("top_until"),
  highlightUntil: ts("highlight_until"),
  homeUntil: ts("home_until"),
  bumpedAt: ts("bumped_at"),
  publishedAt: ts("published_at"),
  expiresAt: ts("expires_at"),
  soldAt: ts("sold_at"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: created(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  index("listings_browse_idx").on(t.status, t.category, t.bumpedAt),
  index("listings_make_idx").on(t.status, t.make, t.model),
  index("listings_price_idx").on(t.status, t.price),
  index("listings_province_idx").on(t.status, t.province),
  index("listings_seller_idx").on(t.sellerId),
  index("listings_vin_idx").on(t.vin),
]);
export const photos = pgTable("photos", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
  key: text("key").notNull(), // storage key without size suffix; sizes: -s (480w) -l (1600w)
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  position: integer("position").notNull().default(0),
}, (t) => [index("photos_listing_idx").on(t.listingId, t.position)]);
export const priceHistory = pgTable("price_history", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
  price: integer("price").notNull(),
  createdAt: created(),
}, (t) => [index("price_history_listing_idx").on(t.listingId)]);
export const listingStats = pgTable("listing_stats", {
  listingId: integer("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  views: integer("views").notNull().default(0),
  phoneViews: integer("phone_views").notNull().default(0),
  chats: integer("chats").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.listingId, t.day] })]);

/* ---------- Buyer tools ---------- */
export const favorites = pgTable("favorites", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  listingId: integer("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
  priceWhenSaved: integer("price_when_saved").notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.listingId] })]);
export const savedSearches = pgTable("saved_searches", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  path: text("path").notNull(), // canonical "/coches/seat/leon?precio_max=15000" without locale prefix
  alerts: boolean("alerts").notNull().default(true),
  lastCheckedAt: ts("last_checked_at").notNull().defaultNow(),
  createdAt: created(),
}, (t) => [uniqueIndex("saved_searches_user_path").on(t.userId, t.path)]);
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // message | offer | price_drop | search_match | listing_status | review | payment | system
  data: jsonb("data").$type<Record<string, string | number>>().notNull().default({}),
  href: text("href"),
  readAt: ts("read_at"),
  createdAt: created(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);

/** Phones that asked for push notices. One row per device; the token moves to whoever signed in last. */
export const pushTokens = pgTable("push_tokens", {
  token: text("token").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => [index("push_tokens_user_idx").on(t.userId)]);

/* ---------- Chat and offers ---------- */
export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
  buyerId: text("buyer_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  sellerId: text("seller_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  buyerReadAt: ts("buyer_read_at"),
  sellerReadAt: ts("seller_read_at"),
  blockedBy: text("blocked_by"),
  lastMessageAt: ts("last_message_at").notNull().defaultNow(),
  createdAt: created(),
}, (t) => [
  uniqueIndex("conversations_listing_buyer").on(t.listingId, t.buyerId),
  index("conversations_seller_idx").on(t.sellerId, t.lastMessageAt),
  index("conversations_buyer_idx").on(t.buyerId, t.lastMessageAt),
]);
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("text"), // text | offer
  body: text("body").notNull().default(""),
  offerAmount: integer("offer_amount"),
  offerStatus: text("offer_status"), // open | accepted | declined
  createdAt: created(),
}, (t) => [index("messages_conversation_idx").on(t.conversationId, t.id)]);

/* ---------- Reviews ---------- */
export const sellerReviews = pgTable("seller_reviews", {
  id: serial("id").primaryKey(),
  sellerId: text("seller_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  authorId: text("author_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  // A review needs a two-way conversation: that is how we verify it (RDL 1/2007 art. 20.4)
  conversationId: integer("conversation_id").notNull().unique().references(() => conversations.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  body: text("body").notNull(),
  experienceDate: date("experience_date").notNull(), // must be within the 30 days before posting
  reply: text("reply"),
  hiddenAt: ts("hidden_at"),
  createdAt: created(),
}, (t) => [index("seller_reviews_seller_idx").on(t.sellerId)]);
export const modelReviews = pgTable("model_reviews", {
  id: serial("id").primaryKey(),
  authorId: text("author_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  make: text("make").notNull(),
  model: text("model").notNull(),
  year: integer("year").notNull(),
  rating: integer("rating").notNull(),
  comfort: integer("comfort").notNull(),
  reliability: integer("reliability").notNull(),
  costs: integer("costs").notNull(),
  title: text("title").notNull(),
  pros: text("pros").notNull(),
  cons: text("cons").notNull(),
  body: text("body").notNull().default(""),
  status: text("status").notNull().default("pending"), // pending | active | rejected
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: created(),
}, (t) => [index("model_reviews_model_idx").on(t.make, t.model, t.status)]);

/* ---------- Money ---------- */
export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }), // kept for accounting after erasure
  product: text("product").notNull(), // product id from src/lib/products.ts
  listingId: integer("listing_id").references(() => listings.id, { onDelete: "set null" }),
  dealerId: integer("dealer_id").references(() => dealers.id, { onDelete: "set null" }),
  campaignId: integer("campaign_id"),
  amountCents: integer("amount_cents").notNull(), // IVA included
  vatCents: integer("vat_cents").notNull(),
  status: text("status").notNull().default("pending"), // pending | paid | failed | refunded
  provider: text("provider").notNull(), // stripe | demo
  providerRef: text("provider_ref").unique(),
  immediateConsentAt: ts("immediate_consent_at"), // waiver of withdrawal once fully performed (RDL 1/2007 art. 103)
  createdAt: created(),
  paidAt: ts("paid_at"),
  withdrawnAt: ts("withdrawn_at"), // online withdrawal function (RDL 1/2007 art. 106 bis)
  refundCents: integer("refund_cents"),
}, (t) => [index("orders_user_idx").on(t.userId)]);
export const adCampaigns = pgTable("ad_campaigns", {
  id: serial("id").primaryKey(),
  ownerId: text("owner_id").references(() => user.id, { onDelete: "set null" }),
  advertiser: text("advertiser").notNull(), // shown publicly (DSA art. 26)
  payer: text("payer").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  cta: text("cta").notNull(),
  url: text("url").notNull(),
  imageKey: text("image_key"),
  placement: text("placement").notNull(), // home | results | listing
  province: text("province"), // contextual targeting only, never profiling
  make: text("make"),
  status: text("status").notNull().default("draft"), // draft | pending | active | paused | rejected | ended
  statusReason: text("status_reason"),
  impressionsBought: integer("impressions_bought").notNull().default(0),
  impressions: integer("impressions").notNull().default(0),
  clicks: integer("clicks").notNull().default(0),
  startsAt: ts("starts_at"),
  endsAt: ts("ends_at"),
  createdAt: created(),
}, (t) => [index("ads_status_idx").on(t.status, t.placement)]);

/* ---------- Trust and safety (DSA) ---------- */
export const reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  targetType: text("target_type").notNull(), // listing | user | review | message | ad
  targetId: text("target_id").notNull(),
  reason: text("reason").notNull(),
  details: text("details").notNull(),
  reporterId: text("reporter_id").references(() => user.id, { onDelete: "set null" }),
  reporterName: text("reporter_name"),
  reporterEmail: text("reporter_email"),
  goodFaith: boolean("good_faith").notNull().default(false),
  status: text("status").notNull().default("open"), // open | actioned | dismissed
  resolution: text("resolution"),
  createdAt: created(),
  resolvedAt: ts("resolved_at"),
}, (t) => [index("reports_status_idx").on(t.status, t.createdAt)]);
export const decisions = pgTable("decisions", { // statements of reasons, art. 17
  id: serial("id").primaryKey(),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  action: text("action").notNull(), // rejected | removed | blocked | suspended | hidden
  ground: text("ground").notNull(), // code: illegal content or terms clause
  facts: text("facts").notNull(),
  automated: boolean("automated").notNull().default(false),
  moderatorId: text("moderator_id"),
  appeal: text("appeal"),
  appealAt: ts("appeal_at"),
  appealStatus: text("appeal_status"), // open | upheld | reversed
  appealResponse: text("appeal_response"),
  createdAt: created(),
}, (t) => [index("decisions_user_idx").on(t.userId)]);
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  actorId: text("actor_id"),
  action: text("action").notNull(),
  target: text("target").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: created(),
});
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
});

/* ---------- Content ---------- */
export const articles = pgTable("articles", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  locale: text("locale").notNull().default("es"),
  title: text("title").notNull(),
  excerpt: text("excerpt").notNull(),
  body: text("body").notNull(), // markdown subset, see src/lib/markdown.tsx
  topic: text("topic").notNull(),
  publishedAt: ts("published_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const outbox = pgTable("outbox", { // every email sent; doubles as dev inbox
  id: serial("id").primaryKey(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  text: text("text").notNull(),
  status: text("status").notNull().default("queued"), // queued | sent | failed | dev
  error: text("error"),
  createdAt: created(),
});

export type Listing = typeof listings.$inferSelect;
export type Dealer = typeof dealers.$inferSelect;
export type Photo = typeof photos.$inferSelect;
export type User = typeof user.$inferSelect;
export type AdCampaign = typeof adCampaigns.$inferSelect;
