/** Usage: npx tsx scripts/make-admin.ts user@example.com */
import { eq } from "drizzle-orm";
import { db, schema } from "../src/db";
const email = process.argv[2]?.toLowerCase();
if (!email) { console.error("Usage: tsx scripts/make-admin.ts user@example.com"); process.exit(1); }
const r = await db.update(schema.user).set({ role: "admin" }).where(eq(schema.user.email, email)).returning({ id: schema.user.id });
if (r.length) await db.insert(schema.auditLog).values({ actorId: null, action: "role.admin.cli", target: r[0].id });
console.log(r.length ? `${email} is now admin` : "No such user: sign up on the site first");
process.exit(r.length ? 0 : 1);
