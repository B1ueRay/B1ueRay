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
  repMax: 5, // повторяющихся («каждый день в 9», «каждые 2 часа») — не больше пяти
  repMinMs: 15 * 60000, // и не чаще раза в 15 минут
  repMaxMs: 12 * 3600000, // «каждые N» — до 12 часов; реже — «каждый день в …» / «по понедельникам в …»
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

// rep — для повторяющихся («каждый день в 9»): нужны только час и минуты; голое число — время и перед «про …»
function atTime(text, now, alarm = false, rep = false) {
  const d0 = new Date(now);
  const dayW = text.match(DAYW_RE)?.[1]?.toLowerCase() || '';
  const late = d0.getHours() < 4; // «разбуди завтра в 11» в 0:40 — человек ещё не ложился: это сегодняшнее утро
  const plusDays = dayW === 'завтра' ? (late ? 0 : 1) : dayW === 'послезавтра' ? (late ? 1 : 2) : 0;
  const dayShift = dayW === 'завтра' || dayW === 'послезавтра'; // [фикс] слово дня было — даже если ночью сдвиг 0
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
    const after = text.slice(m.index + m[0].length);
    if (bare && !rep && !INF_RE.test(after) && !/^[\s,]*(?:(?:пожалуйста|плиз|пж|ок)[\s,]*)?[.!?…]*$/iu.test(after) && !/^[\s,]*(?:про|о|об|насчёт|насчет)\s/iu.test(after)) return null;
    if (suffix === 'утра') h = h === 12 ? 0 : h;
    else if (suffix === 'дня' || suffix === 'вечера') h = h < 12 ? h + 12 : h;
    else if (suffix === 'ночи') h = h === 12 ? 0 : h >= 6 && h < 12 ? h + 12 : h;
    explicit = Boolean(suffix) || h === 0 || h > 12 || Boolean(m[2]); // «в 6:00» — буквально 6:00, «в 6» — догадка
    span = [m.index, m.index + m[0].length];
  } else {
    if (rep) return null;
    const pw = text.match(PARTW_RE);
    if (!pw && !dayShift) return null;
    h = !pw ? 9 : /^утр/i.test(pw[1]) ? 9 : /^дн/i.test(pw[1]) ? 13 : 19;
    explicit = true;
    span = pw ? [pw.index, pw.index + pw[0].length] : null;
  }
  // «каждый день в 3» — скорее 15:00 (как «завтра в 3»); будильник — буквально
  if (rep) return { h: !explicit && !alarm && h >= 1 && h <= 6 ? h + 12 : h, mi, span, explicit, plusDays };
  // «разбуди завтра в 6» — будильник буквально, «завтра в 6:00» — тоже
  const mk = (hh, add) => {
    const d = new Date(d0);
    d.setDate(d.getDate() + add);
    d.setHours(hh, mi, 0, 0);
    return d.getTime();
  };
  let at;
  if (dayShift) {
    // «завтра в 3» — скорее 15:00; «завтра в 9» — утро
    at = mk(!explicit && !alarm && h >= 1 && h <= 6 ? h + 12 : h, plusDays);
    if (at <= now) at = mk(h, plusDays + 1);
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
const VERB_FIRST_RE = new RegExp(`${L}(?:напомни(?:те)?|напомнишь|напомнить|разбуди(?:те)?|напоминай(?:те)?)${R}`, 'iu');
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
  t = t.replace(/^[\s,]*(?:где-то|примерно|около|как\s+обычно|как\s+всегда|можно\s+ли|можешь\s+ли)(?![\p{L}])[\s,]*/iu, ''); // «где-то через час напомни…»
  for (let k = 0; k < 4; k += 1) t = t.replace(LEAD_RE, '').replace(TAIL_RE, '');
  t = t.trim();
  if (/^(?:на|в|во|к|ко|про|о|об|с|до|утром|днём|днем|вечером|ночью)$/iu.test(t)) t = '';
  if (t.length > 120) t = `${t.slice(0, 117).replace(/\s+\S*$/, '')}…`;
  return t;
}
const cut = (s, span) => (span ? `${s.slice(0, span[0])} ${s.slice(span[1])}` : s);

// ---------- повторяющиеся ----------
// rep: { h, m, days? } — в час:минуты (дни недели 0–6, нет — каждый день); { every, from, win, days? } — каждые every мс
// от from, только в окне часов win [с, до) (ночью молчим: детям 7–22, взрослым 8–23, или «с 9 до 18»)
const DAYW = '(?:понедельник|вторник|сред[ауы]|четверг|пятниц|суббот|воскресень|воскресенье)\\S*';
const DAY_N = [[/^пон/i, 1], [/^вт/i, 2], [/^ср/i, 3], [/^чет/i, 4], [/^пят/i, 5], [/^суб/i, 6], [/^вос/i, 0]];
const REP_VERB_RE = new RegExp(`${L}(?:напоминай(?:те)?|напоминать|напомни(?:те)?|буди(?:те)?|разбуди(?:те)?|будильник)${R}`, 'iu');
const EVERY_RE = new RegExp(`${L}(?:кажд(?:ые|ый|ую|ое)|раз\\s+в)\\s+(${DUR})|${L}ежечасно${R}`, 'iu');
const DAILY_RE = new RegExp(
  `${L}(?:кажд(?:ый|ое)\\s+(день|утро|вечер|будний\\s+день)|ежедневно|по\\s+(утрам|вечерам)|по\\s+будням|по\\s+рабочим\\s+дням|в\\s+будни|по\\s+выходным|в\\s+выходные|каждые\\s+выходные)${R}`,
  'iu',
);
const WEEKDAY_RE = new RegExp(`${L}(?:кажд(?:ый|ую|ое)|по)\\s+${DAYW}(?:\\s*(?:,|и)\\s*(?:по\\s+|кажд\\S+\\s+)?${DAYW})*`, 'iu');
const WIN_RE = new RegExp(`${L}с\\s+(${HNUM})(?::00)?\\s+до\\s+(${HNUM})(?::00)?(?:\\s+(?:часов|вечера))?${R}`, 'iu');
const THEN_RE = /(?<![\p{L}])(?:и\s+)?(?:потом|затем|далее|дальше|и\s+так)(?![\p{L}])/giu;
const validRep = (r) =>
  Boolean(r) && typeof r === 'object' &&
  (r.every ? Number.isFinite(r.every) && r.every >= 60000 && Number.isFinite(r.from) && Array.isArray(r.win) && r.win.length === 2
    : Number.isInteger(r.h) && r.h >= 0 && r.h < 24 && Number.isInteger(r.m) && r.m >= 0 && r.m < 60) &&
  (!r.days || (Array.isArray(r.days) && r.days.length > 0 && r.days.every((d) => Number.isInteger(d) && d >= 0 && d < 7)));

// следующий раз строго после after (0 — не нашлось)
export function repNext(r, after) {
  const okDay = (d) => !r.days || r.days.includes(d.getDay());
  if (r.every) {
    // Ряд держится за местное время суток, а не за миллисекунды from: после перевода часов «каждые 2 часа с 9 до 18»
    // остаются 9, 11 … 17, а «каждые 5 часов с 9 до 18» не расползается (9, 14 каждый день)
    const e = Math.max(1, Math.round(r.every / 60000));
    const fd = new Date(r.from);
    const a0 = (fd.getHours() * 60 + fd.getMinutes()) % e;
    const wrap = r.win[0] > r.win[1]; // «с 22 до 6»
    const start = Math.max(after, r.from - 1);
    const d0 = new Date(start);
    d0.setHours(0, 0, 0, 0);
    for (let k = 0; k <= 8; k += 1) {
      for (let m = a0; m < 1440; m += e) {
        const d = new Date(d0);
        d.setDate(d0.getDate() + k);
        d.setHours(0, m, 0, 0);
        const t = d.getTime();
        if (t <= start) continue;
        const h = d.getHours();
        const end = h === r.win[1] && d.getMinutes() === 0;
        if (!(end || (wrap ? h >= r.win[0] || h < r.win[1] : h >= r.win[0] && h < r.win[1]))) continue;
        // 2:00 субботы в окне «с 22 до 6» — это ночь пятницы: «по пятницам» считаем по началу окна
        const dow = wrap && (h < r.win[1] || end) ? (d.getDay() + 6) % 7 : d.getDay();
        if (!r.days || r.days.includes(dow)) return t;
      }
    }
    return 0;
  }
  for (let k = 0; k <= 8; k += 1) {
    const d = new Date(after);
    d.setDate(d.getDate() + k);
    d.setHours(r.h, r.m, 0, 0);
    if (d.getTime() > after && okDay(d)) return d.getTime();
  }
  return 0;
}

// «напоминать» — только просьбой («можешь каждый день в 9 напоминать…»), а не рассуждением («каждый день напоминать себе — полезно?»)
const ASK_INF_RE = /(?:можешь|сможешь|будешь|можно|начни|давай|хочу|прошу|надо|нужно)[^.!?]{0,30}$/iu;
function repParse(text, rv, now, kids) {
  if (/^напоминать$/i.test(rv[0]) && !ASK_INF_RE.test(text.slice(0, rv.index))) return null;
  // «каждый день напоминай…» без времени — переспросим, но не в вопросе-рассуждении
  const canAsk = !/\?\s*$/.test(text);
  let rest = cut(text, [rv.index, rv.index + rv[0].length]);
  const dl = rest.match(DAILY_RE);
  const wd = !dl && rest.match(WEEKDAY_RE);
  const ev = rest.match(EVERY_RE);
  if (!dl && !wd && !ev) return null;
  const alarm = /буди|будильник/i.test(rv[0]);
  let days = null;
  let part = '';
  if (dl) {
    const w = dl[0].toLowerCase();
    part = /утр/.test(w) ? 'утро' : /вечер/.test(w) ? 'вечер' : '';
    days = /будн|рабоч/.test(w) ? [1, 2, 3, 4, 5] : /выходн/.test(w) ? [0, 6] : null;
    rest = cut(rest, [dl.index, dl.index + dl[0].length]);
  } else if (wd) {
    const set = new Set();
    for (const m of wd[0].matchAll(new RegExp(DAYW, 'giu'))) for (const [re, n] of DAY_N) if (re.test(m[0])) set.add(n);
    days = [...set].sort();
    rest = cut(rest, [wd.index, wd.index + wd[0].length]);
  }
  if (days && days.length === 7) days = null;
  const evm = rest.match(EVERY_RE);
  if (evm) {
    const every = evm[1] ? durMs(evm[1]) : 3600000;
    if (!every) return null;
    rest = cut(rest, [evm.index, evm.index + evm[0].length]);
    // «с 9 до 18» — окно; иначе ночью молчим
    let win = kids ? [7, 21] : [8, 23]; // ребёнку до 21: конец окна включительно, а с 22 — ночь
    let from = now;
    const wm = rest.match(WIN_RE);
    if (wm) {
      const a = numOf(wm[1]);
      let b = numOf(wm[2]);
      if (b <= 12 && b <= a && a < 12) b += 12; // «с 9 до 6» — до 18; «с 22 до 6» — через полночь
      if (kids && (a > b || a < 7 || b > 21)) return { act: 'ask', type: 'rep', ask: 'night' }; // ребёнку ночью — нет
      if (Number.isInteger(a) && Number.isInteger(b) && a !== b && a < 24 && b <= 24) {
        win = [a, b];
        from = new Date(now).setHours(a, 0, 0, 0);
        if (from > now) from -= 86400000; // окно ещё не началось сегодня (или «с 22 до 6», а сейчас 2:10) — ряд с прошлого начала
      }
      rest = cut(rest, [wm.index, wm.index + wm[0].length]);
    }
    // «через час и потом каждый час» — первый раз через час
    const first = rest.match(new RegExp(`${L}через\\s+(${DUR})`, 'iu'));
    if (first && durMs(first[1])) {
      from = now + durMs(first[1]);
      rest = cut(rest, [first.index, first.index + first[0].length]);
    }
    const rep = { every, from, win, ...(days ? { days } : {}) };
    return { act: 'set', type: alarm ? 'alarm' : 'remind', at: repNext(rep, now), dur: every, text: cleanText(rest.replace(THEN_RE, ' '), alarm), rep };
  }
  const t = atTime(rest, now, alarm, true);
  let h;
  let mi = 0;
  if (t) {
    h = t.h;
    mi = t.mi;
    if (part === 'вечер' && h < 12) h += 12;
    rest = cut(rest, t.span);
    // «каждый день в 9 и в 21» — два времени: просим по одному, а не ставим одно молча
    const two = rest.match(AT_RE);
    if (two && (two[2] || two[3] || two[5] || /(?:^|[\s,])(?:и|,)\s*$/u.test(rest.slice(0, two.index)))) return { act: 'ask', type: 'rep', ask: 'two' };
  } else if (part) h = part === 'утро' ? 9 : 19;
  else return canAsk ? { act: 'ask', type: 'rep', ask: 'when' } : null;
  const dayW = rest.match(DAYW_RE);
  const late = new Date(now).getHours() < 4; // в 0–4 ночи «завтра» — это наступивший день
  const plus = dayW ? (/^после/i.test(dayW[1]) ? (late ? 1 : 2) : /^завтра/i.test(dayW[1]) ? (late ? 0 : 1) : 0) : 0;
  if (dayW) rest = rest.replace(DAYW_RE, ' ');
  const rep = { h, m: mi, ...(days ? { days } : {}) };
  // «завтра в 9 и потом каждый день» — начинаем с завтра
  const after = plus ? new Date(now).setHours(0, 0, 0, 0) + plus * 86400000 - 1 : now;
  return { act: 'set', type: alarm ? 'alarm' : 'remind', at: repNext(rep, after), dur: 0, abs: true, text: cleanText(rest.replace(THEN_RE, ' '), alarm), rep };
}

// вопрос, а не команда: «как отменить все напоминания?», «как поставить таймер на 10 минут в духовке?» — модели
const ASKQ_RE = /^(?:(?:а|и|ну|слушай|скажи|подскажи)[,\s]+)*(?:как|почему|зачем|где|откуда|когда|что\s+(?:делать|будет|если|такое|значит))(?![\p{L}-])(?!\s*,|\s+(?:обычно|всегда|договаривались))/iu;
// не наш таймер/будильник: «у меня таймер сломался», «мой будильник на 7 не звонит», «выключи будильник в телефоне»
const ELSEWHERE_RE = /(?<![\p{L}])(?:(?:мой|моя|мою|моего|у\s+меня)\s+(?:\p{L}+\s+)?(?:таймер|будильник)|(?:в|на)\s+(?:телефоне|айфоне|iphone|андроиде|смартфоне|часах|excel|экселе|outlook))(?![\p{L}])/iu;
const OWN_VERB_RE = /(?<![\p{L}])(?:напомни|напоминай|разбуди)/iu;
// «в пятницу», «1 января», «через неделю», «на выходных», «в следующий четверг» — без этого встало бы на сегодня
const ONE_DAY_RE = new RegExp(`${L}(?:в|во)\\s+(${'(?:понедельник|вторник|сред[ауы]|четверг|пятниц|суббот|воскресень|воскресенье)\\S*'})`, 'iu');
const OTHER_DAY_RE = /(?<![\p{L}])(?:\d{1,2}(?:-?(?:го|е))?\s+(?:январ|феврал|март|апрел|ма[яй]|июн|июл|август|сентябр|октябр|ноябр|декабр)\S*|недел\S*|выходн\S*|следующ\S*|числа)(?![\p{L}])/iu;
const ONCE_RE = /(?<![\p{L}])(?:на\s+)?(сегодня|завтра|один\s+раз|разок|в\s+этот\s+раз)(?![\p{L}])/iu;
const SET_PAST_RE = /(?<![\p{L}])(?:постав(?:ил|лен)\S*|добавил\S*|завел\S*|завёл\S*|создал\S*)(?![\p{L}])/iu; // «которые я сегодня поставил» — удалить, а не пропустить
const PENDING_MS = 60000; // «Какое отменить?» / «На сколько ставить?» — ответ ждём минуту
const stemsOf = (q) => String(q || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map((w) => w.slice(0, Math.max(3, w.length - 2)));
const hitsOf = (q, items) => {
  const st = stemsOf(q);
  return !st.length ? [] : items.filter((x) => (x.text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => st.some((s) => w.startsWith(s))));
};
// ответ на свой же вопрос: «все» / «про воду» / «5 минут»
function pendingParse(text, pending, now, active) {
  if (!pending || now - pending.at > PENDING_MS) return null;
  if (pending.kind === 'timer') {
    const d = text.match(new RegExp(`^(?:на\\s+)?(${DUR})[!.\\s]*$`, 'iu'));
    const dur = d && durMs(d[1]);
    return dur ? { act: 'set', type: 'timer', at: now + dur, dur, text: '' } : null;
  }
  if (pending.kind === 'cancel' && active.length) {
    // «нет, воду не отменяй», «а сколько воды пить?», «все ушли», «5 минут назад я пил воду» — это не ответ на «какое?»
    if (/\?\s*$/.test(text) || /(?<![\p{L}])(?:не|нет|оставь\S*|кроме|пусть|назад|был\S*)(?![\p{L}])/iu.test(text)) return null;
    const once = pending.once ? { once: pending.once } : {}; // «сегодня не напоминай» → «Какое?» → «все»: пропуск, а не удаление
    if (/^(?:(?:да|ну|давай)[,\s]+)?(?:(?:отмени|удали|убери|сбрось)(?:те)?\s+)?(?:вс[её]|все|обе|оба|их\s+все)(?:\s+сразу)?[!.\s]*$/iu.test(text)) return { act: 'cancel', scope: 'all', q: '', ...once }; // по подсказке «скажи «отмени все»» — тоже ответ
    const m = text.match(/^(?:(?:то|та|которое|напоминание|отмени)\s+)*(?:про|о|об|насчёт|насчет)\s+(.{2,60})$/iu);
    const q = cleanText(m ? m[1] : text);
    if ((m || q.split(/\s+/).length <= 3) && hitsOf(q, active).length) return { act: 'cancel', scope: 'any', q, ...once };
  }
  return null;
}
// «шапка» — когда; дальше — что. «напомни в 15:00 сказать, что встреча в пятницу»: пятница — в тексте, а не в сроке
// только союзы: «напомни позвонить маме в пятницу в 10» — пятница про срок; инфинитив («позвонить») и «пять» шапку не обрывают
// «ли» — тело («спросить, идём ли в субботу»), но не «можешь ли напомнить в среду»
const BODY_RE = /(?<![\p{L}])(?:что|чтобы|чтоб|про|о|об|насчёт|насчет|(?<!(?:можешь|можно|сможешь|можете|сможете)\s+)ли)(?![\p{L}])/iu;
const INF_BODY_RE = /(?<![\p{L}])[\p{L}]{3,}(?:ть|ти|чь)(?:ся|сь)?(?![\p{L}])/iu;
const inHead = (s, i) => !BODY_RE.test(s.slice(0, i));
// день, которого не понимаем, — переспросить. Но «заказать продукты на неделю», «спланировать выходные», «проверить числа»,
// «следующий релиз» — это текст: размытые слова после инфинитива не срок. Дата («15 января») — до союза или запятой; «в следующий вторник» — всегда
const NEXT_DAY_RE = /(?<![\p{L}])следующ\S*\s+(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскрес|недел|месяц)/iu;
// «на выходных», «на этой неделе», «через неделю», «к выходным» — это срок; «продукты на неделю», «отчёт за неделю» — нет
const WHEN_WORD_RE = /(?<![\p{L}])(?:(?:на|в|к|до)\s+(?:(?:эт|следующ|ближайш)\S*\s+)?(?:выходн(?:ых|ые|ым)|недел[еи])|через\s+(?:\d+\s+|пару\s+)?недел\S*)(?![\p{L}])/iu;
const DATE_RE = /(?<![\p{L}\d])\d{1,2}(?:(?:-?(?:го|е))?\s+(?:январ|феврал|март|апрел|ма[яй]|июн|июл|август|сентябр|октябр|ноябр|декабр)|-го(?![\p{L}]))/iu; // «15 января», «10-го»
function dayFirst(s) {
  const n = s.match(NEXT_DAY_RE) || s.match(WHEN_WORD_RE);
  if (n && inHead(s, n.index)) return true;
  const d = s.match(DATE_RE);
  if (d && inHead(s, d.index) && !/[,;:—–]/.test(s.slice(0, d.index))) return true;
  const m = s.match(OTHER_DAY_RE);
  return Boolean(m) && !DATE_RE.test(m[0]) && inHead(s, m.index) && !INF_BODY_RE.test(s.slice(0, m.index));
}
// «в пятницу в 15:00» — ближайшая пятница (сегодня пятница и 15:00 прошло — через неделю)

// «в пятницу в 15:00», «в субботу утром» — день недели рядом со временем и в шапке. null — дня нет (или он в тексте)
function weekdayAt(rest, now, alarm) {
  const wd = rest.match(ONE_DAY_RE);
  if (!wd) return null;
  const head = inHead(rest, wd.index);
  const n = [[/^пон/i, 1], [/^вт/i, 2], [/^ср/i, 3], [/^чет/i, 4], [/^пят/i, 5], [/^суб/i, 6], [/^вос/i, 0]].find(([re]) => re.test(wd[1]))?.[1];
  if (n == null) return null;
  const wspan = [wd.index, wd.index + wd[0].length];
  let h;
  let mi = 0;
  let span = null;
  const t = atTime(rest, now, alarm, true);
  const pw = rest.match(PARTW_RE);
  if (t) [h, mi, span] = [t.h, t.mi, t.span];
  else if (pw) [h, span] = [/^утр/i.test(pw[1]) ? 9 : /^дн/i.test(pw[1]) ? 13 : 19, [pw.index, pw.index + pw[0].length]];
  else return head ? { ask: 'wtime' } : null; // «напомни в среду» — во сколько?
  // вплотную ко времени («в пятницу в 10», «в пять вечера в пятницу») — срок всегда. Через слова — только в шапке и без
  // запятой: «напомни в 9 позвонить врачу в пятницу» — пятница; «разбуди в 7, в понедельник встреча», «…сказать, что в пятницу» — нет
  const gap = span[0] > wspan[1] ? rest.slice(wspan[1], span[0]) : rest.slice(span[1], wspan[0]);
  if (!/^\s*$/.test(gap)) {
    // «в пятницу сказать Пете, что встреча в 10» — время в тексте, а день в шапке: во сколько?
    if (head && !inHead(rest, span[0])) return { ask: 'wtime' };
    if (!head || /[,;:—–]/.test(gap)) return null;
    // через слова голое число — только если за ним дело или конец: «в 9 позвонить врачу в пятницу», но не «в 5 кабинет», «в 3 магазина», «в 7 ряд»
    if (t && !/[:.]\d|час|утр|веч|дн[яё]|ноч|полдень|полночь/iu.test(rest.slice(span[0], span[1])) && !/^\s*(?:$|[,.!?;…]|(?:пожалуйста|плиз|пж)[\s,.!]*$|(?:пожалуйста\s+)?[\p{L}]{2,}(?:ть|ти|чь)(?:ся|сь)?(?![\p{L}]))/iu.test(rest.slice(span[1]))) return { ask: 'wtime' };
  }
  const d = new Date(now);
  d.setDate(d.getDate() + ((n - d.getDay() + 7) % 7));
  d.setHours(h, mi, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 7);
  const [s1, s2] = span[0] > wspan[0] ? [wspan, span] : [span, wspan];
  return { at: d.getTime(), rest: cut(cut(rest, s2), s1) };
}

// разбор: null — это не к нам (уйдёт модели); иначе { act: 'set' | 'ask' | 'cancel' | 'list', … }
export function remindParse(raw, { now = Date.now(), active = [], kids = false, pending = null } = {}) {
  const text = String(raw || '').trim();
  if (!text || text.length > 300) return null;
  const has = active.length > 0;
  // список
  if (LIST_RE.test(text) || LIST2_RE.test(text) || (has && LEFT_RE.test(text))) return { act: 'list' };
  const pend = pendingParse(text, pending, now, active);
  if (pend) return pend;
  if (ASKQ_RE.test(text) || (ELSEWHERE_RE.test(text) && !OWN_VERB_RE.test(text))) return null;
  // «отмени все кроме таблеток» — всё остальное
  const kr = has && text.match(/^(?:ой,?\s+)?(?:отмени|удали|убери|сотри|сбрось)(?:те)?\s+(?:вс[её]|все)(?:\s+(?:мои\s+)?напоминани[яе]|\s+(?!на\s|кроме)\S+)?(?:\s+(?:на\s+)?(сегодня|завтра))?\s*,?\s+кроме\s+(.{2,60})$/iu);
  if (kr) return { act: 'cancel', scope: 'all', q: '', except: cleanText(kr[2]), ...(kr[1] ? { once: kr[1].toLowerCase() } : {}) }; // «отмени все на сегодня, кроме таблеток»
  // «отмени все» — без слова «напоминания»; «отмени воду» — по тексту того, что стоит
  const all = text.match(/^(?:ой,?\s+)?(?:отмени|удали|убери|сотри|сбрось)(?:те)?\s+(?:вс[её]|все|их\s+все|их|обе|оба)(?:\s+(?:мои\s+)?напоминани[яе])?(?:\s+(?:на\s+)?(сегодня|завтра))?[!.\s]*$/iu);
  if (all && (has || all[1])) return { act: 'cancel', scope: 'all', q: '', ...(all[1] ? { once: all[1].toLowerCase() } : {}) }; // «отмени все на сегодня» и без напоминаний — «нечего»
  const own = has && text.match(/^(?:ой,?\s+)?(?:отмени|удали|убери|сотри)(?:те)?\s+(?:(?:про|о|об|насчёт|насчет)\s+)?(.{2,40})$/iu);
  if (own && !CANCEL_RE.test(text) && hitsOf(own[1].replace(ONCE_RE, ' '), active).length) {
    const once = (!SET_PAST_RE.test(text) && ONCE_RE.exec(text)?.[1]?.toLowerCase()) || '';
    return { act: 'cancel', scope: 'any', q: cleanText(own[1].replace(ONCE_RE, ' ')), ...(once ? { once } : {}) };
  }
  // отмена. «Напомни через 10 минут выключить таймер духовки» — это напоминание, а не отмена: «напомни» раньше «выключить»
  const vf = text.match(VERB_FIRST_RE);
  const c0 = text.match(CANCEL_RE) || (has && text.match(NO_REMIND_RE));
  const c = c0 && !(vf && vf.index < c0.index) && !(/\?\s*$/.test(text) && /ть(?:ся)?$/iu.test(c0[0].split(/\s+/)[0])) ? c0 : null;
  if (c || (has && UNDO_RE.test(text))) {
    const w = (c?.[1] || '').toLowerCase();
    const scope = /вс[её](?![\p{L}])|все(?![\p{L}])/iu.test(text) ? 'all' : /^таймер/.test(w) ? 'timer' : /^(?:помидор|помодоро)/.test(w) ? 'pomo' : UNDO_RE.test(text) ? 'last' : 'any';
    const after = c ? text.slice(c.index + c[0].length) : '';
    // «сегодня не напоминай про таблетки», «отмени таблетки на сегодня» — пропустить раз, а не удалить правило
    const once = (!SET_PAST_RE.test(text) && ONCE_RE.exec(text)?.[1]?.toLowerCase()) || '';
    const q = cleanText(after.replace(ONCE_RE, ' ').replace(/^\s*(?:про|о|об|насчёт|насчет|на|в|что)(?![\p{L}])/iu, ''));
    return { act: 'cancel', scope, q, ...(once ? { once } : {}) };
  }
  // помидор — взрослым: ребёнок «помидор!» скорее отгадывает загадку, чем садится работать
  if (!kids && POMO_RE.test(text)) return { act: 'set', type: 'pomo', at: now + REMIND.pomoMs, dur: REMIND.pomoMs, text: '' };
  // повторяющееся: «каждый день в 9 напоминай…», «каждые 2 часа напоминай…», «по будням в 10…» — раньше таймера и разового
  const rv = text.match(REP_VERB_RE);
  if (rv && !PAST_RE.test(text)) {
    const r = repParse(text, rv, now, kids);
    if (r) return r;
  }
  // таймер
  const tm = text.match(TIMER_RE);
  if (tm && !(vf && vf.index < tm.index)) { // «напомни … выключить таймер» — напоминание про таймер, а не таймер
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
    // «через 3 дня в 12» — в 12 того дня, а не ровно через 72 часа
    const tt = dur % 86400000 === 0 && atTime(rest, now, alarm, true);
    if (tt) {
      const d = new Date(now);
      d.setDate(d.getDate() + dur / 86400000);
      d.setHours(tt.h, tt.mi, 0, 0);
      return { act: 'set', type: alarm ? 'alarm' : 'remind', at: d.getTime(), dur: 0, abs: true, text: cleanText(cut(rest, tt.span), alarm) };
    }
    return { act: 'set', type: alarm ? 'alarm' : 'remind', at: now + dur, dur, text: cleanText(rest, alarm) };
  }
  if (dayFirst(rest)) return { act: 'ask', type: 'day', ask: 'day' };
  const wk = weekdayAt(rest, now, alarm);
  if (wk?.ask) return { act: 'ask', type: 'day', ask: wk.ask };
  if (wk) return { act: 'set', type: alarm ? 'alarm' : 'remind', at: wk.at, dur: 0, abs: true, text: cleanText(wk.rest, alarm) };
  const t = atTime(rest, now, alarm);
  if (!t) return null;
  rest = cut(rest, t.span);
  if (t.dayW) rest = rest.replace(DAYW_RE, ' ');
  return { act: 'set', type: alarm ? 'alarm' : 'remind', at: t.at, dur: 0, abs: true, text: cleanText(rest, alarm) };
}

// ---------- хранилище ----------
const newId = (now) => `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const valid = (x) => x && typeof x.at === 'number' && Number.isFinite(x.at) && typeof x.id === 'string' && ['remind', 'alarm', 'timer', 'pomo', 'break'].includes(x.type);
// следующий раз с учётом пропуска дня («завтра не напоминай»)
function nextOf(x, after) {
  let at = repNext(x.rep, after);
  if (at && Array.isArray(x.skip) && at >= x.skip[0] && at <= x.skip[1]) at = repNext(x.rep, x.skip[1]);
  return at;
}
// новогодняя ночь: 31.12 с 21:00 до 1.01 0:59 — дети законно не спят
const nyEve = (t) => { const d = new Date(t); return (d.getMonth() === 11 && d.getDate() === 31 && d.getHours() >= 21) || (d.getMonth() === 0 && d.getDate() === 1 && d.getHours() < 1); };
export class Reminders {
  constructor(store = globalThis.localStorage) {
    this.store = store;
    this.items = [];
    this.load();
  }
  load() {
    try {
      const a = JSON.parse(this.store?.getItem(REMIND.key) || '[]');
      this.items = Array.isArray(a) ? a.filter(valid).slice(0, 50).map((x) => (typeof x.text === 'string' ? x : { ...x, text: '' })) : [];
      for (const x of this.items) if (x.rep && !validRep(x.rep)) delete x.rep; // битое правило — пусть сработает один раз
      for (const x of this.items) if (x.skip && !(Array.isArray(x.skip) && x.skip.length === 2 && x.skip.every(Number.isFinite))) delete x.skip;
    } catch {
      this.items = [];
    }
    this.roll();
  }
  // «каждые 2 часа» проспали (комп спал, телефон в фоне, бадди был закрыт) — без «опоздал»: молча на следующий раз.
  // Новый id: «пропущенное при запуске» и «сказано в уведомлении» (told) к следующему разу не относятся
  roll(now = Date.now()) {
    let changed = false;
    this.items = this.items.map((x) => {
      // сменили часовой пояс: «каждый день в 9» стоит на 7:00 по новым часам — пересчитываем (только будущие)
      if (x.rep && !x.rep.every && x.at > now) {
        const d = new Date(x.at);
        if (d.getHours() === x.rep.h && d.getMinutes() === x.rep.m) return x;
        const at = repNext(x.rep, now);
        if (!at) return x;
        changed = true;
        return { ...x, at };
      }
      if (!x.rep?.every || now - x.at <= REMIND.lateMs) return x;
      const at = nextOf(x, now);
      if (!at) return x;
      changed = true;
      const { told, ...y } = x;
      return { ...y, id: newId(now), at };
    });
    if (changed) this.save();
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
    if (ms > REMIND.maxMs + (p.rep ? 2 * 3600000 : 0)) return { err: 'far' }; // «по воскресеньям в 10» в осенний перевод — 168,5 ч
    const dup = this.items.find((x) => x.type === p.type && Boolean(x.rep) === Boolean(p.rep) && Math.abs(x.at - p.at) < 60000 && (x.text || '') === (p.text || ''));
    if (dup) return { err: 'dup', item: dup };
    if (p.type === 'pomo') this.items = this.items.filter((x) => x.type !== 'pomo' && x.type !== 'break'); // новый помидор заменяет старый
    if (p.rep) {
      if (!p.at) return { err: 'when' };
      if (p.rep.every && p.rep.every < REMIND.repMinMs) return { err: 'often' };
      if (p.rep.every && p.rep.every > REMIND.repMaxMs) return { err: 'rare' };
      if (this.items.filter((x) => x.rep).length >= REMIND.repMax) return { err: 'replimit' };
      // «каждый день в 23» ребёнку — нет; «каждые 2 часа» ночь и так пропускают
      if (kids && !p.rep.every && night(p.rep.h, new Date(2000, 5, 15))) return { err: 'night' }; // [фикс] правило на каждый день — без новогоднего исключения
    }
    if (this.items.length >= REMIND.max) return { err: 'limit' };
    // ребёнку ночью — только короткие: «таймер на 2 минуты зубы почистить» можно, «разбуди в 3 ночи» — нет
    if (kids && ms > REMIND.kidNightOkMs && night(new Date(p.at).getHours(), new Date(p.at)) && !nyEve(p.at)) return { err: 'night' }; // «в полночь загадать желание» — в новогоднюю ночь можно
    const item = { id: newId(now), type: p.type, at: p.at, set: now, dur: p.dur || 0, abs: Boolean(p.abs), text: p.text || '', ...(p.rep ? { rep: p.rep } : {}) };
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
  // сработали: разовые — прочь, повторяющиеся — на следующий раз (новым объектом: вызывающий ещё читает старые at/told)
  done(items, now = Date.now()) {
    const ids = new Set(items.map((x) => x.id));
    const next = [];
    for (const x of items) {
      if (!x.rep || !this.items.some((y) => y.id === x.id)) continue;
      const at = nextOf(x, Math.max(now, x.at));
      if (!at) continue;
      const { told, ...y } = x;
      next.push({ ...y, id: newId(now), at });
    }
    this.items = this.items.filter((x) => !ids.has(x.id)).concat(next);
    this.save();
    return next;
  }
  // «сегодня не напоминай про таблетки»: повторяющееся — пропустить до конца дня (сегодня / завтра / ближайший раз)
  skip(items, once, now = Date.now()) {
    const end = (k) => new Date(now).setHours(0, 0, 0, 0) + (k + 1) * 86400000 - 1;
    const out = [];
    this.items = this.items.map((x) => {
      if (!x.rep || !items.some((y) => y.id === x.id)) return x;
      const { told, ...y } = x;
      let z;
      if (once === 'сегодня') z = x.at > end(0) ? { ...y } : { ...y, at: nextOf(x, end(0)) }; // сегодня и так уже не будет — не трогаем
      else if (once === 'завтра') {
        // ближайшее — завтра: перескакиваем завтра; ближайшее сегодня — оставляем и помечаем завтрашний день пропуском
        z = x.at > end(0) && x.at <= end(1) ? { ...y, at: nextOf(x, end(1)) } : x.at <= end(0) ? { ...y, skip: [end(0) + 1, end(1)] } : { ...y };
      } else z = { ...y, at: nextOf(x, x.at) };
      if (!z.at) return x;
      if (z.at === x.at && !z.skip) return x; // сегодня по нему и так ничего — не трогаем и не называем
      z.id = newId(now);
      out.push(z);
      return z;
    });
    this.save();
    return out;
  }
  due(now = Date.now()) {
    this.roll(now);
    return this.list().filter((x) => x.at <= now);
  }
  // что отменить: { gone: [...] } | { ask: [...] } (несколько и непонятно какое)
  pick(p, now = Date.now()) {
    const all = this.list();
    let c = all;
    if (p.except) {
      const keep = new Set(hitsOf(p.except, all).map((x) => x.id));
      if (!keep.size) return { gone: [], miss: true }; // «кроме кота» — такого нет: ничего не трогаем
      return { gone: all.filter((x) => !keep.has(x.id)), kept: all.filter((x) => keep.has(x.id)) };
    }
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
    if (!c.length) return all.length ? { gone: [], miss: true } : { gone: [] }; // «отмени таймер», а стоят только напоминания
    if (p.scope === 'all' || c.length === 1 || p.q) return { gone: c };
    const last = [...c].sort((a, b) => b.set - a.set)[0];
    if (now - last.set < 10 * 60000) return { gone: [last] }; // «ой, отмени» сразу после — последнее; через час голое «отмени» — спросим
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
const WEEK_DAT = ['воскресеньям', 'понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам'];
// «каждый день в 9:00», «по будням в 10:00», «по вторникам и четвергам в 18:00», «каждые 2 часа», «каждый час с 10 до 18»
export function repText(r) {
  const ds = r.days ? [...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : null; // с понедельника
  const k = ds?.join();
  const days = !ds ? '' : k === '1,2,3,4,5' ? 'по будням' : k === '6,0' ? 'по выходным' : `по ${ds.map((d) => WEEK_DAT[d]).join(', ').replace(/, ([^,]+)$/, ' и $1')}`;
  if (r.every) {
    const e = r.every === 3600000 ? 'каждый час' : r.every === 1800000 ? 'каждые полчаса' : r.every === 5400000 ? 'каждые полтора часа' : `каждые ${durText(r.every)}`;
    const win = r.win && (r.win[0] !== 8 || r.win[1] !== 23) && (r.win[0] !== 7 || r.win[1] !== 22) && (r.win[0] !== 7 || r.win[1] !== 21) ? ` с ${r.win[0]} до ${r.win[1]}` : '';
    return `${days ? `${days} ` : ''}${e}${win}`;
  }
  return `${days || 'каждый день'} в ${r.h}:${String(r.m).padStart(2, '0')}`;
}
// «20 минут», «час», «1 час 30 минут», «30 секунд»
export function durText(ms, exact = false) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} ${plural(s, 'секунду', 'секунды', 'секунд')}`;
  // таймер на 90 секунд — «1 минуту 30 секунд», а не «2 минуты»
  if (exact && s < 3600 && s % 60) return `${Math.floor(s / 60)} ${plural(Math.floor(s / 60), 'минуту', 'минуты', 'минут')} ${s % 60} ${plural(s % 60, 'секунду', 'секунды', 'секунд')}`;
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
  x.type === 'timer' ? `таймер на ${durText(x.dur, true)}` : x.type === 'pomo' ? 'помидор' : x.type === 'break' ? 'конец перерыва' : x.text || (x.type === 'alarm' ? 'будильник' : 'напоминание без текста');
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

// подтверждение — сразу и сами, без модели
export function confirmLine(x, now = Date.now(), { kids = false, phoneTip = false } = {}) {
  const tip = phoneTip ? ' Только не сворачивай меня: в фоне телефон меня усыпляет — тогда напомню, как вернёшься.' : '';
  if (x.rep) {
    const ok = kids ? 'Хорошо!' : rnd(['Ок,', 'Договорились,', 'Принято,']);
    const cap = (s) => (ok.endsWith('!') ? s[0].toUpperCase() + s.slice(1) : s);
    const verb = x.type === 'alarm' ? 'буду будить' : 'буду напоминать';
    const first = x.rep.every || dayStartOf(x.at) !== dayStartOf(now) ? ` Первый раз — ${atText(x.at, now)}.` : '';
    const quiet = x.rep.every && x.rep.win && (x.rep.win[0] > 0 || x.rep.win[1] < 24) && !/ с \d/.test(repText(x.rep)) ? ' Ночью молчу.' : '';
    return [`${ok} ${cap(`${verb} ${repText(x.rep)}${tail(x.text)}.`)}${first}${quiet}${tip}`, kids ? 'happy' : 'wink'];
  }
  if (x.type === 'pomo') return [`Помидор пошёл: двадцать пять минут работаем, я тихо сижу. Потом — пять минут перерыв.${tip}`, 'wink'];
  if (x.type === 'timer') return [`Таймер на ${durText(x.dur, true)} пошёл! Динькну ${atText(x.at, now)}.${tip}`, 'happy'];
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
  if (err === 'when') return [`Во сколько напоминать? Скажи, например: «${kids ? 'каждый день в 8 утра напоминай чистить зубы' : 'каждый день в 9 утра напоминай пить таблетки'}».`, 'thinking'];
  if (err === 'wtime') return ['Во сколько? Скажи, например: «напомни в среду в 10 …» или «в субботу утром …».', 'thinking'];
  if (err === 'day') return [kids ? 'Так далеко я считать не умею. Скажи «напомни завтра в 8 утра …» или «напомни в субботу в 10 …».' : 'Даты и «через неделю» пока не понимаю. Скажи «напомни в пятницу в 15:00 …», «завтра в 9 …» или «через 3 дня в 12 …».', 'thinking'];
  if (err === 'two') return ['Давай по одному: сначала «каждый день в 9 утра напоминай …», потом так же на второе время.', 'thinking'];
  if (err === 'often') return ['Чаще раза в 15 минут не буду — замучаю. Скажи, например: «каждые 30 минут напоминай размяться».', 'laugh'];
  if (err === 'rare') return ['Так редко повторять не умею. Скажи «каждый день в 9 напоминай …» или «по понедельникам в 10 напоминай …».', 'thinking'];
  if (err === 'replimit') return [`Повторяющихся у меня уже ${REMIND.repMax} — больше не удержу. Отмени какое-нибудь: «отмени напоминание про …».`, 'embarrassed'];
  return ['Хм, не понял, когда напомнить.', 'thinking'];
}
export function dupLine(x, now = Date.now()) {
  return [`Уже стоит: ${what(x)} — ${x.rep ? repText(x.rep) : x.type === 'timer' ? atText(x.at, now) : whenText(x, now)}.`, 'wink'];
}
function listOf(items, now) {
  return items
    .slice(0, 4)
    .map((x) => (x.rep ? `${repText(x.rep)} — ${what(x)}` : `${atText(x.at, now)} — ${what(x)}${x.at - now > 30000 && x.at - now < 3 * 3600000 ? ` (ещё ${durText(Math.max(60000, x.at - now))})` : ''}`))
    .join('; ');
}
export function listLine(items, now = Date.now()) {
  if (!items.length) return ['Напоминаний нет. Скажи, например: «напомни через 20 минут выпить воды» — поставлю.', 'neutral'];
  const more = items.length > 4 ? `; и ещё ${items.length - 4}` : '';
  return [`${items.length === 1 ? 'Стоит одно' : `Стоят ${items.length}`}: ${listOf(items, now)}${more}.`, 'thinking'];
}
// разовое под «отмени все на сегодня/завтра»: только то, что стоит в этот день; «один раз» — любое
export function onceHits(x, once, now = Date.now()) {
  if (once !== 'сегодня' && once !== 'завтра') return true;
  const k = once === 'сегодня' ? 0 : 1;
  const d0 = new Date(now).setHours(0, 0, 0, 0);
  const a = new Date(d0).setDate(new Date(d0).getDate() + k);
  const b = new Date(d0).setDate(new Date(d0).getDate() + k + 1);
  return x.at >= a && x.at < b;
}
const whatAll = (xs) => `${xs.slice(0, 5).map(what).join(', ')}${xs.length > 5 ? ` и ещё ${xs.length - 5}` : ''}`;
export function cancelLine(r, now = Date.now()) {
  if (r.none) return [`На ${r.none} ничего не стоит — отменять нечего.`, 'neutral'];
  const day = r.once === 'сегодня' ? 'сегодня' : r.once === 'завтра' ? 'завтра' : 'в этот раз';
  const rest = `${r.gone?.length ? ` Разовое отменил: ${whatAll(r.gone)}.` : ''}${r.kept?.length ? ` Оставил: ${whatAll(r.kept)}.` : ''}`;
  if (r.skipped?.length === 1) return [`Ок, ${day} не напомню${tail(what(r.skipped[0]))}. Дальше — как обычно, ${repText(r.skipped[0].rep)}; следующий раз ${atText(r.skipped[0].at, now)}.${rest}`, 'wink'];
  if (r.skipped?.length) return [`Ок, ${day} не напомню: ${whatAll(r.skipped)}. Дальше — как обычно.${rest}`, 'wink'];
  if (r.idle) {
    const calm = `${day === 'сегодня' ? 'сегодня' : day === 'завтра' ? 'завтра' : 'в этот раз'} по ${r.idle > 1 ? 'повторяющимся' : 'повторяющемуся'} и так ничего не будет — ${r.idle > 1 ? 'правила остались' : 'правило осталось'}`;
    return r.gone?.length ? [`Отменил: ${whatAll(r.gone)}. А ${calm}.${r.kept?.length ? ` Оставил: ${whatAll(r.kept)}.` : ''}`, 'wink'] : [`${calm[0].toUpperCase()}${calm.slice(1)}.${rest}`, 'neutral'];
  }
  if (r.kept?.length && !r.gone.length) return [`Ничего, кроме «${what(r.kept[0])}», не стоит — отменять нечего.`, 'neutral'];
  if (r.kept?.length) return [`Отменил ${r.gone.length} ${plural(r.gone.length, 'штуку', 'штуки', 'штук')}, оставил: ${r.kept.slice(0, 2).map(what).join(', ')}.`, 'wink'];
  if (r.ask) return [`${r.once ? 'Какое пропустить?' : 'Какое отменить?'} Стоят: ${listOf(r.ask, now)}. Скажи «все» или «про …».`, 'thinking'];
  if (r.miss) return ['Такого напоминания не нашёл. Спроси «какие напоминания?» — перечислю.', 'thinking'];
  if (!r.gone.length) return ['Отменять нечего — ничего не стоит.', 'neutral'];
  if (r.gone.length === 1) return [`Отменил: ${what(r.gone[0])}${r.gone[0].rep ? ` (${repText(r.gone[0].rep)}) — больше не напомню` : ''}.`, 'wink'];
  return [`Отменил ${r.gone.length} ${plural(r.gone.length, 'штуку', 'штуки', 'штук')}: ${whatAll(r.gone)}.`, 'wink'];
}
// в срок. late — на сколько опоздали (мс); why — почему («комп спал», «телефон меня усыпил»)
// missed — сработали, пока приложение было закрыто (после перезапуска); away — пока экран был заблокирован
export function fireLine(items, now = Date.now(), { kids = false, quiet = false, why = '', missed = false, away = false } = {}) {
  const x = items[0];
  const late = now - x.at;
  if (missed || away || items.length > 1) {
    const head = missed ? 'Пока меня не было, было' : away ? 'Пока тебя не было, было' : `${late > REMIND.lateMs ? `Опоздал на ${durText(late)}${why ? ` — ${why}` : ''}. ` : ''}Сработало сразу ${items.length}`;
    const body = items.slice(0, 3).map((y) => `${atText(y.at, y.at)} — ${what(y)}`).join('; ');
    return [`${quiet ? 'Тс-с… ' : ''}${head}: ${body}${items.length > 3 ? `; и ещё ${items.length - 3}` : ''}.`, quiet ? 'sleepy' : 'surprised', quiet ? 'softBell' : 'chime'];
  }
  if (late > REMIND.lateMs) {
    const pre = `Опоздал на ${durText(late)}${why ? ` — ${why}` : ''}. `;
    const at = atText(x.at, now);
    if (x.type === 'timer') return [`${pre}Таймер на ${durText(x.dur, true)} закончился ${at}.`, 'embarrassed', quiet ? 'softBell' : 'ding'];
    if (x.type === 'pomo') return [`${pre}Помидор закончился ${at}. Перерыв пять минут — с этой минуты.`, 'embarrassed', quiet ? 'softBell' : 'ding'];
    if (x.type === 'break') return [`${pre}Перерыв кончился ${at}. Скажи «помидор» — запущу ещё один.`, 'embarrassed', 'softBell'];
    return [`${pre}${x.type === 'alarm' ? `Будильник был ${at}` : 'Ты просил напомнить'}${x.text ? tail(x.text) : x.type === 'alarm' ? '' : ` ${at}`}.`, 'embarrassed', quiet ? 'softBell' : 'chime'];
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  if (quiet) return [`Тс-с… тихонько напоминаю${tail(what(x))}.`, 'sleepy', 'softBell'];
  if (x.type === 'timer') return [`${cap(rnd(['динь! ', 'дзынь! ']))}Таймер на ${durText(x.dur, true)} — всё!`, 'happy', 'ding'];
  if (x.type === 'pomo') return [`${cap('динь! Помидор готов — двадцать пять минут позади. Перерыв пять минут: встань, потянись, попей воды.')}`, 'love', 'ding'];
  if (x.type === 'break') return [`${cap('перерыв всё! Погнали дальше? Скажи «помидор» — запущу ещё один.')}`, 'happy', 'chime'];
  if (x.type === 'alarm') return [`${cap(`дзынь-дзынь! Будильник${x.text ? `: ${x.text}` : ''}!`)}`, 'surprised', 'alarmBell'];
  if (!x.text && x.rep) return [`Динь! Ты просил напоминать ${repText(x.rep)}.`, 'surprised', 'chime'];
  // «прошло час», «прошло минуту» — не по-русски: «через час — время!»
  if (!x.text) return [`${cap(`динь! Ты просил напомнить ${x.abs ? `— уже ${clockOf(x.at)}.` : `через ${durText(x.dur)} — время!`}`)}`, 'surprised', 'chime'];
  const pro = tail(x.text).startsWith(' ');
  const t = kids ? `эй! Ты просил напомнить${tail(x.text)}!` : rnd([`эй! Ты просил напомнить${tail(x.text)}.`, `напоминаю${tail(x.text)}!`, ...(pro ? [] : [`динь-динь! Пора${tail(x.text)}.`])]);
  return [`${cap(t)}`, 'surprised', 'chime'];
}
// для заметки модели: что стоит сейчас (ставит приложение, не модель)
export function remindNote(items, now = Date.now()) {
  if (!items.length) return '';
  const pomo = items.find((x) => x.type === 'pomo');
  const list = items.slice(0, 5).map((x) => `${x.rep ? `${repText(x.rep)} (ближайшее ${atText(x.at, now).replace(/^в /, '')})` : atText(x.at, now).replace(/^в /, '')} — ${what(x)}`).join(', ');
  return `стоят напоминания (их ставит и говорит само приложение): ${list}${pomo ? `; идёт помидор, до перерыва ещё ${durText(Math.max(60000, pomo.at - now))} — он работает: не отвлекай, отвечай коротко` : ''}`;
}
export const setNote = (x, now = Date.now()) => `приложение само поставило ${x.rep ? `повторяющееся напоминание ${repText(x.rep)}` : `напоминание ${atText(x.at, now)}`} (${what(x)}) и уже подтвердило вслух — сработает само, не обещай напомнить ещё раз`;
export const focusOn = (items, now = Date.now()) => items.some((x) => x.type === 'pomo' && x.at > now);

// ---------- [быстро] часы, календарь и честный случай — сами, без модели ----------
// «который час», «какое сегодня число», «сколько до Нового года», «подбрось монетку», «кинь кубик», «случайное число от 1 до 100».
// 0 токенов и 0 мс: часы у приложения точнее (модели время приходит только заметкой), а честного случая у модели нет вовсе —
// «монетка» у неё чаще «орёл», «от 1 до 10» — чаще 7. Только реплика целиком: «сколько времени займёт ремонт?» и
// «который час в Токио?» уходят модели, как раньше
const Q_LEAD = '(?:(?:а|ну|слушай|скажи|подскажи|скажи-ка|давай|колобок|клод|claude|бадди|пожалуйста|плиз|знаешь|ты\\s+не\\s+знаешь|не\\s+знаешь|а\\s+ты\\s+знаешь)[\\s,]+)*';
const Q_TAIL = '(?:[\\s,]+(?:сейчас|щас|у\\s+тебя|пожалуйста|плиз|не\\s+знаешь|подскажи|скажи))*';
const qre = (body) => new RegExp(`^${Q_LEAD}(?:${body})${Q_TAIL}$`, 'iu');
const Q_NOW = '(?:(?:сейчас|щас)\\s+)?';
const Q_TIME = qre(`(?:который|сколько)\\s+${Q_NOW}(?:час|времени|время|на\\s+часах)|какое\\s+${Q_NOW}время|время\\s+(?:сколько|какое)|сколько\\s+натикало|what\\s+time\\s+is\\s+it`);
const Q_TODAY = '(?:(?:сегодня|сейчас|у\\s+нас)\\s+)?';
const Q_DATE = qre(
  `какое\\s+${Q_TODAY}число(?:\\s+сегодня)?|какой\\s+${Q_TODAY}день(?:\\s+недели)?(?:\\s+сегодня)?|какая\\s+${Q_TODAY}дата(?:\\s+сегодня)?|сегодня\\s+(?:какое\\s+число|какой\\s+день(?:\\s+недели)?)|what\\s+day\\s+is\\s+it(?:\\s+today)?`,
);
const Q_YEAR = qre(`какой\\s+${Q_TODAY}(?:сейчас\\s+)?год|который\\s+${Q_TODAY}год`);
const Q_NY = qre('сколько\\s+(?:еще\\s+|ещё\\s+)?(?:дней\\s+|часов\\s+|минут\\s+|секунд\\s+|времени\\s+)?(?:осталось\\s+)?до\\s+нового\\s+года(?:\\s+осталось)?|когда\\s+(?:уже\\s+)?(?:будет\\s+)?новый\\s+год|через\\s+сколько\\s+(?:дней\\s+)?(?:будет\\s+)?новый\\s+год');
const Q_COIN = qre('(?:подбрось|подкинь|брось|кинь|подбрасывай|кидай)\\s+(?:мне\\s+|нам\\s+)?(?:монетк[уа]|монету|жребий)|орел\\s+или\\s+решка|решка\\s+или\\s+орел');
const Q_DICE = qre('(?:брось|кинь|подбрось|подкинь|кидай|бросай)\\s+(?:мне\\s+|нам\\s+)?(?:кубик|кубики|кости|кость)');
const Q_NUMW = { нуля: 0, одного: 1, двух: 2, трех: 3, четырех: 4, пяти: 5, шести: 6, семи: 7, восьми: 8, девяти: 9, десяти: 10, двадцати: 20, тридцати: 30, пятидесяти: 50, ста: 100, сотни: 100, тысячи: 1000 };
const Q_N = `(-?\\d{1,6}|${Object.keys(Q_NUMW).join('|')})`;
const Q_RAND = qre(`(?:(?:назови|выбери|скажи|дай|придумай|сгенерируй|загадай\\s+и\\s+скажи)\\s+(?:мне\\s+)?(?:любое\\s+|случайное\\s+|рандомное\\s+)?|случайное\\s+|рандомное\\s+)число\\s+от\\s+${Q_N}\\s+до\\s+${Q_N}`);
// [НГ] салют: с глаголом — круглый год; голое «салют» у взрослых значит «привет» — ловим его только детям и 31.12–2.01
const Q_SALUTE = qre('(?:(?:запусти|запускай|покажи|сделай|устрой|бабахни|хочу|давай|можно|ещ[её]|еще)\\s+(?:нам\\s+|мне\\s+)?(?:ещ[её]\\s+|еще\\s+)?(?:салют|салютик|фейерверк)|(?:ура[\\s,!]+)?(?:салют|салютик|фейерверк)(?:\\s+(?:давай|ещ[её]|еще))?)');
const Q_SALUTE_VERB = /^(?:[^\s]+\s+)*?(?:запусти|запускай|покажи|сделай|устрой|бабахни|хочу|давай|можно)\s/u;
// [быстро] «как тебя зовут», «ты кто», «сколько тебе лет», «где ты живёшь», «что ты умеешь» — дети спрашивают это постоянно,
// а ответ всегда один и тот же. Свой ответ честный (ИИ, программа) и знает, что приложение умеет на самом деле
// [фикс QA59] без английского: ответы — по-русски, а по-английски спрашивает тот, кому модель ответит по-английски
const Q_NAME = qre('как\\s+(?:тебя|вас)\\s+(?:зовут|звать)|как\\s+твое\\s+имя|какое\\s+у\\s+тебя\\s+имя');
const Q_WHO = qre('(?:кто\\s+ты|ты\\s+кто)(?:\\s+такой)?');
const Q_AGE = qre('сколько\\s+тебе\\s+(?:лет|годиков|годков)');
const Q_HOME = qre('где\\s+ты\\s+(?:живешь|обитаешь)');
const Q_CAN = qre('что\\s+ты\\s+(?:умеешь|можешь)(?:\\s+делать)?|что\\s+ты\\s+вообще\\s+(?:умеешь|можешь)');
const ABOUT = {
  name: {
    kids: [['Я Клод! Круглый, оранжевый и живу на грибе. {askName}', 'love'], ['Меня зовут Клод. Можно и «колобок» — я не обижаюсь!', 'happy']],
    grown: [['Клод. Тот самый, только круглый и на грибе.', 'smug'], ['Я Клод. Для друзей — колобок на грибе.', 'wink']],
  },
  who: {
    kids: [['Я Клод — ИИ, то есть умная программа. Просто выгляжу как колобок на летающем острове.', 'happy'], ['Я Клод! Я программа-помощник: отвечаю на вопросы «почему», загадываю загадки{andToons}.', 'wink']],
    grown: [['Я Клод — ИИ, которого посадили на гриб. Болтаю, помогаю и иногда делаю сальто.', 'smug'], ['Клод, ИИ от Anthropic. В этой версии — круглый и с короной-искоркой.', 'wink']],
  },
  age: {
    kids: [['У программ нет дней рождения — бывают новые версии! А сальто я уже умею, значит, взрослый.', 'laugh'], ['Колобкам считают не годы, а сальто. Их у меня уже очень много!', 'wink']],
    grown: [['У ИИ возраст считают версиями, а не годами. По колобочьим меркам — молодой и перспективный.', 'smug'], ['Достаточно, чтобы сидеть на грибе без присмотра.', 'wink']],
  },
  home: {
    kids: [['На маленьком летающем острове: гриб-табуретка, деревце и кружка. А по-настоящему — внутри {dev}.', 'happy']],
    grown: [['На летающем островке в углу твоего {scr}. Гриб, деревце, кофе — всё своё.', 'happy'], ['Внутри {dev}, на острове с грибом. Аренда — ноль, вид — отличный.', 'smug']],
  },
};
const CAN = {
  kids: [
    ['Много чего! Отвечать на «почему», загадывать загадки, {toons}танцевать и делать сальто. Скажи «станцуй» — проверим!', 'happy'],
    ['Загадки со звёздочками, {toonsHow}салют, монетка и кубик. Ещё могу поставить таймер. С чего начнём?', 'wink'],
  ],
  grown: [
    ['Болтать, {see}, {expl}ставить напоминания, таймеры и помидор. Ну и сальто, конечно.', 'smug'],
    ['Скажи «напомни через двадцать минут…», «помидор» или «почему небо синее» — и увидишь.{seeTip}', 'wink'],
  ],
};
const MONTH_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEK_NOM = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const DICE_W = ['', 'единица', 'двойка', 'тройка', 'четвёрка', 'пятёрка', 'шестёрка'];
const rnd2 = (rand, arr) => arr[Math.floor(rand() * arr.length)];
const qNum = (s) => (s in Q_NUMW ? Q_NUMW[s] : Number(s));
const qNorm = (s) =>
  String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}«»"“”„]/gu, ' ')
    .replace(/[\s,.!?…:;)(]+$/u, '')
    .replace(/^[\s,.!?…:;)(]+/u, '')
    .replace(/\s+/g, ' ');
// «1 минуту» → «1 минута»: после тире нужен именительный, durText — для «через …»
const nomDur = (ms) => ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))} ${plural(Math.max(1, Math.round(ms / 1000)), 'секунда', 'секунды', 'секунд')}` : durText(ms).replace(/минуту/g, 'минута').replace(/секунду/g, 'секунда');
// до Нового года: «через 2 дня», «завтра», «сегодня в полночь — через 3 часа 20 минут»; 1–10 января — «уже наступил»
function nyLine(now, kids) {
  const d = new Date(now);
  if (d.getMonth() === 0 && d.getDate() === 1 && d.getHours() < 3) return ['Только что наступил! С Новым годом!', 'laugh']; // в 0:05 «ты что, проспал?» — мимо
  if (d.getMonth() === 0 && d.getDate() <= 10) return [kids ? 'Новый год уже наступил! Теперь он новый-новый, совсем свежий.' : 'Уже наступил! Ты что, проспал? Бывает.', 'laugh'];
  const ny = new Date(d.getFullYear() + 1, 0, 1).getTime();
  const days = Math.round((ny - dayStartOf(now)) / 86400000);
  if (days <= 1) return [`Сегодня в полночь! До неё — ${nomDur(Math.max(1000, ny - now))}.`, 'surprised']; // «осталось минуту» — не по-русски
  if (days === 2) return [kids ? 'Завтра в полночь! Осталось совсем чуть-чуть — один денёк.' : 'Завтра в полночь. Один день — успеешь доделать всё, что не доделал за год. Шучу.', 'happy'];
  return [`До Нового года ${days} ${plural(days, 'день', 'дня', 'дней')}.`, 'happy'];
}
// → { line: [текст, эмоция], parts?: [{ text, emotion }] (зачин отдельно — «Подбрасываю…» и пауза перед ответом), kind } | null
// explainers / screen — включены ли окошки-мультики и доступ к экрану (в настройках), name — как зовут человека (если знаем)
export function quickAsk(raw, { now = Date.now(), kids = false, night = false, rand = Math.random, fest = false, phone = false, explainers = true, screen = true, name = '' } = {}) {
  const t = qNorm(raw);
  if (!t || t.length > 60) return null;
  const who = kids ? 'kids' : 'grown';
  const about = Q_NAME.test(t) ? 'name' : Q_WHO.test(t) ? 'who' : Q_AGE.test(t) ? 'age' : Q_HOME.test(t) ? 'home' : Q_CAN.test(t) ? 'can' : null;
  if (about) {
    // [фикс QA59] «что умеешь» — только то, что включено: мультики и экран выключают в настройках; имя уже знаем — не спрашиваем
    const look = phone || screen;
    const slot = {
      dev: phone ? 'телефона' : 'компьютера', scr: phone ? 'телефона' : 'экрана',
      see: phone ? 'разглядывать фото' : screen ? 'смотреть на экран, если попросишь' : 'шутить',
      seeTip: !look ? '' : phone ? ' А фото пришли кнопкой камеры — разгляжу.' : ' А «посмотри на экран» — гляну, что у тебя там.',
      expl: explainers ? 'объяснять с картинками, ' : '', toons: explainers ? 'показывать мультики, ' : '', toonsHow: explainers ? 'мультики про то, как всё устроено, ' : '',
      andToons: explainers ? ' и показываю мультики' : ' и делаю сальто',
      askName: String(name).trim() ? `А ты — ${String(name).trim().slice(0, 40)}, я помню!` : 'А тебя как зовут?', // [фикс QA60] имя с пробелом по краям
    };
    const [l, e] = rnd2(rand, about === 'can' ? CAN[who] : ABOUT[about][who]);
    return { kind: 'about', line: [l.replace(/\{(\w+)\}/g, (m, k) => slot[k] ?? m), e] };
  }
  const d = new Date(now);
  const h = d.getHours();
  if (Q_TIME.test(t)) {
    const c = clockOf(now);
    // [НГ] новогодняя ночь — ребёнок не спит законно: не «пора спать», а сколько до полуночи / «наступил!»
    // взрослому в 23:42 31-го — тоже не «поздновато уже»
    if (d.getMonth() === 11 && d.getDate() === 31 && h >= (kids ? 21 : 22)) return { kind: 'time', line: [`${kids ? 'Уже' : 'Сейчас'} ${c}. До Нового года — ${nomDur(Math.max(1000, new Date(d.getFullYear() + 1, 0, 1).getTime() - now))}!`, 'surprised'] };
    if (d.getMonth() === 0 && d.getDate() === 1 && h < 1) return { kind: 'time', line: [`${kids ? 'Уже' : 'Сейчас'} ${c}. Новый год наступил! С Новым годом!`, 'laugh'] };
    if (kids && night && h >= 5 && h < 8) return { kind: 'time', line: [`Сейчас ${c}. Рано-рано! Ещё можно поспать, а я посторожу остров.`, 'sleepy'] }; // 6:40 — не «поздно»
    if (kids && night) return { kind: 'time', line: [`Уже ${c}. Ой, поздно! Пора спать, а я посторожу остров.`, 'sleepy'] };
    const tail = kids
      ? h < 12 ? ' Впереди целый день!' : h >= 18 ? ' Уже вечер.' : ''
      : h < 5 ? ' Глубокая ночь, между прочим.' : h < 12 ? ' Утро в разгаре.' : h >= 22 ? ' Поздновато уже.' : h >= 18 ? ' Вечер.' : '';
    return { kind: 'time', line: [`Сейчас ${c}.${tail}`, kids || h < 22 ? 'happy' : 'sleepy'] };
  }
  if (Q_DATE.test(t)) {
    // 20–31 декабря — заодно сколько до Нового года
    const left = d.getMonth() === 11 && d.getDate() >= 20 ? Math.round((new Date(d.getFullYear() + 1, 0, 1).getTime() - dayStartOf(now)) / 86400000) : 0;
    const ny = d.getMonth() === 0 && d.getDate() <= 2 ? ' С Новым годом!' : !left ? '' : left <= 1 ? ' А в полночь — Новый год!' : left === 2 ? ' Завтра — новогодняя ночь!' : ` До Нового года ${left} ${plural(left, 'день', 'дня', 'дней')}.`;
    return { kind: 'date', line: [`Сегодня ${WEEK_NOM[d.getDay()]}, ${d.getDate()} ${MONTH_GEN[d.getMonth()]}.${ny}`, 'happy'] };
  }
  if (Q_YEAR.test(t)) return { kind: 'date', line: [`Сейчас ${d.getFullYear()} год.${d.getMonth() === 0 && d.getDate() <= 2 ? ' Совсем новенький! С Новым годом!' : d.getMonth() === 11 && d.getDate() === 31 ? ' Но уже последний день!' : ''}`, 'happy'] };
  if (Q_NY.test(t)) return { kind: 'ny', line: nyLine(now, kids) };
  if (Q_SALUTE.test(t) && (kids || fest || Q_SALUTE_VERB.test(t))) {
    const line = kids ? rnd2(rand, ['Пиу-пиу… БАБАХ! Салют — для тебя!', 'Внимание, салют! Три, два, один — ба-бах!', 'Ура! Салют над островом! Гриб, не пугайся.']) : rnd2(rand, ['Пиу… бабах! Салют за счёт заведения.', 'Салют! Соседи по рабочему столу в восторге.', 'Ба-бах! Красиво же? Я сам заряжал.']);
    return { kind: 'salute', line: [line, 'laugh'] };
  }
  if (Q_COIN.test(t)) {
    const r = rand() < 0.5 ? 'Орёл!' : 'Решка!';
    return { kind: 'coin', line: [`Подбрасываю… ${r}`, 'surprised'], parts: [{ text: 'Подбрасываю…', emotion: 'thinking' }, { text: r, emotion: 'surprised' }] };
  }
  if (Q_DICE.test(t)) {
    const n = 1 + Math.floor(rand() * 6);
    const r = `Выпала ${DICE_W[n]}!`;
    return { kind: 'dice', line: [`Кидаю… ${r}`, n === 6 ? 'laugh' : 'surprised'], parts: [{ text: 'Кидаю…', emotion: 'thinking' }, { text: r, emotion: n === 6 ? 'laugh' : 'surprised' }] };
  }
  const m = t.match(Q_RAND);
  if (m) {
    let [a, b] = [qNum(m[1]), qNum(m[2])];
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    if (a > b) [a, b] = [b, a];
    if (b - a < 1) return null;
    const n = a + Math.floor(rand() * (b - a + 1));
    return { kind: 'rand', line: [`Хм… ${n}!`, 'smug'], parts: [{ text: 'Хм…', emotion: 'thinking' }, { text: `${n}!`, emotion: 'smug' }] };
  }
  return null;
}
