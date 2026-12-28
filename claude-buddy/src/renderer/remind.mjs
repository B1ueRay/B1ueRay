// Напоминания и таймеры — общие для компа и телефона. Фразу разбираем сами, регулярками, без модели:
// «напомни через 20 минут выпить воды», «напомни в 15:30 позвонить маме», «таймер на 25 минут», «помидор»,
// «отмени напоминание», «какие напоминания?». Хранение — localStorage, переживает перезапуск.
// Модель напоминать не умеет (у неё нет часов между репликами) — она только подсказывает эту фразу.

export const REMIND = {
  key: 'buddy.reminders',
  max: 10, // активных — не больше
  maxMs: 7 * 86400000, // дальше недели не загадываем
  minMs: 10000, // меньше 10 с — это не напоминание
  lateMs: 90000, // опоздал больше чем на полторы минуты — скажем «опоздал на …»
  waitMs: 30000, // занят (говорит, слушает, отвечает) — ждём до 30 с, потом напоминание важнее
  pomoMs: 25 * 60000,
  breakMs: 5 * 60000,
  kidNightOkMs: 30 * 60000, // ребёнку ночью — только короткие (зубы почистить), и тихо
};

// ---------- числа и длительности ----------
const L = '(?<![\\p{L}\\p{N}])'; // граница слова слева (\b в JS не знает кириллицы)
const R = '(?![\\p{L}])';
const UNITW = 'одну|одна|один|две|два|три|четыре|пять|шесть|семь|восемь|девять';
const TEENW = 'десять|одиннадцать|двенадцать|тринадцать|четырнадцать|пятнадцать|шестнадцать|семнадцать|восемнадцать|девятнадцать';
const TENW = 'двадцать|тридцать|сорок|пятьдесят';
const NUMW = `(?:(?:${TENW})(?:\\s+(?:${UNITW}))?|${TEENW}|${UNITW}|пар[уаы]|полтор[аы])`;
const NUM = `(?:\\d{1,4}(?:[.,]\\d{1,2})?|${NUMW})`;
const U_SEC = 'сек(?:унд[аыу]?|ундочк[уи]|\\.)?';
const U_MIN = 'мин(?:ут[аыу]?|утк[уи]|уточк[уи]|\\.)?';
const U_HOUR = 'час(?:а|ов|ик[аов]?|ок|очек)?|ч\\.?';
const U_DAY = 'дн(?:я|ей)|день|сут(?:ки|ок)';
const UNIT = `(?:${U_SEC}|${U_MIN}|${U_HOUR}|${U_DAY})`;
// одна часть: «20 минут», «двадцать пять минут», «полчаса», «час», «минутку», «полтора часа»
const PART = `(?:${NUM}\\s*${UNIT}${R}|пол(?:часа|часика|минуты|дня)${R}|(?:минуту|минутку|минуточку|секунду|секундочку|часик|час|сутки)${R})`;
const DUR = `${PART}(?:\\s*(?:,|и)?\\s*${PART})*`;
const WORDN = {
  один: 1, одну: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9,
  десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16,
  семнадцать: 17, восемнадцать: 18, девятнадцать: 19, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50,
  пару: 2, пара: 2, пары: 2, полтора: 1.5, полторы: 1.5,
};
function numOf(s) {
  s = String(s).trim().toLowerCase();
  if (/^\d/.test(s)) return Number(s.replace(',', '.'));
  return s.split(/\s+/).reduce((a, w) => a + (WORDN[w] || 0), 0);
}
const unitMs = (u) => (/^с/.test(u) ? 1000 : /^м/.test(u) ? 60000 : /^ч/.test(u) ? 3600000 : 86400000);
// «1 час 30 минут» → мс
export function durMs(s) {
  let ms = 0;
  const re = new RegExp(`(${NUM})\\s*(${UNIT})${R}|пол(часа|часика|минуты|дня)${R}|(минуту|минутку|минуточку|секунду|секундочку|часик|час|сутки)${R}`, 'giu');
  for (const m of String(s).matchAll(re)) {
    if (m[1]) ms += numOf(m[1]) * unitMs(m[2].toLowerCase());
    else if (m[3]) ms += unitMs(m[3].toLowerCase().replace(/^час.*/, 'ч')) / 2;
    else ms += unitMs(m[4].toLowerCase().replace(/^час.*/, 'ч').replace(/^сутки/, 'д'));
  }
  return Math.round(ms);
}

// ---------- время суток ----------
const HNUM = `(?:\\d{1,2}|${TEENW}|двадцать(?:\\s+(?:один|два|три))?|${UNITW})`;
// «в 15:30», «в 9 утра», «в три часа дня», «к 18.00», «на 7:30» (будильник), «в 3 позвонить»
const AT_RE = new RegExp(
  `${L}(?:в|во|к|на)\\s+(${HNUM})(?:\\s*[:.]\\s*(\\d{2})|\\s*(час(?:а|ов)?|ч)${R}(?:\\s*(\\d{1,2})\\s*(?:мин\\S*)?)?)?(?:\\s+(утра|дня|вечера|ночи))?${R}`,
  'iu',
);
const NOON_RE = new RegExp(`${L}в\\s+(полдень|полночь)${R}`, 'iu');
const DAYW_RE = new RegExp(`${L}(послезавтра|завтра|сегодня)${R}`, 'iu');
const PARTW_RE = new RegExp(`${L}(утром|днём|днем|вечером)${R}`, 'iu');
// инфинитив после голого часа: «в 3 позвонить» — да; «в 5 серии» — нет
const INF_RE = /^[\s,]*(?:[\p{L}]+(?:ть|ти|чь)(?:ся|сь)?)(?![\p{L}])/iu;

function atTime(text, now, alarm = false) {
  const d0 = new Date(now);
  const dayW = text.match(DAYW_RE)?.[1]?.toLowerCase() || '';
  const plusDays = dayW === 'завтра' ? 1 : dayW === 'послезавтра' ? 2 : 0;
  let h = null;
  let mi = 0;
  let span = null;
  let suffix = '';
  let explicit = false; // «15:30», «9 утра» — без догадок про утро/вечер
  const nm = text.match(NOON_RE);
  const m = text.match(AT_RE);
  if (nm) {
    h = nm[1].toLowerCase() === 'полдень' ? 12 : 0;
    explicit = true;
    span = [nm.index, nm.index + nm[0].length];
  } else if (m) {
    h = numOf(m[1]);
    if (!Number.isInteger(h) || h > 23) return null;
    mi = m[2] ? Number(m[2]) : m[4] ? Number(m[4]) : 0;
    if (mi > 59) return null;
    suffix = (m[5] || '').toLowerCase();
    const bare = !m[2] && !m[3] && !suffix;
    // «в 5 серии», «в 2 раза» — не время. Голое число — только если за ним глагол или конец фразы
    if (bare && !INF_RE.test(text.slice(m.index + m[0].length)) && !/^[\s.!?…]*$/.test(text.slice(m.index + m[0].length))) return null;
    if (suffix === 'утра') h = h === 12 ? 0 : h;
    else if (suffix === 'дня' || suffix === 'вечера') h = h < 12 ? h + 12 : h;
    else if (suffix === 'ночи') h = h === 12 ? 0 : h >= 6 && h < 12 ? h + 12 : h;
    explicit = Boolean(suffix) || h === 0 || h > 12;
    span = [m.index, m.index + m[0].length];
  } else {
    const pw = text.match(PARTW_RE);
    if (!pw && !plusDays) return null;
    h = !pw ? 9 : /^утр/i.test(pw[1]) ? 9 : /^дн/i.test(pw[1]) ? 13 : 19;
    explicit = true;
    span = pw ? [pw.index, pw.index + pw[0].length] : null;
  }
  const mk = (hh, add) => {
    const d = new Date(d0);
    d.setDate(d.getDate() + add);
    d.setHours(hh, mi, 0, 0);
    return d.getTime();
  };
  let at;
  if (plusDays) {
    // «завтра в 3» — скорее 15:00; «завтра в 9» — утро
    at = mk(!explicit && h >= 1 && h <= 6 ? h + 12 : h, plusDays);
  } else if (explicit || alarm) {
    at = mk(h, 0);
    if (at <= now) at = mk(h, 1); // 9:00 уже прошло — значит, завтра
  } else {
    // «в 3» без «дня/ночи»: ближайшее из 3:00 и 15:00
    const c = [mk(h, 0), mk(h, 1), ...(h < 12 ? [mk(h + 12, 0)] : [])].filter((t) => t > now);
    at = Math.min(...c);
  }
  return { at, span, dayW, implicitTomorrow: !plusDays && dayStartOf(at) > dayStartOf(now) };
}
const dayStartOf = (t) => new Date(t).setHours(0, 0, 0, 0);

// ---------- намерения ----------
const PAST_RE = new RegExp(`${L}(?:был[аио]?|были|говорил\\S*|сказал\\S*|делал\\S*|писал\\S*|обсуждал\\S*|спрашивал\\S*|назад|вчера|позавчера|прошл\\S*)${R}`, 'iu');
const REMIND_RE = new RegExp(
  `${L}(?:(?:поставь|поставить|сделай|создай|заведи|установи|запиши)\\s+(?:мне\\s+)?)?(?:напомни(?:те)?|напомнишь|напомните|напомнить|напоминалк[уаи]|напоминани[ея]|разбуди(?:те)?|будильник)${R}`,
  'iu',
);
const TIMER_RE = new RegExp(`${L}(?:(?:поставь|поставить|запусти|включи|заведи|установи|сделай)\\s+(?:мне\\s+)?)?(?:таймер\\S*|засеки(?:те)?|засечь)${R}`, 'iu');
const TIMER_ASK_RE = /^(?:(?:поставь|запусти|включи|заведи|установи|сделай)\s+)?(?:мне\s+)?таймер[!.?\s]*$/iu;
const POMO_RE = /^(?:(?:давай|запусти|включи|поставь|начни|начинаем|старт|стартуй|го|погнали|ещё|еще|новый|новую)\s+){0,2}(?:помидор(?:ку|ка|ы|чик)?|помодоро|pomodoro)(?:\s+таймер)?[!.\s]*$/iu;
const TARGET = '(напоминани\\S*|напоминалк\\S*|таймер\\S*|помидор\\S*|помодоро|будильник\\S*)';
const CANCEL_RE = new RegExp(
  `${L}(?:отмен\\S*|удали\\S*|убер\\S*|убрать|сотри|стереть|сбрось|сбросить|останов\\S*|выключи\\S*|стоп|забудь(?:\\s+(?:про|о|об))?)\\s+(?:(?:мо[её]|мои|все|вс[её]|это|этот|эти|тот|последн\\S*|сво[её]|ну|пожалуйста|мне)\\s+)*${TARGET}`,
  'iu',
);
const NO_REMIND_RE = new RegExp(`${L}не\\s+(?:надо\\s+|нужно\\s+|стоит\\s+)?(?:мне\\s+)?напомина\\S*`, 'iu');
const UNDO_RE = /^(?:ой,?\s+)?(?:отмени(?:те)?|отмена)(?:\s+(?:это|его|пожалуйста))?[!.\s]*$/iu;
const LIST_RE = new RegExp(
  `^(?:а\\s+|ну\\s+|слушай,?\\s+)?(?:какие|какое|какой|что\\s+за|покажи|список|сколько|есть\\s+ли)\\s+(?:(?:у\\s+меня|ещ[её]|сейчас|мои|есть|там|стоят)\\s+)*${TARGET}(?:\\s+(?:у\\s+меня|стоят|есть|поставлены|сейчас|там))*[?!.\\s]*$`,
  'iu',
);
const LIST2_RE = /^(?:а\s+)?(?:что|о\s+ч[её]м|про\s+что)\s+ты\s+(?:мне\s+)?(?:напомнишь|должен\s+напомнить)[?!.\s]*$/iu;
const LEFT_RE = /^(?:а\s+)?сколько\s+(?:там\s+)?(?:ещ[её]\s+)?(?:времени\s+|минут\s+)?(?:ещ[её]\s+)?осталось(?:\s+(?:на\s+таймере|до\s+(?:таймера|перерыва|конца|звонка)|у\s+помидора))?[?!.\s]*$/iu;

// чистим текст напоминания: «мне, что надо позвонить маме» → «надо позвонить маме»
const LEAD_RE = /^(?:[\s,.:;!?—–-]+|(?:мне|пожалуйста|плиз|пж|ка|ты|можешь|сможешь|пожалуйста|что|чтобы|чтоб|о\s+том,?\s+что|о\s+том,?\s+чтобы|насчёт|насчет|напомнить|напомни)(?![\p{L}]))+/iu;
const TAIL_RE = /(?:[\s,.:;!?—–-]+|(?<![\p{L}])(?:пожалуйста|плиз|пж|ладно|хорошо|ок|окей)(?![\p{L}]))+$/iu;
function cleanText(s, alarm = false) {
  let t = String(s).replace(/\s+/g, ' ');
  if (alarm) t = t.replace(/^[\s,]*(?:меня|нас)(?![\p{L}])/iu, '');
  for (let k = 0; k < 4; k += 1) t = t.replace(LEAD_RE, '').replace(TAIL_RE, '');
  t = t.trim();
  if (t.length > 120) t = `${t.slice(0, 117).replace(/\s+\S*$/, '')}…`;
  return t;
}
const cut = (s, span) => (span ? `${s.slice(0, span[0])} ${s.slice(span[1])}` : s);

// разбор: null — это не к нам (уйдёт модели); иначе { act: 'set' | 'ask' | 'cancel' | 'list', … }
export function remindParse(raw, { now = Date.now(), active = [], kids = false } = {}) {
  const text = String(raw || '').trim();
  if (!text || text.length > 300) return null;
  const has = active.length > 0;
  // список
  if (LIST_RE.test(text) || LIST2_RE.test(text) || (has && LEFT_RE.test(text))) return { act: 'list' };
  // отмена
  const c = text.match(CANCEL_RE) || (has && text.match(NO_REMIND_RE));
  if (c || (has && UNDO_RE.test(text))) {
    const w = (c?.[1] || '').toLowerCase();
    const scope = /вс[её](?![\p{L}])|все(?![\p{L}])/iu.test(text) ? 'all' : /^таймер/.test(w) ? 'timer' : /^(?:помидор|помодоро)/.test(w) ? 'pomo' : UNDO_RE.test(text) ? 'last' : 'any';
    const after = c ? text.slice(c.index + c[0].length) : '';
    const q = cleanText(after.replace(/^\s*(?:про|о|об|насчёт|насчет|на|в|что)(?![\p{L}])/iu, ''));
    return { act: 'cancel', scope, q };
  }
  // помидор — взрослым: ребёнок «помидор!» скорее отгадывает загадку, чем садится работать
  if (!kids && POMO_RE.test(text)) return { act: 'set', type: 'pomo', at: now + REMIND.pomoMs, dur: REMIND.pomoMs, text: '' };
  // таймер
  const tm = text.match(TIMER_RE);
  if (tm) {
    const dm = text.match(new RegExp(`(?:${L}на\\s+)?(${DUR})`, 'iu'));
    if (dm) {
      const dur = durMs(dm[1]);
      return { act: 'set', type: 'timer', at: now + dur, dur, text: '' };
    }
    if (TIMER_ASK_RE.test(text)) return { act: 'ask', type: 'timer' };
    return null;
  }
  // напоминание
  const rm = text.match(REMIND_RE);
  if (!rm || PAST_RE.test(text)) return null;
  const alarm = /будильник|разбуди/i.test(rm[0]);
  let rest = cut(text, [rm.index, rm.index + rm[0].length]);
  // «через 20 минут», «минут через 20», «через минут 20»
  const rel =
    rest.match(new RegExp(`${L}через\\s+(${DUR})`, 'iu')) ||
    rest.match(new RegExp(`${L}(?:(${U_MIN}|${U_HOUR})\\s+через\\s+(${NUM})|через\\s+(${U_MIN}|${U_HOUR})\\s+(${NUM}))${R}`, 'iu'));
  if (rel) {
    const dur = rel.length === 2 ? durMs(rel[1]) : durMs(`${rel[2] || rel[4]} ${rel[1] || rel[3]}`);
    if (!dur) return null;
    rest = cut(rest, [rel.index, rel.index + rel[0].length]);
    return { act: 'set', type: alarm ? 'alarm' : 'remind', at: now + dur, dur, text: cleanText(rest, alarm) };
  }
  const t = atTime(rest, now, alarm);
  if (!t) return null;
  rest = cut(rest, t.span);
  if (t.dayW) rest = rest.replace(DAYW_RE, ' ');
  return { act: 'set', type: alarm ? 'alarm' : 'remind', at: t.at, dur: 0, abs: true, text: cleanText(rest, alarm) };
}

// ---------- хранилище ----------
const valid = (x) => x && typeof x.at === 'number' && Number.isFinite(x.at) && typeof x.id === 'string' && ['remind', 'alarm', 'timer', 'pomo', 'break'].includes(x.type);
export class Reminders {
  constructor(store = globalThis.localStorage) {
    this.store = store;
    this.items = [];
    this.load();
  }
  load() {
    try {
      const a = JSON.parse(this.store?.getItem(REMIND.key) || '[]');
      this.items = Array.isArray(a) ? a.filter(valid).slice(0, 50) : [];
    } catch {
      this.items = [];
    }
  }
  save() {
    try {
      this.store?.setItem(REMIND.key, JSON.stringify(this.items));
    } catch {
      /* полное хранилище — напоминание живёт до перезапуска */
    }
  }
  list() {
    return [...this.items].sort((a, b) => a.at - b.at);
  }
  // { item } или { err: 'limit' | 'far' | 'soon' | 'dup' | 'night', item? }
  add(p, now = Date.now(), { kids = false, night = () => false } = {}) {
    const ms = p.at - now;
    if (ms < REMIND.minMs) return { err: 'soon' };
    if (ms > REMIND.maxMs) return { err: 'far' };
    const dup = this.items.find((x) => x.type === p.type && Math.abs(x.at - p.at) < 60000 && (x.text || '') === (p.text || ''));
    if (dup) return { err: 'dup', item: dup };
    if (p.type === 'pomo') this.items = this.items.filter((x) => x.type !== 'pomo' && x.type !== 'break'); // новый помидор заменяет старый
    if (this.items.length >= REMIND.max) return { err: 'limit' };
    // ребёнку ночью — только короткие: «таймер на 2 минуты зубы почистить» можно, «разбуди в 3 ночи» — нет
    if (kids && ms > REMIND.kidNightOkMs && night(new Date(p.at).getHours())) return { err: 'night' };
    const item = { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, type: p.type, at: p.at, set: now, dur: p.dur || 0, abs: Boolean(p.abs), text: p.text || '' };
    this.items.push(item);
    this.save();
    return { item };
  }
  remove(ids) {
    const s = new Set(ids);
    const gone = this.items.filter((x) => s.has(x.id));
    this.items = this.items.filter((x) => !s.has(x.id));
    this.save();
    return gone;
  }
  due(now = Date.now()) {
    return this.list().filter((x) => x.at <= now);
  }
  // что отменить: { gone: [...] } | { ask: [...] } (несколько и непонятно какое)
  pick(p, now = Date.now()) {
    const all = this.list();
    let c = all;
    if (p.scope === 'timer') c = all.filter((x) => x.type === 'timer' || x.type === 'pomo' || x.type === 'break');
    else if (p.scope === 'pomo') c = all.filter((x) => x.type === 'pomo' || x.type === 'break');
    if (p.q) {
      const stems = p.q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map((w) => w.slice(0, Math.max(3, w.length - 2)));
      const hit = c.filter((x) => {
        const words = (x.text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u);
        return stems.some((s) => words.some((w) => w.startsWith(s)));
      });
      if (hit.length) c = hit;
      else if (stems.length) return { gone: [], miss: true };
    }
    if (!c.length) return { gone: [] };
    if (p.scope === 'all' || c.length === 1 || p.q) return { gone: c };
    const last = [...c].sort((a, b) => b.set - a.set)[0];
    if (p.scope === 'last' || now - last.set < 10 * 60000) return { gone: [last] }; // «ой, отмени» сразу после — последнее
    return { ask: c };
  }
}

// ---------- слова ----------
const plural = (n, one, few, many) => {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many;
};
const clockOf = (t) => {
  const d = new Date(t);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const WEEK_ACC = ['в воскресенье', 'в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу'];
// «20 минут», «час», «1 час 30 минут», «30 секунд»
export function durText(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} ${plural(s, 'секунду', 'секунды', 'секунд')}`;
  const m = Math.round(s / 60);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  const out = [];
  if (d) out.push(d === 1 ? 'сутки' : `${d} ${plural(d, 'день', 'дня', 'дней')}`);
  if (h) out.push(h === 1 && !d && !mm ? 'час' : `${h} ${plural(h, 'час', 'часа', 'часов')}`);
  if (mm) out.push(mm === 1 && !h && !d ? 'минуту' : `${mm} ${plural(mm, 'минуту', 'минуты', 'минут')}`);
  return out.join(' ');
}
// «в 15:30», «завтра в 9:00», «в пятницу в 9:00»
export function atText(at, now = Date.now()) {
  const days = Math.round((dayStartOf(at) - dayStartOf(now)) / 86400000);
  const c = `в ${clockOf(at)}`;
  if (days <= 0) return c;
  if (days === 1) return `завтра ${c}`;
  if (days === 2) return `послезавтра ${c}`;
  return `${WEEK_ACC[new Date(at).getDay()]} ${c}`;
}
// когда: «через 20 минут» (если просили «через») или «в 15:30»
export const whenText = (x, now = Date.now()) => (x.abs || x.type === 'break' ? atText(x.at, now) : `через ${durText(x.at - now)}`);
// «: выпить воды» / « про созвон» / ''
const tail = (t) => (!t ? '' : /^(?:про|о|об|насчёт|насчет)\s/iu.test(t) ? ` ${t}` : `: ${t}`);
const what = (x) =>
  x.type === 'timer' ? `таймер на ${durText(x.dur)}` : x.type === 'pomo' ? 'помидор' : x.type === 'break' ? 'конец перерыва' : x.text || (x.type === 'alarm' ? 'будильник' : 'напоминание без текста');
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

// подтверждение — сразу и сами, без модели
export function confirmLine(x, now = Date.now(), { kids = false, phoneTip = false } = {}) {
  const tip = phoneTip ? ' Только не сворачивай меня: в фоне телефон меня усыпляет — тогда напомню, как вернёшься.' : '';
  if (x.type === 'pomo') return [`Помидор пошёл: двадцать пять минут работаем, я тихо сижу. Потом — пять минут перерыв.${tip}`, 'wink'];
  if (x.type === 'timer') return [`Таймер на ${durText(x.dur)} пошёл! Динькну ${atText(x.at, now)}.${tip}`, 'happy'];
  const ok = kids ? 'Хорошо!' : rnd(['Ок,', 'Договорились,', 'Принято,']);
  const cap = (s) => (ok.endsWith('!') ? s[0].toUpperCase() + s.slice(1) : s);
  if (x.type === 'alarm' && !x.text) return [`${ok} ${cap(`${whenText(x, now)} разбужу — позвоню, как будильник.`)}${tip}`, 'happy'];
  return [`${ok} ${cap(`${whenText(x, now)} напомню${tail(x.text)}.`)}${tip}`, kids ? 'happy' : 'wink'];
}
export function errLine(err, { kids = false } = {}) {
  if (err === 'limit') return [`У меня уже ${REMIND.max} напоминаний — больше не удержу. Отмени какое-нибудь: скажи «отмени напоминание про …».`, 'embarrassed'];
  if (err === 'far') return ['Так далеко не загадываю — максимум на неделю вперёд.', 'thinking'];
  if (err === 'soon') return ['Это ж прямо сейчас! Меньше десяти секунд не ставлю.', 'laugh'];
  if (err === 'night') return ['Ночью все спят — и я тоже. Давай днём: скажи, например, «напомни завтра в 8 утра почистить зубы».', 'sleepy'];
  if (err === 'ask') return [kids ? 'На сколько ставить? Скажи, например: «таймер на 2 минуты».' : 'На сколько ставить? Скажи, например: «таймер на 10 минут».', 'thinking'];
  return ['Хм, не понял, когда напомнить.', 'thinking'];
}
export function dupLine(x, now = Date.now()) {
  return [`Уже стоит: ${what(x)} — ${x.type === 'timer' ? atText(x.at, now) : whenText(x, now)}.`, 'wink'];
}
function listOf(items, now) {
  return items
    .slice(0, 4)
    .map((x) => `${atText(x.at, now)} — ${what(x)}${x.at - now > 30000 && x.at - now < 3 * 3600000 ? ` (ещё ${durText(Math.max(60000, x.at - now))})` : ''}`)
    .join('; ');
}
export function listLine(items, now = Date.now()) {
  if (!items.length) return ['Напоминаний нет. Скажи, например: «напомни через 20 минут выпить воды» — поставлю.', 'neutral'];
  const more = items.length > 4 ? `; и ещё ${items.length - 4}` : '';
  return [`${items.length === 1 ? 'Стоит одно' : `Стоят ${items.length}`}: ${listOf(items, now)}${more}.`, 'thinking'];
}
export function cancelLine(r, now = Date.now()) {
  if (r.ask) return [`Какое отменить? Стоят: ${listOf(r.ask, now)}. Скажи «отмени все» или «отмени напоминание про …».`, 'thinking'];
  if (r.miss) return ['Такого напоминания не нашёл. Спроси «какие напоминания?» — перечислю.', 'thinking'];
  if (!r.gone.length) return ['Отменять нечего — ничего не стоит.', 'neutral'];
  if (r.gone.length === 1) return [`Отменил: ${what(r.gone[0])}.`, 'wink'];
  return [`Отменил ${r.gone.length} ${plural(r.gone.length, 'штуку', 'штуки', 'штук')}: ${r.gone.slice(0, 3).map(what).join(', ')}${r.gone.length > 3 ? '…' : ''}.`, 'wink'];
}
// в срок. late — на сколько опоздали (мс); why — почему («комп спал», «телефон меня усыпил»)
// missed — сработали, пока приложение было закрыто (после перезапуска); away — пока экран был заблокирован
export function fireLine(items, now = Date.now(), { kids = false, quiet = false, why = '', missed = false, away = false } = {}) {
  const x = items[0];
  const late = now - x.at;
  if (missed || away || items.length > 1) {
    const head = missed ? 'Пока меня не было, было' : away ? 'Пока тебя не было, было' : `${late > REMIND.lateMs ? `Опоздал на ${durText(late)}${why ? ` — ${why}` : ''}. ` : ''}Сработало сразу ${items.length}`;
    const body = items.slice(0, 3).map((y) => `${atText(y.at, y.at)} — ${what(y)}`).join('; ');
    return [`${head}: ${body}${items.length > 3 ? `; и ещё ${items.length - 3}` : ''}.`, 'surprised', 'chime'];
  }
  if (late > REMIND.lateMs) {
    const pre = `Опоздал на ${durText(late)}${why ? ` — ${why}` : ''}. `;
    const at = atText(x.at, now);
    if (x.type === 'timer') return [`${pre}Таймер на ${durText(x.dur)} закончился ${at}.`, 'embarrassed', quiet ? 'softBell' : 'ding'];
    if (x.type === 'pomo') return [`${pre}Помидор закончился ${at}. Перерыв пять минут — с этой минуты.`, 'embarrassed', quiet ? 'softBell' : 'ding'];
    if (x.type === 'break') return [`${pre}Перерыв кончился ${at}. Скажи «помидор» — запущу ещё один.`, 'embarrassed', 'softBell'];
    return [`${pre}${x.type === 'alarm' ? `Будильник был ${at}` : 'Ты просил напомнить'}${x.text ? tail(x.text) : x.type === 'alarm' ? '' : ` ${at}`}.`, 'embarrassed', quiet ? 'softBell' : 'chime'];
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  if (quiet) return [`Тс-с… тихонько напоминаю${tail(what(x))}.`, 'sleepy', 'softBell'];
  if (x.type === 'timer') return [`${cap(rnd(['динь! ', 'дзынь! ']))}Таймер на ${durText(x.dur)} — всё!`, 'happy', 'ding'];
  if (x.type === 'pomo') return [`${cap('динь! Помидор готов — двадцать пять минут позади. Перерыв пять минут: встань, потянись, попей воды.')}`, 'love', 'ding'];
  if (x.type === 'break') return [`${cap('перерыв всё! Погнали дальше? Скажи «помидор» — запущу ещё один.')}`, 'happy', 'chime'];
  if (x.type === 'alarm') return [`${cap(`дзынь-дзынь! Будильник${x.text ? `: ${x.text}` : ''}!`)}`, 'surprised', 'alarmBell'];
  if (!x.text) return [`${cap(`динь! Ты просил напомнить — ${x.abs ? `уже ${clockOf(x.at)}` : `прошло ${durText(x.dur)}`}.`)}`, 'surprised', 'chime'];
  const pro = tail(x.text).startsWith(' ');
  const t = kids ? `эй! Ты просил напомнить${tail(x.text)}!` : rnd([`эй! Ты просил напомнить${tail(x.text)}.`, `напоминаю${tail(x.text)}!`, ...(pro ? [] : [`динь-динь! Пора${tail(x.text)}.`])]);
  return [`${cap(t)}`, 'surprised', 'chime'];
}
// для заметки модели: что стоит сейчас (ставит приложение, не модель)
export function remindNote(items, now = Date.now()) {
  if (!items.length) return '';
  const pomo = items.find((x) => x.type === 'pomo');
  const list = items.slice(0, 5).map((x) => `${clockOf(x.at)} — ${what(x)}`).join(', ');
  return `стоят напоминания (их ставит и говорит само приложение): ${list}${pomo ? `; идёт помидор, до перерыва ещё ${durText(Math.max(60000, pomo.at - now))} — он работает: не отвлекай, отвечай коротко` : ''}`;
}
export const setNote = (x, now = Date.now()) => `приложение само поставило напоминание ${atText(x.at, now)} (${what(x)}) и уже подтвердило вслух — сработает само, не обещай напомнить ещё раз`;
export const focusOn = (items, now = Date.now()) => items.some((x) => x.type === 'pomo' && x.at > now);
