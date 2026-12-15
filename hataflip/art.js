// ХатаФлип — рисунки: фасад и план квартиры в SVG.
import { STYLES, HOUSE_TYPES, SLOTS } from './data.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TIER_FLOOR = ['#6d5a48', null, null, null, null];

function slotColor(sl, part) {
  if (sl.tier === 0) return part === 'wall' ? '#8f8472' : '#5f5143';
  const S = STYLES[sl.style] || STYLES.sovok;
  return part === 'wall' ? S.wall : part === 'floor' ? S.floor : S.accent;
}
const get = (room, k) => room.slots.find((s) => s.k === k);
const avgCond = (room) => room.slots.reduce((s, x) => s + x.cond, 0) / room.slots.length;

// ---------- план ----------
export function plan(h, { sel = -1, scores = null, plan = {} } = {}) {
  const T = HOUSE_TYPES[h.type];
  const U = 40;
  const W = T.gw * U, H = T.gh * U;
  const defs = [];
  const out = [];
  h.rooms.forEach((r, i) => {
    if (r.x === undefined) return;
    const x = r.x * U, y = r.y * U, w = r.w * U, hh = r.h * U;
    const fl = get(r, 'floor'), wl = get(r, 'walls');
    const fc = slotColor(fl, 'floor');
    const pid = `p${h.id}-${i}`;
    // узор пола по уровню отделки
    if (fl.tier <= 1) defs.push(`<pattern id="${pid}" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="${fc}"/>${fl.tier ? '<circle cx="6" cy="6" r="1.4" fill="#0002"/>' : '<path d="M0 12L12 0" stroke="#0003" stroke-width="2"/>'}</pattern>`);
    else if (fl.tier === 2) defs.push(`<pattern id="${pid}" width="40" height="10" patternUnits="userSpaceOnUse"><rect width="40" height="10" fill="${fc}"/><path d="M0 9.5H40M14 0V10" stroke="#0002"/></pattern>`);
    else if (fl.tier === 3) defs.push(`<pattern id="${pid}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="${fc}"/><path d="M0 8H16M8 0V8M0 16V8" stroke="#0003"/></pattern>`);
    else defs.push(`<pattern id="${pid}" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="${fc}"/><rect width="12" height="12" fill="#fff3"/><rect x="12" y="12" width="12" height="12" fill="#fff3"/><path d="M2 20Q10 14 22 18" stroke="#0001" fill="none"/></pattern>`);
    const cond = avgCond(r);
    const dirt = Math.max(0, (70 - cond) / 70) * 0.55;
    const defect = r.slots.some((s) => s.defect);
    const planned = r.slots.some((_, s) => plan[`${i}-${s}`]);
    out.push(`<g class="room" data-act="room" data-r="${i}" tabindex="0" role="button" aria-label="${esc(r.name)}">`);
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="url(#${pid})"/>`);
    // мебель / кухня / ванна
    const feat = get(r, 'kitchen') || get(r, 'bath') || get(r, 'furniture');
    if (feat && feat.tier > 0) out.push(furniture(r.kind, feat, x, y, w, hh));
    if (dirt > 0.02) out.push(`<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="#3b2a17" opacity="${dirt.toFixed(2)}"/>`);
    if (cond < 35) out.push(`<path d="M${x + w * 0.2} ${y + hh * 0.3}q8 6 2 14t6 14M${x + w * 0.7} ${y + hh * 0.6}q-6 4 0 10" stroke="#1d150c" stroke-width="2" fill="none" opacity=".6"/>`);
    // стены
    out.push(`<rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${hh - 6}" fill="none" stroke="${slotColor(wl, 'wall')}" stroke-width="6"/>`);
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="none" stroke="#1b1c1f" stroke-width="3"/>`);
    if (planned) out.push(`<rect x="${x + 8}" y="${y + 8}" width="${w - 16}" height="${hh - 16}" fill="none" stroke="#ff6a13" stroke-width="2" stroke-dasharray="7 5"/>`);
    if (i === sel) out.push(`<rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${hh - 4}" fill="#ff6a1322" stroke="#ff6a13" stroke-width="4"/>`);
    const fs = Math.max(13, Math.min(17, w / 7)) * Math.max(1, W / 480);
    const nm = r.name.length * fs * 0.58 > w - 6 ? r.name.slice(0, Math.max(3, Math.floor((w - 6) / (fs * 0.58)) - 1)) + '.' : r.name;
    out.push(`<text x="${x + w / 2}" y="${y + hh / 2 - (scores ? 4 : -4)}" text-anchor="middle" class="rl" font-size="${fs}">${esc(nm)}</text>`);
    if (scores) out.push(`<text x="${x + w / 2}" y="${y + hh / 2 + 14}" text-anchor="middle" class="rs" font-size="${fs - 1}">${Math.round(scores[i] * 100)}</text>`);
    if (defect) out.push(`<g transform="translate(${x + w - 22} ${y + 8})"><circle r="9" cx="7" cy="7" fill="#d62828"/><text x="7" y="11.5" text-anchor="middle" fill="#fff" font-size="13" font-weight="800">!</text></g>`);
    out.push('</g>');
  });
  return `<svg class="plan" viewBox="-6 -6 ${W + 12} ${H + 12}" role="img" aria-label="План: ${esc(T.name)}"><defs>${defs.join('')}</defs><rect x="-6" y="-6" width="${W + 12}" height="${H + 12}" fill="#1b1c1f" rx="6"/>${out.join('')}</svg>`;
}

function furniture(kind, sl, x, y, w, h) {
  const c = slotColor(sl, 'accent');
  if (kind === 'kitchen' || (kind === 'kitliv' && sl.k === 'kitchen')) {
    return `<rect x="${x + 6}" y="${y + 6}" width="${w - 12}" height="12" fill="${c}" opacity=".9"/><rect x="${x + 6}" y="${y + 6}" width="12" height="${Math.min(h - 12, 60)}" fill="${c}" opacity=".9"/><circle cx="${x + w * 0.6}" cy="${y + 12}" r="3" fill="#fff8"/>`;
  }
  if (kind === 'bath') {
    return `<rect x="${x + 6}" y="${y + 6}" width="${Math.min(w - 12, 44)}" height="20" rx="9" fill="#f4f8fb" stroke="${c}" stroke-width="2"/><circle cx="${x + w - 16}" cy="${y + h - 16}" r="7" fill="#f4f8fb" stroke="${c}" stroke-width="2"/>`;
  }
  if (kind === 'hall') return `<rect x="${x + 6}" y="${y + 6}" width="10" height="${h - 12}" fill="${c}" opacity=".8"/>`;
  // living: диван/кровать + ковёр
  const bw = Math.min(w * 0.45, 70), bh = Math.min(h * 0.35, 44);
  return `<rect x="${x + w / 2 - bw * 0.7}" y="${y + h / 2 - bh * 0.2}" width="${bw * 1.4}" height="${bh * 1.1}" rx="6" fill="${c}" opacity=".25"/><rect x="${x + 8}" y="${y + h - bh - 8}" width="${bw}" height="${bh}" rx="5" fill="${c}" opacity=".85"/><rect x="${x + 12}" y="${y + h - bh - 4}" width="${bw - 8}" height="10" rx="3" fill="#fff6"/>`;
}

// ---------- фасад ----------
export function facade(h, { big = false } = {}) {
  const T = HOUSE_TYPES[h.type];
  const W = 400, H = 240;
  const g = [];
  const sky = big ? '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fc7ec"/><stop offset="1" stop-color="#d9eef8"/></linearGradient>' : '';
  g.push(big ? `<rect width="${W}" height="${H}" fill="url(#sky)"/>` : `<rect width="${W}" height="${H}" fill="#a9d4ef"/>`);
  g.push(`<circle cx="340" cy="46" r="20" fill="#ffe08a"/>`);
  const avg = h.rooms.reduce((s, r) => s + avgCond(r), 0) / h.rooms.length;
  const done = h.rooms.filter((r) => r.kind !== 'ext' && r.kind !== 'yard').every((r) => r.slots.every((s) => s.tier >= 1 && s.cond >= 60));
  if (T.house) g.push(houseArt(h, T, W, H));
  else g.push(blockArt(h, W, H, done));
  if (avg < 40) g.push(`<rect width="${W}" height="${H}" fill="#4a3a26" opacity="${((40 - avg) / 40 * 0.3).toFixed(2)}"/>`);
  return `<svg class="facade" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(T.name)}"><defs>${sky}</defs>${g.join('')}</svg>`;
}

function blockArt(h, W, H, done) {
  const k = h.type;
  const floors = k === 'khrush' ? 5 : k === 'panel' ? 9 : 6;
  const cols = k === 'stalin' ? 6 : 8;
  const bw = k === 'stalin' ? 260 : 290;
  const fh = (H - 50) / (floors + 0.6);
  const x0 = (W - bw) / 2;
  const top = H - 30 - floors * fh;
  const body = k === 'khrush' ? '#c98b5c' : k === 'panel' ? '#c9cdd1' : '#e8cf86';
  const o = [`<rect x="0" y="${H - 34}" width="${W}" height="34" fill="#6f7a52"/><rect x="0" y="${H - 18}" width="${W}" height="18" fill="#55585c"/>`];
  o.push(`<rect x="${x0}" y="${top}" width="${bw}" height="${floors * fh + 4}" fill="${body}"/>`);
  if (k === 'stalin') o.push(`<rect x="${x0 - 8}" y="${top - 10}" width="${bw + 16}" height="12" fill="#d9bb6c"/>`);
  if (k === 'panel') for (let f = 1; f < floors; f++) o.push(`<path d="M${x0} ${top + f * fh}H${x0 + bw}" stroke="#a9adb2"/>`);
  if (k === 'khrush') for (let f = 0; f < floors; f++) o.push(`<path d="M${x0} ${top + f * fh + fh - 2}H${x0 + bw}" stroke="#b0784e" stroke-width="2"/>`);
  const ww = (bw / cols) * 0.5;
  const mine = [Math.floor(floors / 2), Math.floor(cols / 2) - 1];
  for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
    const x = x0 + (c + 0.25) * (bw / cols), y = top + f * fh + fh * 0.22;
    const me = f === mine[0] && c === mine[1];
    const fill = me ? (done ? '#ffd166' : '#3d3a35') : (f * 7 + c * 3) % 5 === 0 ? '#ffe7a3' : '#4b6b85';
    o.push(`<rect x="${x}" y="${y}" width="${ww}" height="${fh * 0.55}" fill="${fill}" stroke="#fff8" stroke-width="2"/>`);
    if (me) o.push(`<rect x="${x - 4}" y="${y - 4}" width="${ww + 8}" height="${fh * 0.55 + 8}" fill="none" stroke="#ff6a13" stroke-width="3"/>${done ? '' : `<path d="M${x} ${y}l${ww} ${fh * 0.55}M${x + ww} ${y}l${-ww} ${fh * 0.55}" stroke="#8a7a66" stroke-width="2"/>`}`);
  }
  o.push(`<rect x="${W / 2 - 14}" y="${H - 30 - fh * 0.75}" width="28" height="${fh * 0.75}" fill="#6b4f2a"/>`);
  return o.join('');
}

function houseArt(h, T, W, H) {
  const ext = h.rooms.find((r) => r.kind === 'ext');
  const yard = h.rooms.find((r) => r.kind === 'yard');
  const fac = ext.slots.find((s) => s.k === 'facade');
  const roof = ext.slots.find((s) => s.k === 'roof');
  const yd = yard.slots[0];
  const wallC = fac.tier === 0 ? '#9c8f7c' : ['#c9b79c', '#e9e4da', '#d9c4a5', '#efe9dd', '#f5f3ee'][fac.tier];
  const roofC = ['#5d5a55', '#4f5b66', '#7a3b2e', '#8c3a24', '#b0743f'][roof.tier];
  const grass = yd.tier === 0 ? '#7d6e4b' : ['#7d6e4b', '#83a34d', '#5f9e3d', '#4f9a3a', '#3f8f37'][yd.tier];
  const o = [`<rect x="0" y="${H - 50}" width="${W}" height="50" fill="${grass}"/>`];
  if (yd.tier === 0 || yd.cond < 35) for (let i = 0; i < 14; i++) o.push(`<path d="M${10 + i * 29} ${H - 4}l4 -16l4 16" fill="#6b7a35"/>`);
  if (yd.tier >= 3) o.push(`<circle cx="40" cy="${H - 62}" r="22" fill="#2f7a3a"/><rect x="37" y="${H - 50}" width="6" height="14" fill="#6b4f2a"/>`);
  if (yd.tier >= 4) o.push(`<rect x="250" y="${H - 34}" width="120" height="22" rx="10" fill="#3fb6e0" stroke="#fff" stroke-width="3"/>`);
  const k = h.type;
  const wide = k === 'dacha' ? 150 : k === 'town' ? 300 : k === 'cottage' ? 220 : k === 'mansion' ? 290 : 320;
  const fl = k === 'dacha' ? 1 : 2;
  const fh = 62;
  const x0 = (W - wide) / 2 - (yd.tier >= 4 ? 40 : 0);
  const base = H - 40;
  const top = base - fl * fh;
  o.push(`<rect x="${x0}" y="${top}" width="${wide}" height="${fl * fh}" fill="${wallC}" stroke="#0003"/>`);
  if (fac.tier === 2) for (let y = top + 8; y < base; y += 8) o.push(`<path d="M${x0} ${y}H${x0 + wide}" stroke="#0001"/>`);
  if (fac.tier === 3) for (let y = top + 10; y < base; y += 10) o.push(`<path d="M${x0} ${y}H${x0 + wide}" stroke="#a0522d22" stroke-width="3"/>`);
  if (k === 'villa') o.push(`<rect x="${x0 - 10}" y="${top - 10}" width="${wide + 20}" height="12" fill="${roofC}"/>`);
  else if (k === 'town') { for (let i = 0; i < 3; i++) o.push(`<path d="M${x0 + i * 100 - 6} ${top}L${x0 + i * 100 + 50} ${top - 46}L${x0 + i * 100 + 106} ${top}Z" fill="${roofC}"/>`); for (let i = 1; i < 3; i++) o.push(`<path d="M${x0 + i * 100} ${top}V${base}" stroke="#0004" stroke-width="3"/>`); }
  else o.push(`<path d="M${x0 - 14} ${top}L${x0 + wide / 2} ${top - (k === 'dacha' ? 60 : 70)}L${x0 + wide + 14} ${top}Z" fill="${roofC}"/>`);
  if (roof.tier === 0 || roof.cond < 30) o.push(`<path d="M${x0 + wide * 0.3} ${top - 20}l10 6l-4 8" stroke="#2a2a2a" stroke-width="3" fill="none"/>`);
  if (k === 'mansion') for (let i = 0; i < 4; i++) o.push(`<rect x="${x0 + wide / 2 - 70 + i * 44}" y="${top}" width="10" height="${fl * fh}" fill="#fff" stroke="#0002"/>`);
  const cols = Math.floor(wide / 50);
  for (let f = 0; f < fl; f++) for (let c = 0; c < cols; c++) {
    if (f === fl - 1 && c === Math.floor(cols / 2)) continue;
    const x = x0 + 14 + c * ((wide - 28) / cols), y = top + f * fh + 14;
    const ww = (wide - 28) / cols - 14;
    o.push(`<rect x="${x}" y="${y}" width="${ww}" height="${k === 'villa' ? 40 : 32}" fill="${h.sys.windows?.ok ? '#9fd0ef' : '#6c7a80'}" stroke="#fff" stroke-width="3"/>`);
    if (!h.sys.windows?.ok) o.push(`<path d="M${x + 4} ${y + 6}l${ww - 8} 20" stroke="#fff6" stroke-width="2"/>`);
  }
  const dx = x0 + wide / 2 - 14;
  o.push(`<rect x="${dx}" y="${base - 46}" width="28" height="46" fill="#6b4f2a"/><circle cx="${dx + 22}" cy="${base - 22}" r="2" fill="#ffd166"/>`);
  if (yd.tier >= 2) o.push(`<path d="M${dx + 14} ${base}L${dx - 10} ${H}H${dx + 40}Z" fill="#cdbfa6"/>`);
  // забор
  const fc = yd.tier === 0 ? '#7a6a52' : yd.tier >= 3 ? '#3a3a3a' : '#a07a4a';
  for (let i = 0; i < 40; i++) { const x = i * 10; if (x > x0 - 20 && x < x0 + wide + 20) continue; o.push(`<rect x="${x}" y="${H - 58 + (yd.tier === 0 ? (i % 3) * 3 : 0)}" width="6" height="24" fill="${fc}" transform="rotate(${yd.tier === 0 ? (i % 4) - 2 : 0} ${x} ${H - 40})"/>`); }
  return o.join('');
}

export { esc };
