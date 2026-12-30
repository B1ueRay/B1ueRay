import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { LocaleProvider } from "@/i18n/client";
import { headings, Markdown, safeHref } from "@/lib/markdown";
import { DGT_FEE, transferCost } from "@/lib/transfer";
import { instalment, parseDecimal, parseWhole } from "@/components/tools/calc";
import { contractText, EMPTY } from "@/components/tools/contract-text";
import { GUIDES, GUIDE_INDEX } from "@/content/guides";
import { LEGAL_SLUGS, legalDoc } from "@/content/legal";
import { pricing, ranking, safety } from "@/content/help";
import { launchBlockers } from "@/content/launch";
import { CATEGORIES } from "@/data/catalog";
import { PROVINCES } from "@/data/provinces";
import { LOCALES } from "@/i18n";
import { marketPrice } from "@/lib/pricing";

const html = (md: string) => renderToStaticMarkup(createElement(LocaleProvider, { locale: "es", children: createElement(Markdown, { children: md }) }));
const live = { listingDays: 60, keep: { outbox: 30, notifications: 180, audit: 730, drafts: 90 }, google: true };

describe("instalment", () => {
  it("follows the French system", () => {
    const r = instalment(10000, 60, 8)!;
    expect(r.monthly).toBeCloseTo(202.76, 2);
    expect(r.total).toBeCloseTo(12165.84, 0);
    expect(r.interest).toBeCloseTo(r.total - 10000, 5);
  });
  it("handles no interest and rejects nonsense", () => {
    expect(instalment(1200, 12, 0)!.monthly).toBeCloseTo(100, 5);
    for (const [a, m, t] of [[0, 12, 5], [-5, 12, 5], [1000, 0, 5], [NaN, 12, 5]]) expect(instalment(a, m, t)).toBeNull();
  });
  it("reads Spanish numbers", () => {
    expect(parseWhole("12.500 €")).toBe(12500);
    expect(parseDecimal("7,95")).toBeCloseTo(7.95);
  });
});

describe("transfer cost", () => {
  const now = new Date("2026-12-26T12:00:00Z"), car = { price: 10000, year: 2020, seller: "particular", now } as const;
  const itp = (province: string, x: object = {}) => transferCost({ ...car, province, ...x })!.itp;
  it("applies the regional rate and adds the DGT fee", () => {
    expect(itp("madrid")).toEqual({ min: 400, max: 400 });
    const r = transferCost({ ...car, province: "madrid" })!;
    expect(r.total.min).toBeCloseTo(400 + DGT_FEE.eur, 2);
    expect(itp("badajoz")).toEqual({ min: 600, max: 600 });
  });
  it("taxes the higher of price and official value", () => expect(itp("madrid", { tableValue: 15000 })).toEqual({ min: 600, max: 600 }));
  it("charges no ITP when a dealer sells", () => { const r = transferCost({ ...car, province: "madrid", seller: "profesional" })!; expect([r.taxable, r.itp.max, r.total.max]).toEqual([false, 0, DGT_FEE.eur]); });
  it("gives a range when fiscal horsepower is unknown", () => {
    expect(itp("sevilla")).toEqual({ min: 400, max: 800 });
    expect(itp("sevilla", { cvf: 12 })).toEqual({ min: 400, max: 400 });
    expect(itp("sevilla", { cvf: 16 })).toEqual({ min: 800, max: 800 });
  });
  it("uses fixed amounts and exemptions for old and zero-emission cars", () => {
    expect(itp("zaragoza", { year: 2005, cc: 1400 })).toEqual({ min: 20, max: 20 });
    expect(itp("barcelona", { year: 2005 })).toEqual({ min: 0, max: 0 });
    expect(itp("barcelona", { fuel: "electrico" })).toEqual({ min: 0, max: 0 });
  });
  it("covers every province and rejects nonsense", () => {
    for (const [p] of PROVINCES) expect(transferCost({ ...car, province: p }), p).not.toBeNull();
    for (const bad of [{ price: 0 }, { price: NaN }, { province: "narnia" }]) expect(transferCost({ ...car, province: "madrid", ...bad })).toBeNull();
  });
});

describe("contract", () => {
  it("prints blanks for missing data", () => {
    const t = JSON.stringify(contractText(EMPTY)), u = JSON.stringify(contractText({ ...EMPTY, plate: "1234bbb", price: "9.500", defects: "Raya en la puerta" }));
    expect(t).toContain("____");
    expect(t).not.toMatch(/undefined|NaN/);
    for (const x of ["1234BBB", "9.500 euros", "Raya en la puerta"]) expect(u).toContain(x);
  });
});

describe("markdown", () => {
  it("never outputs raw HTML", () => {
    const h = html('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n## <b onmouseover=x>t</b>\n\n- <svg/onload=x>\n\n| <i>a</i> | b |\n|---|---|\n| <iframe src=x> | c |');
    expect(h).not.toMatch(/<(script|img|b |b>|svg|i>|iframe)/i);
    expect(h).toContain("&lt;script&gt;");
  });
  it("only links to safe targets", () => {
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:x", "data:text/html,x", "vbscript:x", "//evil.com", "/\\evil.com", "\tjavascript:x", 'https://a.b/"onclick=x', "file:///etc"]) expect(safeHref(bad), bad).toBeNull();
    expect(html("[x](javascript:alert`1`)")).not.toContain("href");
    expect(html("[x](//evil.com)")).not.toContain("href");
    expect(html("[x](https://dgt.es/a)")).toContain('rel="noopener noreferrer"');
    expect(html("[x](/guias)")).toContain('href="/guias"');
  });
  it("gives headings the ids used by the contents list", () => {
    const md = "## Uno dos\n\n### Tres\n\n## Проверка\n\n## Uno dos más";
    const h = html(md);
    for (const x of headings(md)) expect(h).toContain(`id="${x.id}"`);
  });
});

describe("texts", () => {
  const exists = (path: string) => {
    const [p] = path.split(/[?#]/), s = p.split("/").filter(Boolean);
    if (!s.length) return true;
    if (s[0] === "guias" && s[1]) return GUIDES.some((g) => g.slug === s[1]);
    if (s[0] === "legal") return (LEGAL_SLUGS as readonly string[]).includes(s[1]);
    if (s.length === 1 && (CATEGORIES as readonly string[]).includes(s[0])) return true;
    return existsSync(`src/app${p}/page.tsx`) || (readdirSync(`src/app/${s[0]}`, { withFileTypes: true }).some((d) => d.name.startsWith("[")) && s.length > 1);
  };
  const docs: [string, string][] = [
    ...GUIDES.map((g) => [g.slug, g.body] as [string, string]),
    ...LOCALES.flatMap((l) => [...LEGAL_SLUGS.map((s) => [`${s}/${l}`, legalDoc(s, l, live).body] as [string, string]), ...Object.entries({ pricing, ranking, safety }).map(([k, d]) => [`${k}/${l}`, d[l].body] as [string, string])]),
  ];
  it("have working internal links and unique heading ids", () => {
    for (const [name, md] of docs) {
      for (const m of md.matchAll(/\]\((\/[^)\s]*)\)/g)) expect(exists(m[1]), `${name}: ${m[1]}`).toBe(true);
      const ids = headings(md).map((h) => h.id);
      expect(new Set(ids).size, name).toBe(ids.length);
      expect(html(md), name).not.toMatch(/\*\*|\]\(|undefined|\[object/);
    }
  });
  it("keep the same structure in every language", () => {
    const shape = (s: string) => [s.match(/^## /gm)?.length, s.match(/^- /gm)?.length, s.match(/^\|/gm)?.length];
    for (const s of LEGAL_SLUGS) for (const l of LOCALES) expect(shape(legalDoc(s, l, live).body), `${s}/${l}`).toEqual(shape(legalDoc(s, "es", live).body));
    for (const d of [pricing, ranking, safety]) for (const l of LOCALES) expect(shape(d[l].body)).toEqual(shape(d.es.body));
  });
  it("ship every guide in three languages with unique slugs", () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    expect(GUIDES.length).toBe(Object.keys(GUIDE_INDEX).length * 3);
  });
  it("explain the price with an example that matches the code", () => {
    const five = Array.from({ length: 5 }, () => ({ price: 12000, year: 2018, km: 100000 }));
    expect(marketPrice({ year: 2019, km: 80000 }, five)!.price).toBe(13850); // 13,867 rounded to 50
    expect(pricing.es.body).toContain("13.867");
  });
});

describe("launch", () => {
  it("lists missing operator data and never invents it", () => {
    const keep = { ...process.env };
    for (const k of ["NAME", "NIF", "ADDRESS", "EMAIL"]) delete process.env[`OPERATOR_${k}`];
    expect(launchBlockers()).toEqual(["OPERATOR_NAME", "OPERATOR_NIF", "OPERATOR_ADDRESS", "OPERATOR_EMAIL"]);
    expect(legalDoc("aviso-legal", "es", live).body).toContain("sin configurar: OPERATOR_NIF");
    process.env.OPERATOR_NAME = "Prueba SL";
    expect(launchBlockers()).not.toContain("OPERATOR_NAME");
    process.env = keep;
  });
});
