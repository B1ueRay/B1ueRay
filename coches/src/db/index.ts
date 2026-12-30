import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzleLite } from "drizzle-orm/pglite";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { mkdirSync } from "node:fs";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;
const g = globalThis as unknown as { __db?: DB };

/** Postgres when DATABASE_URL is set; otherwise an embedded Postgres (PGlite) for local work and tests. */
function connect(): DB {
  const url = process.env.DATABASE_URL;
  if (url) return drizzlePg({ connection: { connectionString: url, max: Number(process.env.DB_POOL || 10) }, schema });
  if (process.env.NODE_ENV === "production" && process.env.DEMO_MODE !== "true")
    throw new Error("DATABASE_URL is required in production");
  const dir = process.env.PGLITE_DIR || ".data/pg";
  if (!dir.startsWith("memory:")) mkdirSync(dir, { recursive: true });
  return drizzleLite(dir, { schema }) as unknown as DB;
}
/** Lazy: `next build` imports modules in several workers and must not open the database. */
export const db: DB = new Proxy({} as DB, {
  get(_t, p) {
    const real = (g.__db ??= connect());
    const v = Reflect.get(real, p, real);
    return typeof v === "function" ? v.bind(real) : v;
  },
});
export { schema };
