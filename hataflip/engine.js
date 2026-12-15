// ХатаФлип — игровая логика. Без DOM, чтобы гонять в node.
import {
  TIERS, TIER_Q, STYLES, PICK_STYLES, SLOTS, ROOM_KINDS, SYSTEMS, DISTRICTS, HOUSE_TYPES, CREWS, LEVELS,
  GOAL, START_CASH, LIVING_COST, WEEK_RATE,
} from './data.js';

const BUYERS = [
  { name: 'Молодая семья', style: 'scandi', love: 'Увидели Сканди и сразу представили тут ребёнка — накинули сверху.' },
  { name: 'IT-шник на удалёнке', style: 'loft', love: 'Кирпич и бетон! Сказал «вайб» четыре раза и поднял цену.' },
  { name: 'Дама с собачкой', style: 'classic', love: 'Лепнина её покорила. Платит больше, лишь бы собачке было красиво.' },
  { name: 'Минималист-йог', style: 'minimal', love: 'Пустота и белые стены — его стихия. Доплачивает за дзен.' },
  { name: 'Крипто-инвестор', style: 'hitech', love: 'Хай-тек, подсветка, умный дом — «беру, бро», плюс сверху.' },
  { name: 'Художница', style: 'boho', love: 'Бохо! Макраме! Платит сверх, обнимая стены.' },
  { name: 'Депутат', rich: true },
  { name: 'Сын маминой подруги', mom: true },
  { name: 'Обычный покупатель' },
  { name: 'Обычный покупатель' },
];
const STREETS = ['ул. Ленина', 'ул. Строителей', 'пр. Мира', 'ул. Гагарина', 'ул. Садовая', 'Заводской пр.', 'ул. Лесная', 'ул. Космонавтов', 'Сиреневый б-р', 'ул. Победы', 'Тупиковый пер.', 'ул. Набережная'];
const PROFILES = [
  { key: 'ruin', name: 'Убитая в хлам', w: 3, tiers: [0.7, 0.3, 0], cond: [5, 30], broken: 0.6, disc: 0.9 },
  { key: 'granny', name: 'Бабушкин вариант', w: 4, tiers: [0.45, 0.5, 0.05], cond: [20, 50], broken: 0.45, disc: 0.96 },
  { key: 'cosm', name: 'Косметика 2007 года', w: 2, tiers: [0.1, 0.6, 0.3], cond: [40, 75], broken: 0.25, disc: 1.02 },
];

export const round = (n, s = 1000) => Math.round(n / s) * s;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- RNG ----------
export function rnd(st) {
  let t = (st.seed = (st.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (st, a, b) => a + (b - a) * rnd(st);
const ri = (st, a, b) => Math.floor(rr(st, a, b + 1));
const pick = (st, arr) => arr[Math.floor(rnd(st) * arr.length)];
function wpick(st, entries) {
  const tot = entries.reduce((s, [, w]) => s + w, 0);
  let x = rnd(st) * tot;
  for (const [k, w] of entries) if ((x -= w) <= 0) return k;
  return entries[entries.length - 1][0];
}

// ---------- уровни / деньги ----------
export function levelIdx(xp) {
  let i = 0;
  LEVELS.forEach((l, k) => { if (xp >= l.xp) i = k; });
  return i;
}
export const lvl = (st) => levelIdx(st.xp) + 1;

export function log(st, t, kind = 'info') {
  st.log.unshift({ w: st.week, t, kind });
  if (st.log.length > 120) st.log.length = 120;
}

// ---------- генерация ----------
export function newGame(seed = (Date.now() % 2147483647) | 0) {
  const st = {
    v: 1, seed, week: 1, cash: START_CASH, debt: 0, xp: 0, skill: 0,
    market: 1, matIdx: 1, trend: 'scandi', trendUntil: 13, demand: 1,
    listings: [], owned: [], log: [], ach: {}, nextId: 1, bankrupt: 0, over: false, won: false,
    stats: { flips: 0, profit: 0, defects: 0, best: 0 },
  };
  st.trend = pick(st, PICK_STYLES);
  // стартовый рынок: гарантируем пару доступных вариантов
  st.listings.push(genHouse(st, 'dacha', 'prom'));
  st.listings.push(genHouse(st, 'khrush', 'prom', 'granny'));
  st.listings.push(genHouse(st, 'khrush', 'sleep'));
  while (st.listings.length < 6) st.listings.push(genHouse(st));
  log(st, `Стартуем! На кармане ${money(st.cash)}. Купи развалюху, сделай конфетку, продай подороже. Цель — ${money(GOAL)} капитала.`, 'good');
  return st;
}

export function genHouse(st, type, district, profKey) {
  const L = lvl(st);
  if (!type) {
    const pool = Object.entries(HOUSE_TYPES).filter(([, t]) => t.lvl <= L + 1).map(([k, t]) => [k, t.lvl <= L ? 3 : 1]);
    type = wpick(st, pool);
  }
  const T = HOUSE_TYPES[type];
  district = district || wpick(st, Object.entries(T.districts));
  const prof = PROFILES.find((p) => p.key === profKey) || wpick(st, PROFILES.map((p) => [p, p.w]));
  const rooms = T.rooms.map((r) => ({ ...r, area: +(r.w * r.h * T.cell).toFixed(1) }));
  const inner = rooms.reduce((s, r) => s + r.area, 0);
  if (T.house) {
    rooms.push({ name: 'Фасад и крыша', kind: 'ext', area: +inner.toFixed(1) });
    rooms.push({ name: 'Участок', kind: 'yard', area: T.plot });
  }
  for (const r of rooms) {
    r.slots = ROOM_KINDS[r.kind].map((k) => ({
      k,
      tier: wpick(st, prof.tiers.map((w, i) => [i, w])),
      style: 'sovok',
      cond: ri(st, prof.cond[0], prof.cond[1]),
      defect: false,
    }));
  }
  const sys = {};
  for (const k of T.sys) sys[k] = { ok: rnd(st) > (k === 'foundation' ? prof.broken * 0.35 : prof.broken), known: false };
  const h = {
    id: st.nextId++, type, district, profile: prof.name,
    addr: `${pick(st, STREETS)}, ${ri(st, 1, 140)}`,
    area: +inner.toFixed(1), rooms, sys,
    ttl: ri(st, 6, 12), inspected: false, haggles: 0,
    plan: {}, sysPlan: {}, reno: null, sale: null, staged: false, bonus: 0,
  };
  const seller = houseValue(st, h, { sellerView: true });
  h.asking = round(seller * rr(st, 0.95, 1.08) * prof.disc, 10000);
  return h;
}

// ---------- оценка ----------
function effQ(tier, exp) {
  const q = TIER_Q[tier];
  const qe = TIER_Q[exp];
  if (tier > exp) return qe + 0.15 * (q - qe);
  if (tier < exp && tier > 0) return q * 0.8;
  return q;
}
const KIND_W = { kitchen: 1.5, kitliv: 1.6, bath: 1.5, ext: 0.9, yard: 0.5, hall: 0.8, living: 1 };

export function landValue(st, h) {
  const T = HOUSE_TYPES[h.type];
  return T.house ? T.plot * T.ppm * DISTRICTS[h.district].mult * st.market * 0.02 : 0;
}

export function appraise(st, h, { sellerView = false } = {}) {
  const T = HOUSE_TYPES[h.type];
  const D = DISTRICTS[h.district];
  const qe = TIER_Q[D.exp];
  const notes = [];
  const rooms = [];
  let wsum = 0, ssum = 0, over = 0, under = 0, defects = 0, dirty = 0;
  const styleCount = {};
  let styled = 0;
  for (const r of h.rooms) {
    let s = 0;
    for (const sl of r.slots) {
      const q = effQ(sl.tier, D.exp) * (0.35 + 0.65 * sl.cond / 100) * (sl.defect ? 0.6 : 1);
      s += q;
      if (sl.tier > D.exp) over++;
      if (sl.tier > 0 && sl.tier < D.exp) under++;
      if (sl.defect) defects++;
      if (sl.cond < 40) dirty++;
      if (sl.tier > 0 && r.kind !== 'ext' && r.kind !== 'yard') {
        styleCount[sl.style] = (styleCount[sl.style] || 0) + 1;
        styled++;
      }
    }
    const score = Math.min(1.2, s / r.slots.length / qe);
    const w = (KIND_W[r.kind] || 1) * Math.sqrt(r.kind === 'yard' ? Math.min(r.area, h.area) : r.area);
    wsum += w;
    ssum += score * w;
    rooms.push({ name: r.name, score });
  }
  const base = ssum / wsum;
  let dom = null, domShare = 0;
  for (const [k, c] of Object.entries(styleCount)) if (c / styled > domShare) { dom = k; domShare = c / styled; }
  let cohesion = styled >= 3 ? (domShare - 0.6) * 0.25 : 0;
  if (dom === 'sovok') cohesion = Math.min(0, cohesion);
  const liked = dom && D.likes.includes(dom) && domShare >= 0.6 ? 0.04 : 0;
  const trend = dom && st.trend === dom && domShare >= 0.6 ? 0.04 : 0;
  let sysPen = 0;
  const broken = [];
  for (const [k, s] of Object.entries(h.sys)) {
    if (!s.ok && !(sellerView && !s.known)) { sysPen += SYSTEMS[k].pen; broken.push(k); }
  }
  const staged = h.staged ? 0.04 : 0;
  const norm = clamp(base + cohesion + liked + trend + staged + (h.bonus || 0) - sysPen, 0, 1.35);
  const grade = norm >= 1.1 ? 'S' : norm >= 0.95 ? 'A' : norm >= 0.8 ? 'B' : norm >= 0.62 ? 'C' : norm >= 0.45 ? 'D' : 'F';

  // комментарии оценщика
  if (broken.length) notes.push(['bad', `Коммуникации: ${broken.map((k) => SYSTEMS[k].name.toLowerCase()).join(', ')} — в ужасе. Покупатель это увидит, и ты увидишь скидку.`]);
  if (defects) notes.push(['bad', `Брак в ${defects} местах. Кто клал — пусть сам и живёт.`]);
  if (over >= 3) notes.push(['warn', `Перекапитализация: ${over} позиций дороже, чем просит район «${D.name}». Деньги в унитаз, хоть и золотой.`]);
  if (under >= 3) notes.push(['warn', `Для района «${D.name}» местами бедновато — ${under} позиций дешевле ожиданий.`]);
  if (dom === 'sovok' && styled >= 3) notes.push(['warn', 'Всё в стиле «Совок»: ковёр на стене, сервант, хрусталь. Ностальгия не продаётся.']);
  if (styled >= 3 && domShare < 0.6) notes.push(['warn', `Стилевой винегрет: ${Math.round(domShare * 100)}% одного стиля. Выглядит как ремонт на сдачу.`]);
  if (styled >= 3 && domShare >= 0.85 && dom !== 'sovok') notes.push(['good', `Цельный стиль «${STYLES[dom].name}». Глаз радуется.`]);
  if (liked) notes.push(['good', `«${STYLES[dom].name}» — ровно то, что любят в районе «${D.name}».`]);
  if (trend) notes.push(['good', `Попал в тренд сезона — «${STYLES[dom].name}». Хайпанул.`]);
  if (dirty >= 4) notes.push(['bad', `Грязь, облупленность, запах кошек. Половину хаты ещё жить невозможно.`]);
  if (staged) notes.push(['good', 'Хоумстейджинг: пледики, свечки, лимоны в вазе. Покупатели тают.']);
  if (h.bonus) notes.push(['good', 'Дизайнеры «Шёлка» навели лоск. Плинтуса поют.']);
  if (!notes.length) notes.push(['info', norm > 0.8 ? 'Придраться не к чему. Даже обидно.' : 'Ни рыба ни мясо.']);

  return { norm, grade, base, cohesion, liked, trend, sysPen, broken, dom, domShare, rooms, notes, over, under, defects };
}

export function houseValue(st, h, opt = {}) {
  const a = opt.appr || appraise(st, h, opt);
  const T = HOUSE_TYPES[h.type];
  const D = DISTRICTS[h.district];
  const factor = 0.55 + 0.6 * a.norm;
  return round(h.area * T.ppm * D.mult * st.market * factor + landValue(st, h));
}

// дом «как будто план выполнен идеально»
export function projected(h) {
  const c = structuredClone(h);
  for (const [key, p] of Object.entries(h.plan)) {
    const [r, s] = key.split('-').map(Number);
    Object.assign(c.rooms[r].slots[s], { tier: p.tier, style: p.style, cond: 100, defect: false });
  }
  for (const k of Object.keys(h.sysPlan)) if (c.sys[k]) c.sys[k].ok = true;
  return c;
}

// ---------- смета ----------
export function crewSpeed(st, h, ck) {
  const C = CREWS[ck];
  return C.speed * (1 + h.area / 100) * (ck === 'diy' ? 1 + 0.1 * st.skill : 1);
}

export function slotCost(st, h, room, slotKey, tier, style, ck) {
  const S = SLOTS[slotKey];
  const u = S.unit(room, h);
  const mat = S.mat[tier] * u * (STYLES[style]?.cost || 1) * st.matIdx;
  const labor = S.labor * u * CREWS[ck].labor * (tier >= 3 ? 1.3 : 1);
  return { mat, labor, total: round(mat + labor, 100), pts: S.pts * u };
}

export function planJobs(st, h, ck) {
  const jobs = [];
  for (const [key, p] of Object.entries(h.plan)) {
    const [r, s] = key.split('-').map(Number);
    const room = h.rooms[r];
    const sl = room.slots[s];
    const c = slotCost(st, h, room, sl.k, p.tier, p.style, ck);
    jobs.push({ kind: 'slot', r, s, tier: p.tier, style: p.style, cost: c.total, pts: c.pts, label: `${room.name}: ${SLOTS[sl.k].name.toLowerCase()} → ${TIERS[p.tier].toLowerCase()}` });
  }
  for (const k of Object.keys(h.sysPlan)) {
    const S = SYSTEMS[k];
    const labor = CREWS[ck].labor;
    jobs.push({ kind: 'sys', key: k, cost: round(S.cost(h.area) * (HOUSE_TYPES[h.type].sysMul || 1) * st.matIdx * (0.55 + 0.45 * labor), 100), pts: S.pts(h.area), label: `${S.name}: под замену` });
  }
  // сначала коммуникации, потом черновое, потом чистовое
  const order = { sys: 0, ceiling: 1, walls: 2, floor: 3, bath: 4, kitchen: 5, facade: 6, roof: 6, yard: 7, furniture: 8 };
  jobs.sort((a, b) => order[a.kind === 'sys' ? 'sys' : h.rooms[a.r].slots[a.s].k] - order[b.kind === 'sys' ? 'sys' : h.rooms[b.r].slots[b.s].k]);
  const total = jobs.reduce((s, j) => s + j.cost, 0);
  const pts = jobs.reduce((s, j) => s + j.pts, 0);
  const weeks = pts ? Math.ceil(pts / crewSpeed(st, h, ck)) : 0;
  return { jobs, total, pts, weeks };
}

export function defectChance(st, ck, tier) {
  const C = CREWS[ck];
  let p = C.defect;
  if (ck === 'diy') p = Math.max(0.05, p - st.skill * 0.025) + (tier >= 3 ? 0.2 : 0);
  return p;
}

// ---------- кредит / капитал ----------
export function ownedValue(st) {
  return st.owned.reduce((s, h) => s + houseValue(st, h), 0);
}
export function creditLimit(st, extra = 0) {
  return round(0.5 * (ownedValue(st) + extra) + 1_000_000 * lvl(st), 10000);
}
export const netWorth = (st) => st.cash + ownedValue(st) - st.debt;

// ---------- действия ----------
const find = (arr, id) => arr.find((h) => h.id === id);
const fail = (msg) => ({ ok: false, msg });

export const inspectCost = (h) => Math.max(20000, round(h.asking * 0.01));

export function inspect(st, id) {
  const h = find(st.listings, id);
  if (!h || h.inspected) return fail('Уже осмотрено');
  if (HOUSE_TYPES[h.type].lvl > lvl(st)) return fail('Сначала дорасти до этого уровня');
  const cost = inspectCost(h);
  if (st.cash < cost) return fail('Даже на осмотр денег нет, позорище');
  st.cash -= cost;
  h.inspected = true;
  for (const s of Object.values(h.sys)) s.known = true;
  const bad = Object.entries(h.sys).filter(([, s]) => !s.ok).map(([k]) => SYSTEMS[k].name.toLowerCase());
  const msg = bad.length ? `Инженер нашёл: ${bad.join(', ')}. Продавец делает вид, что впервые слышит.` : 'Инженер всё облазил — коммуникации живые. Редкость!';
  log(st, `Осмотр ${h.addr} (${money(cost)}). ${msg}`, bad.length ? 'warn' : 'good');
  return { ok: true, msg };
}

export function haggle(st, id) {
  const h = find(st.listings, id);
  if (!h) return fail('Объявление снято');
  if (h.haggles >= 2) return fail('Продавец уже трубку не берёт');
  if (HOUSE_TYPES[h.type].lvl > lvl(st)) return fail('Сначала дорасти до этого уровня');
  h.haggles++;
  const broken = h.inspected ? Object.values(h.sys).filter((s) => !s.ok).length : 0;
  const p = 0.45 + broken * 0.08;
  if (rnd(st) < p) {
    const d = rr(st, 0.02, 0.05 + broken * 0.025);
    h.asking = round(h.asking * (1 - d), 10000);
    const msg = `Выторговал ${Math.round(d * 100)}%! Новая цена ${money(h.asking)}.${broken ? ' Ржавые трубы — лучший аргумент.' : ''}`;
    log(st, `Торг за ${h.addr}: ${msg}`, 'good');
    return { ok: true, msg };
  }
  if (rnd(st) < 0.3) {
    st.listings = st.listings.filter((x) => x !== h);
    const msg = 'Продавец обиделся и снял объявление. «Хамло!» — сказал он.';
    log(st, `Торг за ${h.addr}: ${msg}`, 'bad');
    return { ok: false, msg, gone: true };
  }
  h.asking = round(h.asking * 1.03, 10000);
  const msg = `Не прокатило. Продавец поднял цену до ${money(h.asking)} из вредности.`;
  log(st, `Торг за ${h.addr}: ${msg}`, 'warn');
  return { ok: false, msg };
}

export function buyQuote(st, id) {
  const h = find(st.listings, id);
  const total = round(h.asking * 1.02);
  const short = Math.max(0, total - st.cash);
  const room = creditLimit(st, houseValue(st, h)) - st.debt;
  return { total, short, canCash: short === 0, canCredit: short > 0 && short <= room, room };
}

export function buy(st, id) {
  const h = find(st.listings, id);
  if (!h) return fail('Объявление уже снято');
  const T = HOUSE_TYPES[h.type];
  if (T.lvl > lvl(st)) return fail(`Нужен уровень ${T.lvl}. Банк над тобой посмеялся.`);
  const q = buyQuote(st, id);
  if (!q.canCash && !q.canCredit) return fail('Не хватает денег даже с кредитом. Иди подработай.');
  if (q.short) { st.debt += q.short; st.cash += q.short; }
  st.cash -= q.total;
  st.listings = st.listings.filter((x) => x !== h);
  h.boughtFor = q.total;
  h.spent = 0;
  h.boughtWeek = st.week;
  h.start = { value: houseValue(st, h), grade: appraise(st, h).grade };
  const surprise = Object.entries(h.sys).filter(([k, s]) => !s.ok && !s.known).map(([k]) => SYSTEMS[k].name.toLowerCase());
  for (const s of Object.values(h.sys)) s.known = true;
  st.owned.push(h);
  log(st, `Купил ${T.acc} на ${h.addr} за ${money(q.total)}${q.short ? ` (в кредит ${money(q.short)})` : ''}.`, 'good');
  if (surprise.length) log(st, `Сюрприз при вскрытии: ${surprise.join(', ')}. Надо было осмотр заказывать, экономист.`, 'bad');
  ach(st, 'first', 'Первая хата', 'Купил свой первый объект');
  return { ok: true, msg: `Ключи твои!${surprise.length ? ` А ещё сюрприз: ${surprise.join(', ')}.` : ''}`, h };
}

export function setPlan(st, id, r, s, tier, style) {
  const h = find(st.owned, id);
  if (!h || h.reno || h.sale) return fail('Сейчас нельзя');
  const key = `${r}-${s}`;
  if (tier === null || tier === 0) delete h.plan[key];
  else h.plan[key] = { tier, style: style || 'scandi' };
  return { ok: true };
}

export function preset(st, id, tier, style, onlyWorse = true) {
  const h = find(st.owned, id);
  if (!h || h.reno || h.sale) return fail('Сейчас нельзя');
  h.rooms.forEach((room, r) => room.slots.forEach((sl, s) => {
    const key = `${r}-${s}`;
    if (tier === 0) { delete h.plan[key]; return; }
    if (onlyWorse && sl.tier >= tier && sl.cond >= 80 && !sl.defect && (sl.style === style || room.kind === 'ext' || room.kind === 'yard')) { delete h.plan[key]; return; }
    h.plan[key] = { tier, style };
  }));
  if (tier > 0) for (const [k, sy] of Object.entries(h.sys)) if (!sy.ok) h.sysPlan[k] = true;
  if (tier === 0) h.sysPlan = {};
  return { ok: true };
}

export function toggleSys(st, id, k) {
  const h = find(st.owned, id);
  if (!h || h.reno || h.sale) return fail('Сейчас нельзя');
  if (h.sysPlan[k]) delete h.sysPlan[k];
  else h.sysPlan[k] = true;
  return { ok: true };
}

export function startReno(st, id, ck) {
  const h = find(st.owned, id);
  if (!h || h.reno || h.sale) return fail('Сейчас нельзя');
  const C = CREWS[ck];
  if (C.lvl > lvl(st)) return fail(`«${C.name}» с такими как ты не работают (нужен ур. ${C.lvl})`);
  if (ck === 'diy' && st.owned.some((x) => x.reno?.crew === 'diy')) return fail('Ты один, а стройка уже идёт. Сначала закончи ту.');
  const p = planJobs(st, h, ck);
  if (!p.jobs.length) return fail('План пустой. Ремонт силой мысли не делается.');
  if (st.cash < p.total) {
    const room = creditLimit(st) - st.debt;
    const short = p.total - st.cash;
    if (short > room) return fail(`Не хватает ${money(short)}. Банк больше не даёт.`);
    st.debt += short;
    st.cash += short;
    log(st, `Взял в кредит ${money(short)} на ремонт.`, 'warn');
  }
  st.cash -= p.total;
  h.spent += p.total;
  let acc = 0;
  h.reno = { crew: ck, jobs: p.jobs.map((j) => ({ ...j, at: (acc += j.pts), done: false })), total: p.pts, progress: 0, weeks: p.weeks };
  h.plan = {};
  h.sysPlan = {};
  h.staged = false;
  log(st, `«${C.name}» зашли на ${h.addr}. Смета ${money(p.total)}, ~${p.weeks} нед.`, 'info');
  return { ok: true, msg: `Погнали! ~${p.weeks} нед.` };
}

export const stageCost = (st, h) => round(houseValue(st, h) * 0.012 + 20000);
export function stage(st, id) {
  const h = find(st.owned, id);
  if (!h || h.reno || h.staged) return fail('Сейчас нельзя');
  const cost = stageCost(st, h);
  if (st.cash < cost) return fail('Даже на пледики денег нет');
  st.cash -= cost;
  h.spent += cost;
  h.staged = true;
  log(st, `Хоумстейджинг на ${h.addr} за ${money(cost)}. Лимоны в вазе, плед на диване.`, 'good');
  return { ok: true };
}

export function listForSale(st, id, price) {
  const h = find(st.owned, id);
  if (!h || h.reno) return fail('Сначала доделай ремонт');
  h.sale = { price: round(price, 10000), offer: null, weeks: 0 };
  log(st, `Выставил ${h.addr} за ${money(h.sale.price)}.`, 'info');
  return { ok: true };
}
export function unlist(st, id) {
  const h = find(st.owned, id);
  if (h) h.sale = null;
  return { ok: true };
}

function closeSale(st, h, gross, how) {
  const fee = round(gross * 0.03);
  const net = gross - fee;
  st.cash += net;
  const profit = net - h.boughtFor - h.spent;
  const a = appraise(st, h);
  st.owned = st.owned.filter((x) => x !== h);
  st.stats.flips++;
  st.stats.profit += profit;
  st.stats.best = Math.max(st.stats.best, profit);
  const gb = { S: 6, A: 4, B: 2, C: 1, D: 0, F: 0 }[a.grade];
  const before = lvl(st);
  const xpGain = Math.round((Math.max(0, profit / 200000) + gb) * 10) / 10;
  st.xp += xpGain;
  st.xp = Math.round(st.xp * 10) / 10;
  log(st, `${how} ${h.addr} за ${money(gross)} (риелтору ${money(fee)}). ${profit >= 0 ? 'Прибыль' : 'Убыток'}: ${money(Math.abs(profit))}. Оценка ремонта: ${a.grade}.`, profit >= 0 ? 'good' : 'bad');
  if (lvl(st) > before) log(st, `Новый уровень: ${LEVELS[lvl(st) - 1].name}! Открылись новые объекты${lvl(st) === 2 || lvl(st) === 4 ? ' и бригады' : ''}.`, 'good');
  if (a.grade === 'S') ach(st, 'clean', 'Чистая работа', 'Продал объект с оценкой S');
  if (profit < 0) ach(st, 'loss', 'Благотворитель', 'Продал себе в убыток');
  if (profit >= 5_000_000) ach(st, 'big', 'Жирный куш', 'Заработал 5 млн на одном объекте');
  return { ok: true, profit, grade: a.grade, deal: { addr: h.addr, type: h.type, gross, fee, bought: h.boughtFor, spent: h.spent, profit, grade: a.grade, start: h.start, xpGain, lvlUp: lvl(st) > before, weeks: st.week - h.boughtWeek, house: h } };
}

export function acceptOffer(st, id) {
  const h = find(st.owned, id);
  if (!h?.sale?.offer) return fail('Оффера нет');
  return closeSale(st, h, h.sale.offer, 'Продал');
}

export function quickSell(st, id) {
  const h = find(st.owned, id);
  if (!h || h.reno) return fail('Сначала доделай ремонт');
  return closeSale(st, h, round(houseValue(st, h) * 0.82, 10000), 'Слил перекупу');
}

export function borrow(st, amt) {
  const room = creditLimit(st) - st.debt;
  amt = Math.min(amt, room);
  if (amt <= 0) return fail('Банк говорит «нет». Лимит исчерпан.');
  st.debt += amt;
  st.cash += amt;
  log(st, `Взял в банке ${money(amt)}. Ставка ${(WEEK_RATE * 100).toFixed(2)}% в неделю.`, 'warn');
  return { ok: true };
}
export function repay(st, amt) {
  amt = Math.min(amt, st.debt, Math.max(0, st.cash));
  if (amt <= 0) return fail('Нечем гасить');
  st.debt -= amt;
  st.cash -= amt;
  log(st, `Погасил ${money(amt)} долга. Банкир всплакнул.`, 'good');
  return { ok: true };
}

function ach(st, key, name, desc) {
  if (st.ach[key]) return;
  st.ach[key] = { name, desc, w: st.week };
  log(st, `Достижение: «${name}» — ${desc}.`, 'ach');
}

// ---------- ход ----------
const HOUSE_EVENTS = [
  { p: 0.02, apt: true, f: (st, h) => { const r = pick(st, h.rooms); for (const s of r.slots) s.cond = Math.max(5, s.cond - 40); return [`Соседи сверху затопили ${r.name.toLowerCase()} на ${h.addr}. Потолок теперь в разводах.`, 'bad']; } },
  { p: 0.015, f: (st, h) => { const n = round(rr(st, 20000, 120000)); st.cash += n; return [`На ${h.addr} в стене нашли заначку — ${money(n)} в банке из-под огурцов!`, 'good']; } },
  { p: 0.02, house: true, f: (st, h) => { const y = h.rooms.find((r) => r.kind === 'yard'); if (y) for (const s of y.slots) s.cond = Math.max(5, s.cond - 30); return [`На участке ${h.addr} соседский бульдозерист «срезал угол». Газону конец.`, 'bad']; } },
];

HOUSE_EVENTS.push(
  { p: 0.03, reno: true, f: (st, h) => { h.reno.progress -= crewSpeed(st, h, h.reno.crew); return [`Бригадир на ${h.addr} ушёл в запой на День строителя. Неделя коту под хвост.`, 'bad']; } },
  { p: 0.02, reno: true, f: (st, h) => { h.reno.progress += crewSpeed(st, h, h.reno.crew) * 0.5; return [`Сосед-пенсионер с ${h.addr} принёс пирожки. Бригада пашет как не в себя.`, 'good']; } },
  { p: 0.015, reno: true, f: (st, h) => { const r = h.rooms.find((x) => x.slots.some((s) => s.k === 'floor' && s.tier < 3)); if (!r) return ['Бригада искала клад под полом. Не нашла.', 'info']; const s = r.slots.find((x) => x.k === 'floor'); Object.assign(s, { tier: 3, cond: 85, style: 'classic' }); return [`Под линолеумом на ${h.addr} нашли паркет 1956 года! ${r.name}: пол теперь премиум, бесплатно.`, 'good']; } },
  { p: 0.02, sale: true, f: (st, h) => { h.blog = true; return [`Блогер снял рилс «до/после» про ${h.addr}. Покупатели выстроились — офферы +3%.`, 'good']; } },
  { p: 0.012, apt: true, f: (st, h) => { const n = round(rr(st, 30000, 90000)); st.cash -= n; h.spent += n; return [`Управляйка внезапно меняет стояки в ${h.addr}. За твой счёт, разумеется: ${money(n)}.`, 'bad']; } },
  { p: 0.01, f: (st, h) => [`В ${h.addr} живёт кот прежних хозяев и отказывается съезжать. Идёт в комплекте.`, 'info'] },
);

export function nextWeek(st) {
  if (st.over) return;
  st.week++;
  const events = [];
  // рынок
  st.market = clamp(st.market + (1 - st.market) * 0.06 + (rnd(st) - 0.5) * 0.03, 0.7, 1.4);
  st.matIdx = clamp(st.matIdx + (1 - st.matIdx) * 0.05 + (rnd(st) - 0.5) * 0.02, 0.8, 1.4);
  const roll = rnd(st);
  if (roll < 0.012) { st.market *= 0.86; log(st, 'КРИЗИС! Рынок рухнул на 14%. Риелторы плачут в курилке.', 'bad'); }
  else if (roll < 0.024) { st.market *= 1.1; log(st, 'Ипотечный бум! Цены +10%, все бегут покупать.', 'good'); }
  else if (roll < 0.034) { st.matIdx *= 1.1; log(st, 'Стройматериалы подорожали на 10%. Цемент теперь по цене икры.', 'warn'); }
  else if (roll < 0.042) { st.matIdx *= 0.93; log(st, 'Распродажа в строймаркете: материалы −7%.', 'good'); }
  if (st.week >= st.trendUntil) {
    const old = st.trend;
    st.trend = pick(st, PICK_STYLES.filter((k) => k !== old));
    st.trendUntil = st.week + ri(st, 10, 16);
    log(st, `Новый тренд в дизайне: «${STYLES[st.trend].name}». Блогеры уже снимают рилсы.`, 'info');
  }
  // объекты
  for (const h of [...st.owned]) {
    const T = HOUSE_TYPES[h.type];
    const hold = round(houseValue(st, h) * 0.0005 + h.area * 30, 100);
    st.cash -= hold;
    h.spent += hold;
    if (h.reno) {
      const R = h.reno;
      R.progress += crewSpeed(st, h, R.crew);
      for (const j of R.jobs) {
        if (j.done || j.at > R.progress) continue;
        j.done = true;
        if (j.kind === 'sys') { h.sys[j.key].ok = true; continue; }
        const sl = h.rooms[j.r].slots[j.s];
        const bad = rnd(st) < defectChance(st, R.crew, j.tier);
        Object.assign(sl, { tier: j.tier, style: j.style, cond: bad ? ri(st, 45, 65) : 100, defect: bad });
        if (bad) {
          st.stats.defects++;
          log(st, `Брак! ${j.label} на ${h.addr} — криво. ${pick(st, ['«Так и было», — говорит бригадир.', '«Это авторский замысел».', 'Уровень показывает 15 градусов.', '«Нормально, на обоях не видно».'])}`, 'bad');
          if (st.stats.defects >= 5) ach(st, 'defects', 'Бракодел', 'Собрал 5 косяков от бригад');
        }
      }
      if (R.crew === 'hack' && rnd(st) < 0.05) {
        const n = round(h.spent * 0.03);
        st.cash -= n; h.spent += n;
        log(st, `«Халтура» «потеряла» материалов на ${money(n)}. Зато у бригадира новая баня.`, 'bad');
      }
      if (R.jobs.every((j) => j.done)) {
        if (R.crew === 'atelier') h.bonus = 0.04;
        if (R.crew === 'diy') st.skill = Math.min(10, Math.round((st.skill + R.total / 250) * 10) / 10);
        h.reno = null;
        const a = appraise(st, h);
        log(st, `Ремонт на ${h.addr} закончен! Оценщик ставит ${a.grade}, стоимость ~${money(houseValue(st, h, { appr: a }))}.`, 'done');
        if (R.crew === 'diy') ach(st, 'diy', 'Золотые руки', 'Закончил ремонт своими силами');
        if (h.district === 'prom' && h.rooms.some((r) => r.slots.some((x) => x.tier === 4))) ach(st, 'overcap', 'Мрамор в промзоне', 'Вбухал люкс туда, где его никто не оценит');
      }
    }
    if (h.sale) {
      h.sale.weeks++;
      h.sale.offer = null;
      const V = houseValue(st, h);
      const ratio = h.sale.price / V;
      const pOffer = clamp(0.7 - (ratio - 1) * 3, 0.04, 0.95) * clamp(st.market, 0.6, 1.3);
      if (rnd(st) < pOffer) {
        const raw = ratio <= 1 ? h.sale.price * rr(st, 0.97, 1) : V * rr(st, 0.93, 1.05);
        const B = pick(st, BUYERS);
        const a = appraise(st, h);
        let k = 1, why = '';
        if (B.style && a.dom === B.style && a.domShare >= 0.6) { k = 1.07; why = ` ${B.love}`; }
        else if (B.rich && a.over >= 4) { k = 1.05; why = ' Ценит «дорого-богато» — доплачивает за понты.'; }
        else if (B.mom && rnd(st) < 0.5) { k = 0.95; why = ' Пришёл с мамой. Мама против ламината, сбили цену.'; }
        if (h.blog) k += 0.03;
        h.sale.offer = round(Math.min(h.sale.price * (k > 1 ? k : 1), raw * k), 10000);
        h.sale.who = B.name;
        log(st, `${B.name} предлагает за ${h.addr} ${money(h.sale.offer)}.${why} Ждёт ответа до конца недели.`, 'offer');
      }
    }
    for (const e of HOUSE_EVENTS) {
      if (e.apt && T.house) continue;
      if (e.house && !T.house) continue;
      if (e.reno && !h.reno) continue;
      if (e.sale && (!h.sale || h.blog)) continue;
      if (rnd(st) < e.p) { const [t, k] = e.f(st, h); log(st, t, k); }
    }
  }
  st.cash -= LIVING_COST;
  const interest = round(st.debt * WEEK_RATE, 100);
  st.cash -= interest;
  // объявления
  for (const h of st.listings) h.ttl--;
  st.listings = st.listings.filter((h) => h.ttl > 0);
  if (st.listings.length < 7 && rnd(st) < 0.45) st.listings.push(genHouse(st));
  while (st.listings.length < 4) st.listings.push(genHouse(st));
  // деньги
  if (st.cash < 0) {
    const room = creditLimit(st) - st.debt;
    const need = -st.cash + 50000;
    if (room >= need) {
      st.debt += need; st.cash += need;
      log(st, `Деньги кончились — банк автоматом выдал ${money(need)}. Проценты капают.`, 'warn');
      st.bankrupt = 0;
    } else if (st.owned.some((h) => !h.reno)) {
      const h = st.owned.filter((x) => !x.reno).sort((a, b) => houseValue(st, a) - houseValue(st, b))[0];
      closeSale(st, h, round(houseValue(st, h) * 0.75, 10000), 'Банк забрал за долги и продал');
      log(st, `Денег ноль, кредита нет — банк сам слил ${h.addr} за 75% цены. Обидно, но живой.`, 'bad');
      st.bankrupt = 0;
    } else {
      st.bankrupt++;
      log(st, `Ты в минусе, банк не даёт. Коллекторы звонят (${st.bankrupt}/4). Продавай что-нибудь, срочно!`, 'bad');
      if (st.bankrupt >= 4) { st.over = true; log(st, 'БАНКРОТ. Коллекторы забрали всё, включая кота.', 'bad'); }
    }
  } else st.bankrupt = 0;
  const nw = netWorth(st);
  if (nw >= 10_000_000) ach(st, 'mil10', 'Десятка', 'Капитал 10 млн');
  if (nw >= 30_000_000) ach(st, 'mil30', 'Тридцатка', 'Капитал 30 млн');
  if (!st.won && nw >= GOAL) { st.won = true; ach(st, 'goal', 'Магнат', `Капитал ${money(GOAL)}`); }
  return events;
}

export function money(n) {
  const neg = n < 0;
  n = Math.abs(n);
  let s;
  if (n >= 999500) s = (n / 1e6).toFixed(n >= 1e8 ? 0 : n >= 1e7 ? 1 : 2).replace('.', ',') + ' млн ₽';
  else if (n >= 1e3) s = Math.round(n / 1e3) + ' тыс ₽';
  else s = Math.round(n) + ' ₽';
  return (neg ? '−' : '') + s;
}
