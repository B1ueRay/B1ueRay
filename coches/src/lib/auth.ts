import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer } from "better-auth/plugins";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { db, schema } from "@/db";
import { sendEmail } from "./email";
import { BRAND, isDemo, TERMS_VERSION } from "./brand";
import { emailText } from "./email-text";

const secret = process.env.BETTER_AUTH_SECRET;
const building = process.env.NEXT_PHASE === "phase-production-build";
if (process.env.NODE_ENV === "production" && !building && (!secret || secret.length < 32))
  throw new Error("BETTER_AUTH_SECRET (32+ characters) is required in production");

export const auth = betterAuth({
  appName: BRAND.name,
  baseURL: BRAND.url,
  secret: secret || "development-only-secret-not-for-production",
  database: drizzleAdapter(db, { provider: "pg", schema }),
  user: {
    additionalFields: {
      role: { type: "string", input: false, defaultValue: "user" },
      locale: { type: "string", defaultValue: "es" },
      phone: { type: "string", required: false, input: false },
      province: { type: "string", required: false, input: false },
      blockedAt: { type: "date", required: false, input: false },
      termsVersion: { type: "string", required: false },
      termsAcceptedAt: { type: "date", required: false, input: false },
      marketingOptIn: { type: "boolean", defaultValue: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    requireEmailVerification: !isDemo(),
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      const m = emailText((user as { locale?: string }).locale).reset(url);
      await sendEmail(user.email, m.subject, m.text);
    },
  },
  emailVerification: {
    sendOnSignUp: !isDemo(),
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      const m = emailText((user as { locale?: string }).locale).verify(url);
      await sendEmail(user.email, m.subject, m.text);
    },
  },
  socialProviders: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET } } : {},
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-up/email" && ctx.body?.termsVersion !== TERMS_VERSION)
        throw new APIError("BAD_REQUEST", { message: "Terms must be accepted", code: "TERMS_REQUIRED" });
    }),
  },
  databaseHooks: {
    user: { create: { before: async (u) => ({ data: { ...u, termsAcceptedAt: (u as { termsVersion?: string }).termsVersion ? new Date() : null } }) } },
    session: {
      create: {
        before: async (s) => {
          const u = await db.query.user.findFirst({ where: (t, { eq }) => eq(t.id, s.userId), columns: { blockedAt: true } });
          if (u?.blockedAt) throw new APIError("FORBIDDEN", { message: "Account blocked", code: "ACCOUNT_BLOCKED" });
        },
      },
    },
  },
  rateLimit: { enabled: process.env.NODE_ENV === "production" && process.env.E2E !== "true", window: 60, max: 60, customRules: { "/sign-in/email": { window: 60, max: 8 }, "/sign-up/email": { window: 3600, max: 10 }, "/request-password-reset": { window: 3600, max: 5 } } },
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
  // Without a trusted proxy the header is client-controlled, so it must not pick the rate-limit bucket (nobody can guess this header name)
  advanced: { ipAddress: { ipAddressHeaders: process.env.TRUST_PROXY === "true" ? ["x-forwarded-for"] : [`x-none-${crypto.randomUUID()}`] } },
  // The phone app signs in with a signed token in the Authorization header
  plugins: [bearer({ requireSignature: true }), nextCookies()],
});
