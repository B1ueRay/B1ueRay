// ХатаФлип — интерфейс.
import { TIERS, STYLES, PICK_STYLES, SLOTS, SYSTEMS, DISTRICTS, HOUSE_TYPES, CREWS, LEVELS, GOAL, WEEK_RATE } from './data.js';
import * as E from './engine.js';
import { plan as drawPlan, facade, esc } from './art.js';

const KEY = 'hataflip.v1';
const $ = (s) => document.querySelector(s);
const M = E.money;
let st;
const ui = { tut: true, tab: 'market', house: null, room: 0, crew: {}, price: {}, tier: 2, style: 'scandi', modal: null, toast: null };

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      const okArr = (x) => Array.isArray(x);
      const okNum = (x) => typeof x === 'number' && Number.isFinite(x);
      if (s && s.v === 1 && okArr(s.listings) && okArr(s.owned) && okArr(s.log) && okNum(s.cash) && okNum(s.debt) && okNum(s.week) && okNum(s.xp) && s.stats && s.ach) return s;
    }
  } catch {}
  return null;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {}
}

// ---------- общие куски ----------
const chip = (t, cls = '') => `<span class="chip ${cls}">${t}</span>`;
const gradeBadge = (g) => `<b class="grade g${g}">${g}</b>`;
const btn = (label, act, attrs = '', cls = '') => `<button class="${cls}" data-act="${act}" ${attrs}>${label}</button>`;
const findOwned = (id) => st.owned.find((h) => h.id === id);
const pct = (x) => `${Math.round(x * 100)}%`;

function header() {
  const L = E.lvl(st);
  const cur = LEVELS[L - 1], nxt = LEVELS[L];
  const xpPart = nxt ? (st.xp - cur.xp) / (nxt.xp - cur.xp) : 1;
  const nw = E.netWorth(st);
  const mk = st.market;
  const reno = st.owned.some((h) => h.reno);
  return `
  <div class="bar">
    <div class="logo">Хата<span>Флип</span></div>
    <div class="stats">
      <div class="stat"><small>Наличка</small><b class="${st.cash < 0 ? 'neg' : ''}">${M(st.cash)}</b></div>
      <div class="stat"><small>Долг</small><b>${M(st.debt)}</b></div>
      <div class="stat"><small>Капитал</small><b>${M(nw)}</b></div>
      <div class="stat"><small>Неделя</small><b>${st.week}</b></div>
      <div class="stat lvl"><small>Ур. ${L} · ${cur.name}</small><span class="xp"><i style="width:${pct(Math.min(1, xpPart))}"></i></span></div>
    </div>
    <div class="turn">
      ${btn('Следующая неделя', 'next', st.over ? 'disabled' : '', 'primary')}
      ${btn(reno ? 'Мотать до конца ремонта' : 'Мотать до события', 'skip', st.over ? 'disabled' : '', 'ghost')}
    </div>
  </div>
  <div class="ticker">
    ${chip(`Рынок ${mk >= 1 ? '▲' : '▼'} ${Math.round(mk * 100)}`, mk >= 1 ? 'up' : 'down')}
    ${chip(`Материалы ${Math.round(st.matIdx * 100)}`, st.matIdx > 1.03 ? 'down' : '')}
    ${chip(`Тренд: ${STYLES[st.trend].name}`, 'hot')}
    <span class="goal" title="Цель — ${M(GOAL)}"><span>До цели ${M(GOAL)}</span><i style="width:${pct(Math.max(0, Math.min(1, nw / GOAL)))}"></i></span>
  </div>`;
}

function tutorial() {
  if (!ui.tut || st.stats.flips > 0 || st.over) return '';
  const h = st.owned[0];
  let t;
  if (!h) t = 'Шаг 1 из 5. Выбери хату на рынке. На карточке видно, сколько она будет стоить после ремонта под район и сколько можно наварить. Закажи осмотр — иначе скрытые косяки труб и проводки станут твоим сюрпризом. Для начала бери «Бабушкин вариант» в промзоне — дёшево и сердито.';
  else if (h.reno) t = 'Шаг 4 из 5. Бригада работает. Жми «Мотать до конца ремонта» — время летит, деньги на содержание капают.';
  else if (h.sale) t = 'Шаг 5 из 5. Ждём покупателя. Мотай недели — когда придёт оффер, жми «Продать». Покупатели любят разные стили: попал во вкус — доплатят.';
  else if (h.start && E.appraise(st, h).grade !== h.start.grade && !Object.keys(h.plan).length) t = 'Шаг 5 из 5. Ремонт готов! Внизу справа — «Продажа»: поставь цену около оценки и жми «Выставить». Хоумстейджинг добавит пару процентов.';
  else if (!Object.keys(h.plan).length) t = `Шаг 2 из 5. Район «${DISTRICTS[h.district].name}» ждёт отделку уровня «${TIERS[DISTRICTS[h.district].exp]}» — выше почти не окупится, ниже — срежут цену. В «Смете» выбери «Весь дом: ${TIERS[DISTRICTS[h.district].exp]}», любимый стиль района (${DISTRICTS[h.district].likes.map((x) => STYLES[x].name).join(', ')}) и жми «Применить».`;
  else t = 'Шаг 3 из 5. Глянь прогноз прибыли внизу сметы. Если зелёный — выбирай бригаду и жми «Начать ремонт». Тыкай комнаты на плане, чтобы точечно поменять отделку.';
  return `<div class="tut"><b>Палыч подсказывает</b><p>${t}</p>${btn('Скрыть подсказки', 'tutoff', '', 'ghost sm')}</div>`;
}

function tabs() {
  const t = [['market', 'Рынок', st.listings.length], ['own', 'Мои объекты', st.owned.length], ['bank', 'Банк и статы', ''], ['log', 'Журнал', '']];
  return `<nav class="tabs">${t.map(([k, n, c]) => `<button data-act="tab" data-k="${k}" class="${ui.tab === k ? 'on' : ''}">${n}${c !== '' ? ` <em>${c}</em>` : ''}</button>`).join('')}</nav>`;
}

// ---------- рынок ----------
// грубая прикидка «если сделать под район и починить известное»
function potential(h) {
  const c = structuredClone(h);
  c.plan = {}; c.sysPlan = {};
  const D = DISTRICTS[h.district];
  const tmp = { ...st, owned: [c] };
  E.preset(tmp, c.id, D.exp, D.likes[0]);
  for (const [k, s] of Object.entries(c.sys)) if (!(h.inspected && !s.ok)) delete c.sysPlan[k];
  const p = E.planJobs(st, c, 'norm');
  const pc = E.projected(c);
  for (const [k, s] of Object.entries(pc.sys)) if (!s.known && !h.inspected) s.ok = true;
  const value = E.houseValue(st, pc, { sellerView: !h.inspected });
  return { value, cost: p.total, profit: E.round(value * 0.97 - h.asking * 1.02 - p.total - (value * 0.0005 + h.area * 30 + 7000) * (p.weeks + 3), 10000) };
}

function market() {
  const L = E.lvl(st);
  const cards = st.listings.map((h) => {
    const T = HOUSE_TYPES[h.type];
    const D = DISTRICTS[h.district];
    const a = E.appraise(st, h, { sellerView: true });
    const locked = T.lvl > L;
    const q = E.buyQuote(st, h.id);
    const sys = Object.entries(h.sys).map(([k, s]) => `<span class="sys ${!h.inspected ? 'unk' : s.ok ? 'ok' : 'bad'}" title="${SYSTEMS[k].name}">${SYSTEMS[k].name}${!h.inspected ? ' ?' : s.ok ? ' ✓' : ' ✗'}</span>`).join('');
    const icost = E.inspectCost(h);
    const pot = potential(h);
    return `<article class="card ${locked ? 'locked' : ''}">
      <div class="pic" data-act="peek" data-id="${h.id}">${facade(h)}${locked ? `<span class="lock">Ур. ${T.lvl}</span>` : ''}</div>
      <div class="body">
        <h3>${T.name}</h3>
        <p class="addr">${esc(h.addr)} · ${h.area} м²</p>
        <p>${chip(D.name, 'd-' + h.district)} ${chip(h.profile)} ${chip('сейчас ' + a.grade)}</p>
        <div class="syslist">${sys}</div>
        <p class="pot">После ремонта «${TIERS[D.exp]}» ≈ <b>${M(pot.value)}</b>, смета ≈ ${M(pot.cost)}${h.inspected ? '' : ' + сюрпризы'} → <b class="${pot.profit < 0 ? 'neg' : 'pos'}">${pot.profit < 0 ? '' : '+'}${M(pot.profit)}</b></p>
        <div class="price"><b>${M(h.asking)}</b><small>${h.ttl <= 2 ? 'Скоро снимут!' : `ещё ~${h.ttl} нед.`}</small></div>
        <div class="row">
          ${btn('План', 'peek', `data-id="${h.id}"`, 'ghost')}
          ${btn(h.inspected ? 'Осмотрено' : `Осмотр ${M(icost)}`, 'inspect', `data-id="${h.id}" ${h.inspected || locked ? 'disabled' : ''}`, 'ghost')}
          ${btn('Торг', 'haggle', `data-id="${h.id}" ${h.haggles >= 2 || locked ? 'disabled' : ''}`, 'ghost')}
          ${btn(locked ? 'Закрыто' : q.canCash ? 'Купить' : q.canCredit ? 'Купить в кредит' : 'Не по карману', 'buy', `data-id="${h.id}" ${locked || (!q.canCash && !q.canCredit) ? 'disabled' : ''}`, 'primary')}
        </div>
      </div>
    </article>`;
  });
  return `<section class="market">
    <p class="hint">Цена продавца — «на глаз». Скрытые косяки коммуникаций видно только после осмотра. Купишь без осмотра — сюрприз будет твой.</p>
    <div class="grid">${cards.join('')}</div></section>`;
}

// ---------- объект ----------
function own() {
  if (!st.owned.length) return `<section class="empty"><h2>Пока ни одной хаты</h2><p>Иди на рынок и купи что-нибудь убитое. Чем хуже — тем дешевле, чем дешевле — тем вкуснее.</p>${btn('На рынок', 'tab', 'data-k="market"', 'primary')}</section>`;
  if (!findOwned(ui.house)) ui.house = st.owned[0].id;
  const h = findOwned(ui.house);
  const T = HOUSE_TYPES[h.type];
  const D = DISTRICTS[h.district];
  if (!h.rooms[ui.room]) ui.room = 0;
  const a = E.appraise(st, h);
  const v = E.houseValue(st, h, { appr: a });
  const pj = E.projected(h);
  const pa = E.appraise(st, pj);
  const pv = E.houseValue(st, pj, { appr: pa });
  const switcher = st.owned.length > 1 ? `<div class="switch">${st.owned.map((x) => `<button data-act="house" data-id="${x.id}" class="${x.id === h.id ? 'on' : ''}">${HOUSE_TYPES[x.type].name}<small>${esc(x.addr)}${x.reno ? ' · ремонт' : x.sale ? ' · продаётся' : ''}</small></button>`).join('')}</div>` : '';
  const ownCost = h.boughtFor + h.spent;
  return `<section class="own">
    ${switcher}
    <div class="ws">
      <div class="stage">
        <div class="hero">${facade(h, { big: true })}
          <div class="tag"><h2>${T.name}</h2><p>${esc(h.addr)} · ${h.area} м² · ${D.name}</p><p class="blurb">${D.blurb}. Район ждёт отделку уровня «${TIERS[D.exp]}», любит ${D.likes.map((s) => STYLES[s].name).join(', ')}.</p></div>
        </div>
        ${drawPlan(h, { sel: ui.room, scores: a.rooms.map((r) => r.score), plan: h.plan })}
        <p class="hint">Тыкай в комнату — откроется смета. Цифра в комнате — её оценка (100 = идеально под район). Оранжевый пунктир — в плане ремонта.</p>
        ${extRooms(h)}
      </div>
      <div class="side">
        <div class="money">
          <div><small>Вложено</small><b>${M(ownCost)}</b></div>
          <div><small>Сейчас стоит</small><b>${M(v)}</b> ${gradeBadge(a.grade)}</div>
          ${Object.keys(h.plan).length || Object.keys(h.sysPlan).length ? `<div><small>После ремонта</small><b>${M(pv)}</b> ${gradeBadge(pa.grade)}</div>` : ''}
        </div>
        ${h.reno ? renoPanel(h) : h.sale ? salePanel(h, v) : planner(h, pv, ownCost) + sellBox(h, v, a, ownCost)}
        ${report(a)}
      </div>
    </div>
  </section>`;
}

function extRooms(h) {
  const ex = h.rooms.map((r, i) => [r, i]).filter(([r]) => r.x === undefined);
  if (!ex.length) return '';
  return `<div class="exts">${ex.map(([r, i]) => `<button data-act="room" data-r="${i}" class="${ui.room === i ? 'on' : ''}">${r.name}<small>${r.slots.map((s) => `${SLOTS[s.k].name}: ${TIERS[s.tier]}${h.plan[`${i}-${r.slots.indexOf(s)}`] ? ' → план' : ''}`).join(' · ')}</small></button>`).join('')}</div>`;
}

function crewPick(h) {
  const L = E.lvl(st);
  const cur = ui.crew[h.id] || 'norm';
  return `<div class="crews">${Object.entries(CREWS).map(([k, C]) => {
    const p = E.planJobs(st, h, k);
    const locked = C.lvl > L;
    return `<button data-act="crew" data-k="${k}" class="crew ${cur === k ? 'on' : ''}" ${locked ? 'disabled' : ''}>
      <b>${C.name}</b><small>${locked ? `с ур. ${C.lvl}` : `${M(p.total)} · ${p.weeks} нед · брак ${pct(E.defectChance(st, k, 2))}${k === 'diy' ? ` · навык ${st.skill}` : ''}`}</small><i>${C.blurb}</i></button>`;
  }).join('')}</div>`;
}

function planner(h, pv, ownCost) {
  const r = h.rooms[ui.room];
  const outside = r.kind === 'ext' || r.kind === 'yard';
  const ck = ui.crew[h.id] || 'norm';
  const styleOpts = (sel) => PICK_STYLES.map((s) => `<option value="${s}" ${s === sel ? 'selected' : ''}>${STYLES[s].name}</option>`).join('');
  const slots = r.slots.map((sl, s) => {
    const key = `${ui.room}-${s}`;
    const p = h.plan[key];
    const S = SLOTS[sl.k];
    const cost = p ? E.slotCost(st, h, r, sl.k, p.tier, p.style, ck).total : 0;
    return `<div class="slot">
      <div class="sh"><b>${S.name}</b><small>сейчас: ${sl.tier ? `${S.what[sl.tier]} · ${TIERS[sl.tier]}${outside ? '' : ' · ' + STYLES[sl.style].name}` : 'убито'} · ${sl.cond}%${sl.defect ? ' · <em class="neg">брак</em>' : ''}</small></div>
      <div class="seg">${TIERS.map((t, i) => `<button data-act="tier" data-s="${s}" data-t="${i}" class="${(p ? p.tier : 0) === i ? 'on' : ''} ${i && i === DISTRICTS[h.district].exp ? 'exp' : ''}" title="${i ? S.what[i] : 'не трогать'}${i === DISTRICTS[h.district].exp ? ' — этого ждёт район' : ''}">${i ? t : 'Не трогать'}</button>`).join('')}</div>
      ${p ? `<div class="sf">${outside ? '' : `<select data-chg="style" data-s="${s}" aria-label="Стиль">${styleOpts(p.style)}</select>`}<span>${S.what[p.tier]} · ${M(cost)}</span></div>` : ''}
    </div>`;
  }).join('');
  const sys = Object.entries(h.sys).map(([k, s]) => {
    const S = SYSTEMS[k];
    return `<label class="sysrow ${s.ok ? 'ok' : 'bad'}"><input type="checkbox" data-chg="sys" data-k="${k}" ${h.sysPlan[k] ? 'checked' : ''} ${s.ok ? 'disabled' : ''}><span><b>${S.name}</b> ${s.ok ? '— в порядке' : `— ${S.bad}`}</span>${s.ok ? '' : `<small>${M(S.cost(h.area) * st.matIdx)} · −${pct(S.pen)} к оценке</small>`}</label>`;
  }).join('');
  const p = E.planJobs(st, h, ck);
  const profit = pv * 0.97 - ownCost - p.total;
  return `<div class="panel">
    <h3>Смета</h3>
    <div class="presets">
      <span>Весь дом:</span>
      <div class="seg">${TIERS.slice(1).map((t, i) => `<button data-act="ptier" data-t="${i + 1}" class="${ui.tier === i + 1 ? 'on' : ''} ${i + 1 === DISTRICTS[h.district].exp ? 'exp' : ''}">${t}</button>`).join('')}</div>
      <select data-chg="pstyle" aria-label="Стиль для всего дома">${styleOpts(ui.style)}</select>
      ${btn('Применить', 'preset', '', 'primary sm')} ${btn('Сбросить', 'clear', '', 'ghost sm')}
    </div>
    <h4 id="roomed">${esc(r.name)} <small>${r.area} м²</small></h4>
    ${slots}
    <h4>Коммуникации</h4>
    <div class="syss">${sys}</div>
    <h4>Бригада</h4>
    ${crewPick(h)}
    <div class="total">
      <div><small>Смета</small><b>${M(p.total)}</b></div>
      <div><small>Срок</small><b>${p.weeks} нед</b></div>
      <div><small>Прибыль, прогноз</small><b class="${profit < 0 ? 'neg' : 'pos'}">${p.jobs.length ? M(profit) : '—'}</b></div>
    </div>
    ${btn(p.jobs.length ? `Начать ремонт · ${M(p.total)}` : 'Выбери, что ремонтировать', 'start', p.jobs.length ? '' : 'disabled', 'primary wide')}
    <p class="hint">Прогноз — если бригада не накосячит. Риелтор 3% и уже вложенное учтены, содержание — нет.</p>
  </div>`;
}

function renoPanel(h) {
  const R = h.reno;
  const C = CREWS[R.crew];
  const left = Math.max(0, Math.ceil((R.total - R.progress) / E.crewSpeed(st, h, R.crew)));
  return `<div class="panel">
    <h3>Идёт ремонт</h3>
    <p><b>${C.name}</b> · осталось ~${left} нед.</p>
    <div class="prog"><i style="width:${pct(Math.min(1, R.progress / R.total))}"></i></div>
    <ul class="jobs">${R.jobs.map((j) => `<li class="${j.done ? 'done' : ''}">${j.done ? '✓' : '·'} ${esc(j.label)}</li>`).join('')}</ul>
    ${btn('Мотать до конца ремонта', 'skip', '', 'primary wide')}
  </div>`;
}

function sellBox(h, v, a, ownCost) {
  const price = ui.price[h.id] || v;
  const fee = Math.round(price * 0.03);
  return `<div class="panel">
    <h3>Продажа</h3>
    <label class="slider"><span>Цена: <b data-o="price">${M(price)}</b> (<span data-o="pct">${pct(price / v)}</span> от оценки)</span>
      <input type="range" min="${E.round(v * 0.85, 10000)}" max="${E.round(v * 1.3, 10000)}" step="10000" value="${E.round(price, 10000)}" data-chg="price" data-v="${v}" data-own="${ownCost}" aria-label="Цена продажи"></label>
    <p class="hint">Выше оценки — покупатели ходят реже. Ниже — быстро, но дёшево. Прибыль при этой цене: <b data-o="profit" class="${price - fee - ownCost < 0 ? 'neg' : 'pos'}">${M(price - fee - ownCost)}</b></p>
    <div class="row">
      ${btn('Выставить', 'list', '', 'primary')}
      ${btn(`Хоумстейджинг ${M(E.round(h.area * 1500 + 20000))}`, 'stage', h.staged ? 'disabled' : '', 'ghost')}
      ${btn(`Слить перекупу ${M(E.round(v * 0.82, 10000))}`, 'quick', '', 'ghost')}
    </div>
  </div>`;
}

function salePanel(h, v) {
  const S = h.sale;
  return `<div class="panel">
    <h3>На продаже</h3>
    <p>Цена <b>${M(S.price)}</b> · ${pct(S.price / v)} от оценки · висит ${S.weeks} нед.</p>
    ${S.offer ? `<div class="offer"><p>Покупатель предлагает</p><b>${M(S.offer)}</b>${btn('Продать', 'accept', '', 'primary')}<small>Откажешь — уйдёт в конце недели.</small></div>` : '<p class="hint">Ждём покупателей. Жми «Следующая неделя».</p>'}
    <div class="row">${btn('Снять с продажи', 'unlist', '', 'ghost')} ${btn(`Слить перекупу ${M(E.round(v * 0.82, 10000))}`, 'quick', '', 'ghost')}</div>
  </div>`;
}

function report(a) {
  return `<div class="panel report">
    <h3>Оценщик Палыч ${gradeBadge(a.grade)}</h3>
    <ul>${a.notes.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('')}</ul>
    <div class="bars">
      ${[['Отделка', a.base], ['Стиль', 0.5 + a.cohesion * 2 + a.liked * 2 + a.trend * 2], ['Коммуникации', 1 - a.sysPen * 2]].map(([n, x]) => `<div><span>${n}</span><i><b style="width:${pct(Math.max(0, Math.min(1, x)))}"></b></i></div>`).join('')}
    </div>
  </div>`;
}

// ---------- банк ----------
function bank() {
  const lim = E.creditLimit(st);
  const room = Math.max(0, lim - st.debt);
  const ach = Object.values(st.ach);
  return `<section class="bank">
    <div class="panel">
      <h3>Банк «Последний шанс»</h3>
      <div class="total">
        <div><small>Долг</small><b>${M(st.debt)}</b></div>
        <div><small>Лимит</small><b>${M(lim)}</b></div>
        <div><small>Ставка</small><b>${(WEEK_RATE * 100).toFixed(2).replace('.', ',')}%/нед</b></div>
      </div>
      <p class="hint">Лимит = 60% стоимости твоих объектов + по ляму за каждый уровень. Проценты списываются каждую неделю: ${M(E.round(st.debt * WEEK_RATE, 100))}.</p>
      <div class="row">${[500000, 1000000, 5000000].map((n) => btn('Взять ' + M(Math.min(n, room)), 'borrow', `data-n="${n}" ${room <= 0 ? 'disabled' : ''}`, 'ghost')).join('')}</div>
      <div class="row">${[500000, 1000000].map((n) => btn('Вернуть ' + M(n), 'repay', `data-n="${n}"`, 'ghost')).join('')}${btn('Погасить всё', 'repay', `data-n="${1e12}" ${st.debt <= 0 || st.cash <= 0 ? 'disabled' : ''}`, 'primary')}</div>
    </div>
    <div class="panel">
      <h3>Статистика</h3>
      <div class="total">
        <div><small>Флипов</small><b>${st.stats.flips}</b></div>
        <div><small>Чистая прибыль</small><b class="${st.stats.profit < 0 ? 'neg' : 'pos'}">${M(st.stats.profit)}</b></div>
        <div><small>Лучшая сделка</small><b>${M(st.stats.best)}</b></div>
        <div><small>Косяков бригад</small><b>${st.stats.defects}</b></div>
      </div>
      <h4>Достижения</h4>
      ${ach.length ? `<ul class="ach">${ach.map((x) => `<li><b>${esc(x.name)}</b> — ${esc(x.desc)} <small>нед. ${x.w}</small></li>`).join('')}</ul>` : '<p class="hint">Пусто, как в холодильнике у перекупа. Иди заработай.</p>'}
      <h4>Уровни</h4>
      <ol class="lv">${LEVELS.map((l, i) => `<li class="${E.lvl(st) > i ? 'got' : ''}"><b>${l.name}</b> <small>${l.xp} XP · откроет: ${Object.values(HOUSE_TYPES).filter((t) => t.lvl === i + 1).map((t) => t.name).join(', ')}${Object.values(CREWS).filter((c) => c.lvl === i + 1 && i).map((c) => ', ' + c.name).join('')}</small></li>`).join('')}</ol>
      <p class="hint">XP: прибыль/200 тыс + бонус за оценку (S +6, A +4, B +2). Сейчас ${st.xp} XP.</p>
      ${btn('Начать заново', 'reset', '', 'ghost')}
    </div>
  </section>`;
}

function logView() {
  return `<section class="log"><ul>${st.log.map((l) => `<li class="${l.kind}"><small>нед. ${l.w}</small>${esc(l.t)}</li>`).join('')}</ul></section>`;
}

// ---------- модалки ----------
function dealView(d) {
  const T = HOUSE_TYPES[d.type];
  const rows = [['Выручка', d.gross], ['Покупка', -d.bought], ['Ремонт и содержание', -d.spent], ['Риелтор', -d.fee]];
  const max = Math.max(...rows.map(([, n]) => Math.abs(n)));
  const coins = d.profit > 0 ? `<div class="coins" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${(i % 7) * 0.12}s">₽</i>`).join('')}</div>` : '';
  return `${coins}<h3 id="mt">${d.profit >= 0 ? 'Сделка закрыта!' : 'Ну такое…'}</h3>
    <p>${T.name} · ${esc(d.addr)} · ${d.weeks} нед. от покупки до продажи</p>
    <div class="dh">${facade(d.house)}<div class="gg"><span>было</span>${gradeBadge(d.start?.grade || 'F')}<span>→</span>${gradeBadge(d.grade)}<span>стало</span></div></div>
    <div class="deal">${rows.map(([n, v]) => `<div><span>${n}</span><i><b class="${v < 0 ? 'm' : 'p'}" style="width:${pct(Math.abs(v) / max)}"></b></i><em>${v < 0 ? '−' : ''}${M(Math.abs(v))}</em></div>`).join('')}</div>
    <p class="big ${d.profit < 0 ? 'neg' : 'pos'}">${d.profit < 0 ? 'Убыток' : 'Прибыль'} ${M(Math.abs(d.profit))}</p>
    <p>+${d.xpGain} XP${d.lvlUp ? ` · <b>Новый уровень: ${LEVELS[E.lvl(st) - 1].name}!</b> Загляни на рынок — там новые объекты.` : ''}</p>
    <p class="hint">${d.profit < 0 ? pick(['Палыч: «Ну хоть опыт получил. Бесплатно было бы дешевле».', 'Палыч: «Ты точно ремонт делал, а не благотворительность?»']) : d.grade === 'S' ? 'Палыч: «Вот это я понимаю — хата! Даже придраться не к чему, обидно».' : pick(['Палыч: «Неплохо. Для человека, который путает перфоратор с миксером».', 'Палыч: «Жить можно. Продавать — тем более».'])}</p>
    <div class="row">${btn('Дальше', 'close', '', 'primary')} ${btn('На рынок', 'tab', 'data-k="market"', 'ghost')}</div>`;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function modal() {
  if (!ui.modal) return '';
  const m = ui.modal;
  let body = '';
  if (m.type === 'peek') {
    const h = st.listings.find((x) => x.id === m.id);
    if (!h) { ui.modal = null; return ''; }
    const a = E.appraise(st, h, { sellerView: true });
    body = `<h3 id="mt">${HOUSE_TYPES[h.type].name} · ${esc(h.addr)}</h3>
      <p>${DISTRICTS[h.district].name} · ${h.area} м² · ${esc(h.profile)} · сейчас ${gradeBadge(a.grade)}</p>
      ${drawPlan(h, { scores: a.rooms.map((r) => r.score) })}
      <p class="hint">${h.inspected ? 'Осмотр сделан — коммуникации видны в карточке.' : 'Без осмотра не знаешь, что под обоями. Продавец, конечно, говорит «всё отлично».'}</p>
      <div class="row">${btn('Закрыть', 'close', '', 'ghost')}</div>`;
  } else if (m.type === 'msg') {
    body = `<h3 id="mt">${esc(m.title)}</h3><p>${esc(m.text)}</p><div class="row">${btn('Ок', 'close', '', 'primary')}</div>`;
  } else if (m.type === 'reset') {
    body = `<h3 id="mt">Снести всё и начать заново?</h3><p>Прогресс удалится. Хаты, долги, достижения — всё в трубу.</p><div class="row">${btn('Да, сносим', 'resetok', '', 'primary')} ${btn('Передумал', 'close', '', 'ghost')}</div>`;
  } else if (m.type === 'over') {
    body = `<h3 id="mt">Банкрот</h3><p>Коллекторы забрали всё, включая кота. За ${st.week} недель: ${st.stats.flips} флипов, прибыль ${M(st.stats.profit)}.</p><div class="row">${btn('Ещё раз', 'resetok', '', 'primary')}</div>`;
  } else if (m.type === 'won') {
    body = `<h3 id="mt">Магнат!</h3><p>Капитал ${M(E.netWorth(st))} за ${st.week} недель и ${st.stats.flips} флипов. Твой одноклассник-юрист нервно курит в сторонке. Можешь играть дальше.</p><div class="row">${btn('Продолжить', 'close', '', 'primary')}</div>`;
  } else if (m.type === 'deal') {
    body = dealView(m.deal);
  } else if (m.type === 'done') {
    const h = findOwned(m.id);
    if (!h) { ui.modal = null; return ''; }
    const a = E.appraise(st, h);
    body = `<h3 id="mt">Ремонт закончен!</h3><p>${HOUSE_TYPES[h.type].name} · ${esc(h.addr)}</p>
      <div class="dh">${facade(h)}<div class="gg"><span>было</span>${gradeBadge(h.start?.grade || 'F')}<span>→</span>${gradeBadge(a.grade)}<span>стало</span></div></div>
      <p>Палыч оценивает хату в <b>${M(E.houseValue(st, h, { appr: a }))}</b>. Вложено ${M(h.boughtFor + h.spent)}.</p>
      <ul class="notes">${a.notes.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('')}</ul>
      <div class="row">${btn('К продаже', 'gohouse', `data-id="${h.id}"`, 'primary')} ${btn('Закрыть', 'close', '', 'ghost')}</div>`;
  } else if (m.type === 'loss') {
    body = `<h3 id="mt">Палыч хватается за сердце</h3><p>По прогнозу ты уйдёшь в минус на <b class="neg">${M(Math.abs(m.profit))}</b>. Район «${DISTRICTS[m.d].name}» не оценит такие траты, или хата куплена слишком дорого. Точно начинаем?</p>
      <div class="row">${btn('Да, я художник, я так вижу', 'startok', '', 'primary')} ${btn('Пересмотрю смету', 'close', '', 'ghost')}</div>`;
  }
  return `<div class="modal" data-act="bg"><div class="box" role="dialog" aria-modal="true" aria-labelledby="mt">${body}</div></div>`;
}

// ---------- рендер ----------
const LOCKED = new Set(['over']);
function focusKey(el) {
  if (!el || el === document.body) return null;
  if (el.id) return `#${el.id}`;
  const d = el.dataset || {};
  const attrs = ['act', 'chg', 'id', 'k', 's', 't', 'r', 'n'].filter((k) => d[k] !== undefined).map((k) => `[data-${k}="${d[k]}"]`).join('');
  return attrs ? `${el.tagName.toLowerCase()}${attrs}` : null;
}

function render() {
  const fk = focusKey(document.activeElement);
  const view = { market, own, bank, log: logView }[ui.tab]();
  $('#app').innerHTML = header() + tabs() + `<main>${tutorial()}${view}</main>` + modal();
  const box = document.querySelector('.modal .box');
  let target = fk && document.querySelector(fk);
  if (box && !(target && box.contains(target))) target = box.querySelector('button');
  if (target) target.focus({ preventScroll: true });
}

let toastT;
function toast(r) {
  if (!r || !r.msg) return;
  const el = $('#toast');
  el.className = `toast ${r.ok === false ? 'bad' : ''}`;
  el.textContent = r.msg;
  el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.hidden = true; }, 3600);
}

function advance(n, stop) {
  const wasWon = st.won;
  const ids = new Set(st.listings.map((h) => h.id));
  let done = null;
  for (let i = 0; i < n && !st.over; i++) {
    const renos = st.owned.filter((h) => h.reno).map((h) => h.id);
    E.nextWeek(st);
    done = renos.find((id) => { const h = findOwned(id); return h && !h.reno; }) ?? done;
    if (done != null) break;
    if (stop && stop(ids)) break;
  }
  if (st.over) ui.modal = { type: 'over' };
  else if (!wasWon && st.won) ui.modal = { type: 'won' };
  else if (done != null) ui.modal = { type: 'done', id: done };
  const fresh = st.log.filter((l) => l.w === st.week && ['offer', 'bad', 'ach', 'good'].includes(l.kind));
  if (fresh.length) toast({ ok: fresh[0].kind !== 'bad', msg: fresh[0].t });
}
const weekHas = (kinds) => st.log.some((l) => l.w === st.week && kinds.includes(l.kind));

function act(a, d) {
  const id = d.id ? +d.id : null;
  const top = () => window.scrollTo(0, 0);
  let r;
  switch (a) {
    case 'tab': ui.tab = d.k; ui.modal = null; top(); break;
    case 'house': ui.house = id; ui.room = 0; top(); break;
    case 'gohouse': ui.tab = 'own'; ui.house = id; ui.modal = null; top(); break;
    case 'room':
      ui.room = +d.r;
      if (window.innerWidth < 900) requestAnimationFrame(() => document.getElementById('roomed')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
      break;
    case 'tutoff': ui.tut = false; try { localStorage.setItem(KEY + '.tut', '0'); } catch {} break;
    case 'next': advance(1); break;
    case 'skip': {
      if (st.owned.some((h) => h.reno)) advance(60, () => weekHas(['offer']) && st.owned.some((h) => h.sale?.offer));
      else if (st.owned.some((h) => h.sale)) advance(26, () => st.owned.some((h) => h.sale?.offer));
      else advance(8, (ids) => st.listings.some((h) => !ids.has(h.id)) || weekHas(['bad', 'good']));
      break;
    }
    case 'peek': ui.modal = { type: 'peek', id }; break;
    case 'close': case 'bg': if (!LOCKED.has(ui.modal?.type)) ui.modal = null; break;
    case 'inspect': r = E.inspect(st, id); break;
    case 'haggle': r = E.haggle(st, id); break;
    case 'buy': r = E.buy(st, id); if (r.ok) { ui.tab = 'own'; ui.house = r.h.id; ui.room = 0; top(); } break;
    case 'tier': {
      const h = findOwned(ui.house);
      const cur = h.plan[`${ui.room}-${d.s}`];
      r = E.setPlan(st, h.id, ui.room, +d.s, +d.t, cur?.style || ui.style);
      break;
    }
    case 'ptier': ui.tier = +d.t; break;
    case 'preset': r = E.preset(st, ui.house, ui.tier, ui.style); break;
    case 'clear': r = E.preset(st, ui.house, 0, null); break;
    case 'crew': ui.crew[ui.house] = d.k; break;
    case 'start': {
      const h = findOwned(ui.house);
      const ck = ui.crew[h.id] || 'norm';
      const p = E.planJobs(st, h, ck);
      const pv = E.houseValue(st, E.projected(h));
      const profit = pv * 0.97 - h.boughtFor - h.spent - p.total;
      if (p.jobs.length && profit < 0) { ui.modal = { type: 'loss', profit, d: h.district }; break; }
      r = E.startReno(st, h.id, ck);
      break;
    }
    case 'startok': ui.modal = null; r = E.startReno(st, ui.house, ui.crew[ui.house] || 'norm'); break;
    case 'stage': r = E.stage(st, ui.house); break;
    case 'list': { const h = findOwned(ui.house); r = E.listForSale(st, h.id, ui.price[h.id] || E.houseValue(st, h)); if (r.ok) r.msg = 'Объявление висит. Мотай недели и жди покупателя.'; break; }
    case 'unlist': r = E.unlist(st, ui.house); break;
    case 'accept': r = E.acceptOffer(st, ui.house); if (r.ok) { $('#toast').hidden = true; ui.modal = { type: 'deal', deal: r.deal }; r = null; } break;
    case 'quick': r = E.quickSell(st, ui.house); if (r.ok) { $('#toast').hidden = true; ui.modal = { type: 'deal', deal: r.deal }; r = null; } break;
    case 'borrow': { const before = st.debt; r = E.borrow(st, +d.n); if (r.ok) r.msg = `Банк выдал ${M(st.debt - before)}. Проценты уже тикают.`; break; }
    case 'repay': { const before = st.debt; r = E.repay(st, +d.n); if (r.ok) r.msg = `Погасил ${M(before - st.debt)}. Долг: ${M(st.debt)}.`; break; }
    case 'reset': ui.modal = { type: 'reset' }; break;
    case 'resetok': st = E.newGame(); Object.assign(ui, { tab: 'market', house: null, room: 0, crew: {}, price: {}, modal: null }); top(); break;
    default: return;
  }
  if (r && r.ok === false && !r.msg) r.msg = 'Не вышло';
  if (r) toast(r);
  save();
  render();
}

function chg(k, el) {
  const h = findOwned(ui.house);
  if (k === 'style') { const key = `${ui.room}-${el.dataset.s}`; if (h.plan[key]) E.setPlan(st, h.id, ui.room, +el.dataset.s, h.plan[key].tier, el.value); }
  else if (k === 'pstyle') ui.style = el.value;
  else if (k === 'sys') E.toggleSys(st, h.id, el.dataset.k);
  else if (k === 'price') ui.price[h.id] = +el.value;
  save();
  render();
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.dataset.act === 'bg' && e.target !== el) return;
  act(el.dataset.act, el.dataset);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.modal) { if (!LOCKED.has(ui.modal.type)) { ui.modal = null; render(); } return; }
  if (e.key === 'Tab' && ui.modal) {
    const f = [...document.querySelectorAll('.modal .box button:not([disabled])')];
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
    return;
  }
  const el = e.target.closest?.('g.room[data-act]');
  if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act('room', el.dataset); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-chg]');
  if (el) chg(el.dataset.chg, el);
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset?.chg === 'price') {
    const v = +el.value;
    ui.price[ui.house] = v;
    const box = el.closest('.panel');
    const pr = v - Math.round(v * 0.03) - +el.dataset.own;
    box.querySelector('[data-o=price]').textContent = M(v);
    box.querySelector('[data-o=pct]').textContent = pct(v / +el.dataset.v);
    const pe = box.querySelector('[data-o=profit]');
    pe.textContent = M(pr);
    pe.className = pr < 0 ? 'neg' : 'pos';
  }
});

try { if (localStorage.getItem(KEY + '.tut') === '0') ui.tut = false; } catch {}
st = load() || E.newGame();
if (st.owned.length) ui.tab = 'own';
if (st.over) ui.modal = { type: 'over' };
save();
render();
