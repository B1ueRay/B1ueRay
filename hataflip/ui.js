// ХатаФлип — интерфейс.
import { TIERS, STYLES, PICK_STYLES, SLOTS, SYSTEMS, DISTRICTS, HOUSE_TYPES, CREWS, LEVELS, GOAL, WEEK_RATE } from './data.js';
import * as E from './engine.js';
import { plan as drawPlan, facade, esc } from './art.js';

const KEY = 'hataflip.v1';
const $ = (s) => document.querySelector(s);
const M = E.money;
let st;
const ui = { tab: 'market', house: null, room: 0, crew: {}, price: {}, tier: 2, style: 'scandi', modal: null, toast: null };

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); if (s && s.v === 1) return s; }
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

function tabs() {
  const t = [['market', 'Рынок', st.listings.length], ['own', 'Мои объекты', st.owned.length], ['bank', 'Банк и статы', ''], ['log', 'Журнал', '']];
  return `<nav class="tabs">${t.map(([k, n, c]) => `<button data-act="tab" data-k="${k}" class="${ui.tab === k ? 'on' : ''}">${n}${c !== '' ? ` <em>${c}</em>` : ''}</button>`).join('')}</nav>`;
}

// ---------- рынок ----------
function market() {
  const L = E.lvl(st);
  const cards = st.listings.map((h) => {
    const T = HOUSE_TYPES[h.type];
    const D = DISTRICTS[h.district];
    const a = E.appraise(st, h, { sellerView: true });
    const locked = T.lvl > L;
    const q = E.buyQuote(st, h.id);
    const sys = Object.entries(h.sys).map(([k, s]) => `<span class="sys ${!h.inspected ? 'unk' : s.ok ? 'ok' : 'bad'}" title="${SYSTEMS[k].name}">${SYSTEMS[k].name}${!h.inspected ? ' ?' : s.ok ? ' ✓' : ' ✗'}</span>`).join('');
    const icost = Math.max(15000, E.round(h.asking * 0.005));
    return `<article class="card ${locked ? 'locked' : ''}">
      <div class="pic" data-act="peek" data-id="${h.id}">${facade(h)}${locked ? `<span class="lock">Ур. ${T.lvl}</span>` : ''}</div>
      <div class="body">
        <h3>${T.name}</h3>
        <p class="addr">${esc(h.addr)} · ${h.area} м²</p>
        <p>${chip(D.name, 'd-' + h.district)} ${chip(h.profile)} ${chip('на глаз ' + a.grade)}</p>
        <div class="syslist">${sys}</div>
        <div class="price"><b>${M(h.asking)}</b><small>${h.ttl <= 2 ? 'Скоро снимут!' : `ещё ~${h.ttl} нед.`}</small></div>
        <div class="row">
          ${btn('План', 'peek', `data-id="${h.id}"`, 'ghost')}
          ${btn(h.inspected ? 'Осмотрено' : `Осмотр ${M(icost)}`, 'inspect', `data-id="${h.id}" ${h.inspected ? 'disabled' : ''}`, 'ghost')}
          ${btn('Торг', 'haggle', `data-id="${h.id}" ${h.haggles >= 2 ? 'disabled' : ''}`, 'ghost')}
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
  const ck = ui.crew[h.id] || 'norm';
  const styleOpts = (sel) => PICK_STYLES.map((s) => `<option value="${s}" ${s === sel ? 'selected' : ''}>${STYLES[s].name}</option>`).join('');
  const slots = r.slots.map((sl, s) => {
    const key = `${ui.room}-${s}`;
    const p = h.plan[key];
    const S = SLOTS[sl.k];
    const cost = p ? E.slotCost(st, h, r, sl.k, p.tier, p.style, ck).total : 0;
    return `<div class="slot">
      <div class="sh"><b>${S.name}</b><small>сейчас: ${S.what[sl.tier] === '—' ? 'убито' : S.what[sl.tier]} · ${TIERS[sl.tier]}${sl.tier ? ' · ' + STYLES[sl.style].name : ''} · ${sl.cond}%${sl.defect ? ' · <em class="neg">брак</em>' : ''}</small></div>
      <div class="seg">${TIERS.map((t, i) => `<button data-act="tier" data-s="${s}" data-t="${i}" class="${(p ? p.tier : 0) === i ? 'on' : ''}" title="${i ? S.what[i] : 'не трогать'}">${i ? t : 'Не трогать'}</button>`).join('')}</div>
      ${p ? `<div class="sf"><select data-chg="style" data-s="${s}" aria-label="Стиль">${styleOpts(p.style)}</select><span>${S.what[p.tier]} · ${M(cost)}</span></div>` : ''}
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
      <div class="seg">${TIERS.slice(1).map((t, i) => `<button data-act="ptier" data-t="${i + 1}" class="${ui.tier === i + 1 ? 'on' : ''}">${t}</button>`).join('')}</div>
      <select data-chg="pstyle" aria-label="Стиль для всего дома">${styleOpts(ui.style)}</select>
      ${btn('Применить', 'preset', '', 'primary sm')} ${btn('Сбросить', 'clear', '', 'ghost sm')}
    </div>
    <h4>${esc(r.name)} <small>${r.area} м²</small></h4>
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
    <p class="hint">Прогноз — если бригада не накосячит. Учтены риелтор 3% и уже вложенное, не учтено содержание.</p>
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
    <label class="slider"><span>Цена: <b>${M(price)}</b> (${pct(price / v)} от оценки)</span>
      <input type="range" min="${Math.round(v * 0.85)}" max="${Math.round(v * 1.3)}" step="10000" value="${price}" data-chg="price"></label>
    <p class="hint">Выше оценки — покупатели ходят реже. Ниже — быстро, но дёшево. Прибыль при этой цене: <b class="${price - fee - ownCost < 0 ? 'neg' : 'pos'}">${M(price - fee - ownCost)}</b></p>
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
  const ach = Object.values(st.ach);
  return `<section class="bank">
    <div class="panel">
      <h3>Банк «Последний шанс»</h3>
      <div class="total">
        <div><small>Долг</small><b>${M(st.debt)}</b></div>
        <div><small>Лимит</small><b>${M(lim)}</b></div>
        <div><small>Ставка</small><b>${(WEEK_RATE * 100).toFixed(2)}%/нед</b></div>
      </div>
      <p class="hint">Лимит = 60% стоимости твоих объектов + по ляму за каждый уровень. Проценты списываются каждую неделю: ${M(E.round(st.debt * WEEK_RATE, 100))}.</p>
      <div class="row">${[500000, 1000000, 5000000].map((n) => btn('Взять ' + M(n), 'borrow', `data-n="${n}"`, 'ghost')).join('')}</div>
      <div class="row">${[500000, 1000000].map((n) => btn('Вернуть ' + M(n), 'repay', `data-n="${n}"`, 'ghost')).join('')}${btn('Погасить всё', 'repay', `data-n="${1e12}"`, 'primary')}</div>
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
      ${ach.length ? `<ul class="ach">${ach.map((x) => `<li><b>${esc(x.name)}</b> — ${esc(x.desc)} <small>нед. ${x.w}</small></li>`).join('')}</ul>` : '<p class="hint">Пока пусто. Как и твоя голова.</p>'}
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
function modal() {
  if (!ui.modal) return '';
  const m = ui.modal;
  let body = '';
  if (m.type === 'peek') {
    const h = st.listings.find((x) => x.id === m.id);
    if (!h) { ui.modal = null; return ''; }
    const a = E.appraise(st, h, { sellerView: true });
    body = `<h3>${HOUSE_TYPES[h.type].name} · ${esc(h.addr)}</h3>
      <p>${DISTRICTS[h.district].name} · ${h.area} м² · ${esc(h.profile)} · на глаз ${gradeBadge(a.grade)}</p>
      ${drawPlan(h, { scores: a.rooms.map((r) => r.score) })}
      <p class="hint">${h.inspected ? 'Осмотр сделан — коммуникации видны в карточке.' : 'Без осмотра не знаешь, что под обоями. Продавец, конечно, говорит «всё отлично».'}</p>
      <div class="row">${btn('Закрыть', 'close', '', 'ghost')}</div>`;
  } else if (m.type === 'msg') {
    body = `<h3>${esc(m.title)}</h3><p>${esc(m.text)}</p><div class="row">${btn('Ок', 'close', '', 'primary')}</div>`;
  } else if (m.type === 'reset') {
    body = `<h3>Снести всё и начать заново?</h3><p>Прогресс удалится. Хаты, долги, достижения — всё в трубу.</p><div class="row">${btn('Да, сносим', 'resetok', '', 'primary')} ${btn('Передумал', 'close', '', 'ghost')}</div>`;
  } else if (m.type === 'over') {
    body = `<h3>Банкрот</h3><p>Коллекторы забрали всё, включая кота. За ${st.week} недель: ${st.stats.flips} флипов, прибыль ${M(st.stats.profit)}.</p><div class="row">${btn('Ещё раз', 'resetok', '', 'primary')}</div>`;
  } else if (m.type === 'won') {
    body = `<h3>Магнат!</h3><p>Капитал ${M(E.netWorth(st))} за ${st.week} недель. Твой бывший одноклассник-юрист нервно курит. Можешь играть дальше.</p><div class="row">${btn('Продолжить', 'close', '', 'primary')}</div>`;
  }
  return `<div class="modal" data-act="bg"><div class="box" role="dialog" aria-modal="true">${body}</div></div>`;
}

// ---------- рендер ----------
function render() {
  const view = { market, own, bank, log: logView }[ui.tab]();
  $('#app').innerHTML = header() + tabs() + `<main>${view}</main>` + modal() + (ui.toast ? `<div class="toast ${ui.toast.ok ? '' : 'bad'}">${esc(ui.toast.msg)}</div>` : '');
}

let toastT;
function toast(r) {
  if (!r || !r.msg) return;
  ui.toast = r;
  clearTimeout(toastT);
  toastT = setTimeout(() => { ui.toast = null; render(); }, 3200);
}

function advance(n = 1, until = null) {
  const wasWon = st.won;
  for (let i = 0; i < n && !st.over; i++) {
    const before = st.log.length ? st.log[0] : null;
    E.nextWeek(st);
    if (until && until(before)) break;
  }
  if (st.over) ui.modal = { type: 'over' };
  else if (!wasWon && st.won) ui.modal = { type: 'won' };
  const fresh = st.log.filter((l) => l.w === st.week && (l.kind === 'offer' || l.kind === 'bad' || l.kind === 'ach'));
  if (fresh.length) toast({ ok: fresh[0].kind !== 'bad', msg: fresh[0].t });
}

function act(a, d) {
  const id = d.id ? +d.id : null;
  let r;
  switch (a) {
    case 'tab': ui.tab = d.k; break;
    case 'house': ui.house = id; ui.room = 0; break;
    case 'room': ui.room = +d.r; break;
    case 'next': advance(1); break;
    case 'skip': {
      const reno = st.owned.some((h) => h.reno);
      advance(40, () => {
        const ev = st.log.find((l) => l.w === st.week && ['offer', 'bad', 'ach'].includes(l.kind)) || st.log.find((l) => l.w === st.week && /Ремонт на .* закончен/.test(l.t));
        return reno ? (ev || !st.owned.some((h) => h.reno)) : !!ev || st.log.some((l) => l.w === st.week && l.kind === 'good');
      });
      break;
    }
    case 'peek': ui.modal = { type: 'peek', id }; break;
    case 'close': case 'bg': ui.modal = null; break;
    case 'inspect': r = E.inspect(st, id); break;
    case 'haggle': r = E.haggle(st, id); break;
    case 'buy': r = E.buy(st, id); if (r.ok) { ui.tab = 'own'; ui.house = r.h.id; ui.room = 0; } break;
    case 'tier': {
      const h = findOwned(ui.house);
      const cur = h.plan[`${ui.room}-${d.s}`];
      const t = +d.t;
      r = E.setPlan(st, h.id, ui.room, +d.s, t, cur?.style || ui.style);
      break;
    }
    case 'ptier': ui.tier = +d.t; break;
    case 'preset': r = E.preset(st, ui.house, ui.tier, ui.style); break;
    case 'clear': r = E.preset(st, ui.house, 0, null); break;
    case 'crew': ui.crew[ui.house] = d.k; break;
    case 'start': r = E.startReno(st, ui.house, ui.crew[ui.house] || 'norm'); break;
    case 'stage': r = E.stage(st, ui.house); break;
    case 'list': { const h = findOwned(ui.house); r = E.listForSale(st, h.id, ui.price[h.id] || E.houseValue(st, h)); break; }
    case 'unlist': r = E.unlist(st, ui.house); break;
    case 'accept': r = E.acceptOffer(st, ui.house); if (r.ok) r.msg = `Продано! ${r.profit >= 0 ? 'Прибыль' : 'Убыток'} ${M(r.profit)}, оценка ${r.grade}.`; break;
    case 'quick': r = E.quickSell(st, ui.house); if (r.ok) r.msg = `Слил. ${r.profit >= 0 ? 'Прибыль' : 'Убыток'} ${M(r.profit)}.`; break;
    case 'borrow': r = E.borrow(st, +d.n); break;
    case 'repay': r = E.repay(st, +d.n); break;
    case 'reset': ui.modal = { type: 'reset' }; break;
    case 'resetok': st = E.newGame(); Object.assign(ui, { tab: 'market', house: null, room: 0, crew: {}, price: {}, modal: null }); break;
    default: return;
  }
  if (r && r.ok === false && !r.msg) r.msg = 'Не вышло';
  if (r && (r.msg || r.ok === false)) toast(r);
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
  if (e.key === 'Escape' && ui.modal) { ui.modal = null; render(); return; }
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
    ui.price[ui.house] = +el.value;
    const lab = el.closest('.slider')?.querySelector('b');
    if (lab) lab.textContent = M(+el.value);
  }
});

st = load() || E.newGame();
if (st.over) ui.modal = { type: 'over' };
render();
