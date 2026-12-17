// Regenerates the register table in docs/RISK-REPORT.md from risks.js so both never drift apart.
// Usage: node eurorent/scripts/build-report.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { RISKS } from "../risks.js";

const file = new URL("../docs/RISK-REPORT.md", import.meta.url);
const md = readFileSync(file, "utf8");
const level = (r) => (r.p * r.i >= 15 ? "высокий" : r.p * r.i >= 8 ? "средний" : "низкий");
const cell = (s) => String(s).replace(/\|/g, "\\|");
const rows = [...RISKS]
  .sort((a, b) => b.p * b.i - a.p * a.i || a.id.localeCompare(b.id))
  .map((r) => `| ${r.id} | ${r.cat} | ${cell(r.title)}${r.unverified ? " *" : ""} | ${r.p} | ${r.i} | ${level(r)} | ${cell(r.fix)} |`);
const table = ["| ID | Категория | Риск | В | Вл | Уровень | Что делаем |", "|---|---|---|---|---|---|---|", ...rows].join("\n");
const out = md.replace(/<!-- REGISTER -->[\s\S]*?(?=\n## Источники)/, `<!-- REGISTER -->\n\n${table}\n`);
writeFileSync(file, out);
console.log(`register: ${RISKS.length} risks`);
