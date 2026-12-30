import { migrate as pgMigrate } from "drizzle-orm/node-postgres/migrator";
import { migrate as liteMigrate } from "drizzle-orm/pglite/migrator";
import { db } from "../src/db";
const opts = { migrationsFolder: "./drizzle" };
if (process.env.DATABASE_URL) await pgMigrate(db, opts);
else await liteMigrate(db as never, opts);
console.log("Migrations applied");
process.exit(0);
