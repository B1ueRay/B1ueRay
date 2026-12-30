import { Link } from "@/i18n/client";
import { common } from "@/i18n/common";
import { getLocale } from "@/i18n/server";
type SP = Record<string, string | undefined>;
export const pageOf = (sp: SP) => Math.min(5000, Math.max(1, Number(/^\d{1,4}$/.exec(sp.pagina ?? "")?.[0] ?? 1)));
export const withParams = (path: string, sp: SP, change: SP) => {
  const q = new URLSearchParams(Object.entries({ ...sp, ...change }).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1])).toString();
  return q ? `${path}?${q}` : path;
};
export async function Pager({ path, sp, total, size }: { path: string; sp: SP; total: number; size: number }) {
  const t = common[await getLocale()], page = pageOf(sp), pages = Math.ceil(total / size);
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center gap-3" aria-label={`${page} / ${pages}`}>
      {page > 1 && <Link className="btn btn-line" href={withParams(path, sp, { pagina: String(page - 1) })}>{t.prev}</Link>}
      <span className="font-bold">{page} / {pages}</span>
      {page < pages && <Link className="btn btn-line" href={withParams(path, sp, { pagina: String(page + 1) })}>{t.next}</Link>}
    </nav>
  );
}
