import type { ReactNode } from "react";
import { Link } from "@/i18n/client";
import { slugify } from "./slug";
/**
 * Small Markdown subset rendered to React elements, so raw HTML is always shown as text and never executed.
 * Blocks: "## " and "### " headings, "- " and "1. " lists, "> " notes, "| a | b |" tables, paragraphs, "---".
 * Inline: **bold**, [text](http(s)://… or /path or #anchor). Any other link target stays plain text.
 */
export const safeHref = (h: string) => (/^https?:\/\/[^\s<>"'\\]+$/i.test(h) || /^\/(?![/\\])[^\s<>"'\\]*$/.test(h) || /^#[\w-]+$/.test(h) ? h : null);
function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [], re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^()\s]+)\)/g;
  let at = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > at) out.push(s.slice(at, m.index));
    if (m[1] != null) out.push(<strong key={m.index}>{inline(m[1])}</strong>);
    else {
      const h = safeHref(m[3]);
      out.push(!h ? m[2] : h.startsWith("/") ? <Link key={m.index} href={h}>{m[2]}</Link> : h.startsWith("#") ? <a key={m.index} href={h}>{m[2]}</a> : <a key={m.index} href={h} rel="noopener noreferrer" target="_blank">{m[2]}</a>);
    }
    at = re.lastIndex;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}
const plain = (s: string) => s.replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
/** Latin text gets a readable id; other scripts fall back to the position of the heading. */
const idOf = (text: string, n: number) => { const s = slugify(plain(text)); return /[a-z]{3}/.test(s) ? s : `s-${n}`; };
const cells = (r: string) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
export function headings(md: string) {
  let n = 0;
  return md.split(/\r?\n/).flatMap((l) => { const m = /^(##?|###) +(.+)$/.exec(l); if (!m) return []; n++; return m[1] === "###" ? [] : [{ id: idOf(m[2], n), text: plain(m[2]) }]; });
}
const START = /^(#{1,3} |[-*] |\d{1,3}[.)] |> |\||---+$)/;
export function Markdown({ children, className = "prose" }: { children: string; className?: string }) {
  const lines = children.replace(/\r/g, "").split("\n"), out: ReactNode[] = [];
  let i = 0, h = 0;
  const take = (re: RegExp) => {
    const r: string[] = [];
    while (i < lines.length && re.test(lines[i])) {
      let item = lines[i++].replace(re, "");
      while (i < lines.length && /^ {2,}\S/.test(lines[i])) item += ` ${lines[i++].trim()}`;
      r.push(item);
    }
    return r;
  };
  while (i < lines.length) {
    const l = lines[i], k = i;
    if (!l.trim()) { i++; continue; }
    const head = /^(#{1,3}) +(.+)$/.exec(l);
    if (head) { i++; const id = idOf(head[2], ++h); out.push(head[1] === "###" ? <h3 key={k} id={id}>{inline(head[2])}</h3> : <h2 key={k} id={id}>{inline(head[2])}</h2>); }
    else if (/^---+$/.test(l)) { i++; out.push(<hr key={k} className="border-line" />); }
    else if (/^[-*] /.test(l)) out.push(<ul key={k}>{take(/^[-*] +/).map((x, n) => <li key={n}>{inline(x)}</li>)}</ul>);
    else if (/^\d{1,3}[.)] /.test(l)) out.push(<ol key={k} start={parseInt(l, 10)}>{take(/^\d{1,3}[.)] +/).map((x, n) => <li key={n}>{inline(x)}</li>)}</ol>);
    else if (/^> /.test(l)) out.push(<div key={k} className="note">{take(/^> ?/).map((x, n) => <p key={n}>{inline(x)}</p>)}</div>);
    else if (l.startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
      const hasHead = rows.length > 1 && /^\|[\s:|-]+$/.test(rows[1]), body = hasHead ? rows.slice(2) : rows;
      out.push(
        <div key={k} className="relative overflow-x-auto" tabIndex={0} role="group" aria-label={hasHead ? cells(rows[0]).join(", ") : undefined}><table className={cells(rows[0]).length > 2 ? "min-w-[34rem]" : undefined}>
          {hasHead && <thead><tr>{cells(rows[0]).map((c, n) => <th key={n} scope="col">{inline(c)}</th>)}</tr></thead>}
          <tbody>{body.map((r, n) => <tr key={n}>{cells(r).map((c, m) => <td key={m}>{inline(c)}</td>)}</tr>)}</tbody>
        </table></div>,
      );
    } else {
      const p = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !START.test(lines[i])) p.push(lines[i++]);
      out.push(<p key={k}>{inline(p.join(" "))}</p>);
    }
  }
  return <div className={className}>{out}</div>;
}
