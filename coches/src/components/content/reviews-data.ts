import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { CATEGORIES, findModel, makeName } from "@/data/catalog";
const R = schema.modelReviews, avg = (c: typeof R.rating | typeof R.comfort | typeof R.reliability | typeof R.costs) => sql<number>`avg(${c})::float`;
export const REVIEWS_PAGE = 10;
export const modelCategory = (make: string, model: string) => CATEGORIES.find((c) => findModel(c, make, model));
export const modelTitle = (make: string, model: string) => { const c = modelCategory(make, model); return `${makeName(make)} ${c ? findModel(c, make, model)!.name : model}`; };
export const reviewedModels = (limit: number) =>
  db.select({ make: R.make, model: R.model, n: sql<number>`count(*)::int`, rating: avg(R.rating), last: sql<string>`max(${R.createdAt})` }).from(R).where(eq(R.status, "active")).groupBy(R.make, R.model).orderBy(sql`max(${R.createdAt}) desc`).limit(limit)
    .then((r) => r.filter((x) => modelCategory(x.make, x.model)));
export async function modelReviews(make: string, model: string, page: number) {
  const w = and(eq(R.status, "active"), eq(R.make, make), eq(R.model, model));
  const [[sum], items] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, rating: avg(R.rating), comfort: avg(R.comfort), reliability: avg(R.reliability), costs: avg(R.costs), real: sql<number>`(count(*) filter (where not ${R.isDemo}))::int` }).from(R).where(w),
    db.select({ r: R, name: schema.user.name }).from(R).innerJoin(schema.user, eq(schema.user.id, R.authorId)).where(w).orderBy(desc(R.createdAt), desc(R.id)).limit(REVIEWS_PAGE).offset((page - 1) * REVIEWS_PAGE),
  ]);
  return { sum, pages: Math.max(1, Math.ceil(sum.n / REVIEWS_PAGE)), items: items.map(({ r, name }) => ({ ...r, author: name.trim().split(/\s+/)[0] })) };
}
