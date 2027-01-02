// Режиссёр: связывает сцену, голос, микрофон и "мозг" в main-процессе.
import { BuddyScene } from './scene.js';
import { Voice, Mic } from './voice.js';
import { Sfx } from './sfx.js';
import { KIDS_NOTICE, kidsInput, kidsMask, kidsShown, kidsSoften, kidsWhole } from './kids.mjs';
import { IDEA, IDEA_SHRUG, IDEA_TASK, IDEA_NUDGE, KID_IDLE, KID_OPEN, KID_BACK, kidNight, kidNightPool, nextBreak, breakShown, ideaPool, starGate, starNote, starRefund, KID_POKES, KID_POKE3, RIDDLES, RIDDLE, RIDDLE_LEAD, RIDDLE_WAIT, RIDDLE_OFFER, FACT_OFFER, factWant, kidFacts, riddleWant, riddleNote, bankNote, kidIdle, nightKind, RIDDLE_AGAIN, riddleAgain, riddleHint, STARS_ASK, starsLine, holidayLines, afterLines, newYearLines, RIDDLE_HINT, NEW_YEAR, nyClock, NY_MINUTE, NY_MIDNIGHT, NY_CHEER, nyFest, nyTogether, NY_MET, NY_TOGETHER, NY_TOGETHER_NOTE, squeezeSaid } from './ideas.mjs';
import { moodOf } from './mood.mjs';
import { Explainer } from './explainer.js';
import { makeQuality } from './quality.mjs';
import { REMIND, Reminders, remindParse, confirmLine, errLine, dupLine, listLine, cancelLine, onceHits, fireLine, remindNote, setNote, focusOn, quickAsk } from './remind.mjs';

const api = window.buddy || (await import('./mock-bridge.js')).createMock();
const $ = (id) => document.getElementById(id);
const els = {
  canvas: $('scene'),
  bubble: $('bubble'),
  bubbleText: $('bubbleText'),
  status: $('status'),
  chat: $('chat'),
  input: $('chatInput'),
  mic: $('micBtn'),
  look: $('lookBtn'),
  close: $('closeBtn'),
  menu: $('menu'),
  toast: $('toast'),
  you: $('you'),
  voiceMode: $('voiceModeBtn'),
  log: $('log'),
  logBtn: $('logBtn'),
  fx: $('fx'),
  piggy: $('piggy'),
  piggyN: $('piggyN'),
};

const scene = new BuddyScene(els.canvas);
const voice = new Voice();
const mic = new Mic();
let cfg = await api.getConfig();
voice.configure(cfg);
const sfx = new Sfx();
sfx.setMuted(cfg.muted);
voice.babbler = (freq, dur, off, vol) => sfx.blipVoice(freq, dur, off, vol); // «бла-бла» звучит через общий WebAudio
voice.hush = () => sfx.hushVoice();
// нейроголос: звук фразы готовит main (ключ там), играет WebAudio того же контекста, что «бла» — липсинк по громкости,
// и мультик может записать голос (voice.captureStream()). Без ключа / при ошибке — системный голос, как раньше
voice.neural = api.tts ? (text, o) => api.tts(text, o) : null;
voice.neuralCancel = () => api.ttsCancel?.();
voice.audioCtx = () => (sfx.ready(), sfx.ctx);
voice.onNeuralFail = (code) => {
  if (code === 'tts_not_configured' || code === 'tts_cancelled') return;
  // [фикс QA60] голос OpenAI выключили: main присылает config с ttsGone — колобок скажет сам (ttsSunsetNotice), второй тост не нужен
  if (code === 'tts_model' && (cfg.ttsProvider || 'openai') === 'openai' && !voice.goneWait) {
    voice.goneWait = true;
    return void setTimeout(() => (cfg.ttsGone ? ttsRetry() : neuralToast(code)), 1500);
  }
  neuralToast(code);
};
function neuralToast(code) {
  const why = { tts_auth: 'ключ не подошёл', tts_model: 'модель отключена (OpenAI tts-1 и gpt-4o-mini-tts — с 06.01.2027), возьми ElevenLabs или Яндекс', tts_voice: 'ElevenLabs не знает такой голос — вставь voice_id из своей библиотеки' }[code];
  toast(why ? `Нейроголос: ${why} — говорю системным голосом. Загляни в настройки голоса.` : 'Нейроголос не отвечает — пока говорю системным.', 6000);
}
voice.onPoorVoice = () => {
  if (cfg.ttsReady || cfg.ttsGone) return; // выключенный голос OpenAI объясняет свой тост (ttsSunsetNotice)
  try {
    if (localStorage.getItem('buddy.poorVoiceHint')) return;
    localStorage.setItem('buddy.poorVoiceHint', '1');
  } catch {
    /* без памяти — подскажем и в следующий раз */
  }
  toast('Системный голос звучит как робот. Живой голос: Настройки → Голос → Нейроголос (ключ ElevenLabs или Яндекса).', 9000);
};
// прозрачная кнопка в уголке: «бла-бла» писками ↔ настоящий голос
function renderVoiceMode() {
  const tts = cfg.voiceMode === 'tts';
  els.voiceMode.textContent = tts ? 'Аа' : 'бла';
  els.voiceMode.title = tts ? 'Говорит словами. Нажми — будет «бла-бла»' : 'Говорит «бла-бла». Нажми — будет словами';
}
renderVoiceMode();
els.voiceMode.addEventListener('click', async (e) => {
  e.stopPropagation();
  const mode = cfg.voiceMode === 'tts' ? 'babble' : 'tts';
  cfg = await api.setConfig({ voiceMode: mode });
  voice.configure(cfg);
  renderVoiceMode();
  // не посреди ответа: say() остановил бы голос и съел остаток ответа; и не в микрофон
  if (state.visible && !state.seq && !(reply && !reply.done) && !voice.active && !mic.recording) {
    say(mode === 'tts' ? 'Всё, теперь говорю словами.' : 'Бла-бла-бла! Так веселее.', mode === 'tts' ? 'smug' : 'laugh', { noNote: true });
  }
});
// маленький прозрачный чат поверх экрана: твои вопросы и его ответы (только эта сессия, на диск не пишем)
const LOG_MAX = 40;
let lastBuddy = { text: '', at: 0 }; // [напоминания] последняя реплика в чате: «…помидор или огурец?» → «помидор» — это ответ, а не фокус
function logChat(who, text) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  if (!text) return;
  if (who === 'buddy') lastBuddy = { text, at: Date.now() };
  const row = document.createElement('div');
  row.className = `msg ${who}`;
  row.textContent = who === 'you' && cfg.kidsMode ? kidsMask(text).text : text;
  els.log.appendChild(row);
  while (els.log.children.length > LOG_MAX) els.log.firstElementChild.remove();
  els.log.scrollTop = els.log.scrollHeight;
}
function renderLogBtn() {
  els.logBtn.classList.toggle('off', !cfg.showLog);
  els.logBtn.title = cfg.showLog ? 'Спрятать чат' : 'Показать чат: твои вопросы и его ответы';
}
renderLogBtn();
// объяснялка: окошко с 3D-сценкой, которое рисует Claude (show_explainer); пока оно открыто — чат-лог под ним спрятан
const GLANCE_Y = 0.8; // окошко сверху
// закрыли из-за блокировки экрана — это не «ты вернулся»: спящего не будим
$('explainer').addEventListener('pointerdown', () => touch(), true); // листает окошко — ребёнок тут (перерыв не рвёт)
const explainer = new Explainer($('explainer'), { onClose: () => { if (state.away) return; touch(); scene.setEmotion('wink', 1.5); }, onStep: (i, n) => onExplainerStep(i, n) });
// шаг объяснялки: колобок бросает взгляд на окошко; когда он молчит (листают кнопками или по таймеру) — ещё и рожица под шаг
const STEP_EMO = (i, n) => (i === 0 ? 'thinking' : i === n - 1 ? 'smug' : i % 2 ? 'surprised' : 'happy');
function onExplainerStep(i, n) {
  scene.glance = { x: 0, y: GLANCE_Y, until: scene.time + 1.6 };
  scene.nextGlance = scene.time + 3;
  if (i > 0 && !voice.active) {
    scene.setEmotion(STEP_EMO(i, n), 2.5);
    if (i === n - 1) sfx.tink?.();
  }
}
// шаги идут в такт речи: каждое новое предложение того же ответа — следующий шаг (таймер остаётся запасным)
explainer.hold = () => voice.active && Boolean(explainer.r) && explainer.r === reply && !explainer.manual;
// номер постановки фразы в очередь голоса: метка времени тут не годится — на грубом таймере (1 мс)
// «Смотри!» и открытие окошка попадают в одну миллисекунду
let enqSeq = 0;
function explainerOnSentence(item) {
  if (item?.scene != null) return explainer.cartoonAt(item.scene); // мультик: началась реплика сцены — показываем её сцену
  const r = item?.r;
  if (!explainer.open || explainer.manual || !r || r !== explainer.r) return;
  // «Смотри!», сказанное до окошка, в шаги не считаем — даже если голос дошёл до него уже после открытия
  if ((item.at || 0) <= (explainer.openedAt || 0)) return;
  if (explainer.heard++ > 0 && explainer.step < explainer.spec.steps.length - 1) explainer.go(explainer.step + 1);
}

// мультик (cartoon:true): реплики сцен — в общую очередь голоса (тот же голос, что у ответов, но словами — words);
// сцену листает начало реплики (item.scene). restart — пауза/перемотка/запись: прошлую озвучку обрываем
explainer.narrate = (lines, restart) => {
  if (restart) voice.stop();
  if (restart && cbWait.quiz) endWait(); // «ещё раз» / запись — смотрит мультик, а не в строку; загадку подождёт заново
  const g = voice.gen;
  lines.forEach((l, k) =>
    voice.enqueue({
      text: l.text, emotion: l.emotion, scene: l.scene, words: true, at: ++enqSeq,
      done: () => (voice.gen !== g ? explainer.cartoonStopped() : k === lines.length - 1 && (explainer.cartoonDone(), quizWait())),
    }),
  );
};
explainer.hush = () => voice.stop();
// загадку из мультика досмотрели — ждёт ответа, как на затею: смотрит на строку, мгновенно радуется ответу, Claude знает, о чём он
function quizWait() {
  const q = explainer.cartoon?.ended && explainer.spec?.quiz;
  if (!q || (cbWait.on && !cbWait.quiz)) return;
  // «Ещё раз» / запись — та же загадка: тот же ключ, вторую звезду за неё не дадут
  idea.asked = { t: `загадка из мультика: ${q}`, at: Date.now(), key: (explainer.spec.quizAt ||= Date.now()), task: false };
  hintInput('Твой ответ');
  waitAnswer({ shrug: IDEA_SHRUG, ms: 60000 });
  cbWait.quiz = cbWait.idea = true;
}
// звук в видео: всё, что играет через WebAudio. sfx.master (лепет, звуки) — после общей громкости ≈0,2, поэтому ×3;
// нейро-голос (если есть) — его шина voice.bus, её создаёт captureStream(). Системный голос в запись не попадает
explainer.recMusic = () => !(voice.cfg.ttsReady && voice.neural && !voice.cfg.muted && performance.now() >= voice.neuralOffUntil); // без нейроголоса — шкатулка
explainer.audioTap = () => {
  voice.captureStream?.();
  sfx.ready(); // создаёт и будит контекст; master берём и спящим — запись идёт из тапа, он проснётся
  return [[voice.bus, 1], [sfx.master, 3]];
};
explainer.onVideo = async (v) => {
  if (!v) return toast('Тут видео не записать — но мультик можно смотреть сколько хочешь!');
  const res = api.saveVideo ? await api.saveVideo(await v.blob.arrayBuffer(), v.ext, v.name).catch(() => null) : null;
  if (res?.ok) {
    pop('сохранил!', 'small');
    toast('Мультик лежит в папке «Видео» → Claude Buddy', 6000);
  } else toast('Не получилось сохранить мультик.');
};

function showExplainer(spec) {
  if (cfg.explainers === false || state.away) return; // экран заблокирован — сценку никто не увидит, а рисовать будет
  explainer.r = reply;
  explainer.heard = 0;
  explainer.openedAt = enqSeq; // всё, что уже в очереди голоса, — до окошка
  explainer.show(spec);
  logChat('buddy', `📺 ${spec.title}`);
  sfx.tink?.();
}
els.logBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  cfg = await api.setConfig({ showLog: !cfg.showLog });
  renderLogBtn();
});

// звуки сцены
scene.onImpact = () => sfx.boing();
scene.onSnap = () => sfx.tink();
scene.onThrust = (sec) => sfx.whoosh(sec);
scene.onIdleAct = (name) => {
  if (name === 'hum' && !focusOn(reminders.items)) { // помидор — не мурлычет
    noteOnce();
    sfx.blip();
    setTimeout(() => sfx.blip(), 220);
  }
};

const EMOTION_RE = /^(neutral|happy|laugh|surprised|sad|angry|thinking|love|smug|sleepy|scared|embarrassed|wink)$/i;
const ACTION_RE = /^(jetpack|backflip|dance|stretch|wave|hide|star)$/i; // star — ⭐ за отгадку, не трюк
// синонимы, которые модель иногда придумывает сама
const EMOTION_ALIAS = {
  excited: 'happy', joy: 'happy', joyful: 'happy', cheerful: 'happy', grin: 'happy', smile: 'happy',
  laughing: 'laugh', lol: 'laugh', shocked: 'surprised', shock: 'surprised', amazed: 'surprised', wow: 'surprised',
  cry: 'sad', crying: 'sad', upset: 'sad', mad: 'angry', annoyed: 'angry', furious: 'angry',
  confused: 'thinking', curious: 'thinking', hmm: 'thinking', shy: 'embarrassed', blush: 'embarrassed',
  proud: 'smug', sly: 'smug', tired: 'sleepy', afraid: 'scared', fear: 'scared', heart: 'love', calm: 'neutral',
};
// наклейки над головой — эмоции читаются даже на пёстром рабочем столе
const EMO_FX = { angry: '💢', scared: '💦', embarrassed: '💦', thinking: '❓', sad: '💧', love: '💕', surprised: '❗' };
let lastFx = { emo: '', at: 0 };
// облачко "подпрыгивает" и меняет цвет рамки вместе с эмоцией
function bubbleEmo(emo) {
  if (els.bubble.dataset.emo === emo) return;
  els.bubble.dataset.emo = emo;
  els.bubble.classList.remove('bump');
  void els.bubble.offsetWidth; // перезапуск анимации
  els.bubble.classList.add('bump');
}

function emoFx(emo) {
  bubbleEmo(emo);
  const icon = EMO_FX[emo];
  const now = performance.now();
  if (!icon || (lastFx.emo === emo && now - lastFx.at < 8000)) return;
  lastFx = { emo, at: now };
  sfx.pop(0.7);
  const p = scene.headScreen();
  const el = document.createElement('div');
  el.className = 'sticker';
  el.textContent = icon;
  el.style.left = `${p.x + 46}px`;
  el.style.top = `${p.y + 26}px`;
  els.fx.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}
// убираем то, что синтезатор прочитал бы вслух как мусор
// *ремарки* — только когда звёздочки стоят отдельно от слов (2*3 + 4*5 не трогаем)
const STAGE_RE = /(^|\s)\*[^*\n]{1,60}\*(?=\s|[.,!?…]|$)/g;
function cleanBubble(text) {
  const t = text.replace(STAGE_RE, '$1').replace(/\s+/g, ' ').trim();
  // детский режим: мат и «18+», проскочившие мимо правил, закрываем звёздочками (и в облачке, и в голосе)
  return cfg?.kidsMode ? kidsMask(t).text : t;
}
// для синтезатора: ещё и символы, которые он прочитал бы вслух как мусор
function cleanSpeech(text) {
  return cleanBubble(text)
    .replace(/&/g, ' и ') // Chromium отдаёт текст в SAPI как XML: & и <> могут сломать фразу
    .replace(/[<>]/g, ' ')
    .replace(/[\[\]`#~|]/g, '')
    .replace(/(^|\s)[*_]+|[*_]+(?=\s|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// хоткей по-человечески: CommandOrControl+Alt+Shift+L → Ctrl+Alt+Shift+L
const hk = (k) => (k || '').replace(/CommandOrControl|CmdOrCtrl/g, 'Ctrl');
// "мешок" без повторов: фраза не вернётся, пока не прозвучат остальные, и не пойдёт дважды подряд.
// [49] Короткие списки (BACK_LUNCH, WIGGLE_AGAIN, факты про космос) — тоже через мешок и журнал: раньше список
// короче трёх брался наугад и не помечался сказанным — «обед» звучал одной и той же фразой через день
const bags = new WeakMap();
const pickRaw = (arr, quietMs = 0) => {
  if (!arr?.length) return null; // всё отфильтровали — сказать нечего (раньше тут был undefined)
  let bag = bags.get(arr);
  if (!bag || !bag.queue.length) {
    const queue = [...arr].sort(() => Math.random() - 0.5);
    if (bag && queue[0] === bag.last) queue.push(queue.shift());
    bag = { queue, last: bag?.last };
    bags.set(arr, bag);
  }
  // [13] из мешка берём то, что давно не звучало (в том числе из других списков);
  // quietMs — строго: всё звучало недавно → null, и самодеятельность лучше промолчит, чем повторится
  // [свежесть] из свежих — та, что звучала давнее всех (новая — раньше вчерашней), а не первая попавшаяся
  const at = (x) => saidAt.get(keyOf(x)) || 0;
  // из двух самых давних — случайно: иначе через пару недель фразы шли бы строго по расписанию
  const ok = bag.queue.map((x, j) => j).filter((j) => fresh(keyOf(bag.queue[j]), quietMs || 30 * 60000));
  ok.sort((a, b) => at(bag.queue[a]) - at(bag.queue[b]));
  // но новая (ни разу не звучавшая) — всегда раньше звучавшей: в пулах по 3–4 строки «из двух» брало бы старую при живой новой
  const two = ok.length > 1 && (at(bag.queue[ok[1]]) === 0 || at(bag.queue[ok[0]]) > 0) ? 2 : 1;
  let i = ok.length ? ok[Math.floor(Math.random() * two)] : -1;
  if (i < 0) {
    if (quietMs) return null;
    // всё звучало недавно — берём то, что звучало давнее всего (как на телефоне), а не первое в мешке
    i = bag.queue.reduce((best, x, j) => (at(x) < at(bag.queue[best]) ? j : best), 0);
  }
  bag.last = bag.queue.splice(i, 1)[0];
  markSaid(keyOf(bag.last));
  return bag.last;
};
// детский режим: заготовки без «блин/ёпт/кожаный» и без «ты меня бросил» (модель их не фильтрует — они свои)
const soft = (t, canned = true) => (cfg?.kidsMode && typeof t === 'string' ? kidsSoften(t, { canned }) : t);
const pick = (arr, quietMs = 0) => {
  const x = pickRaw(arr, quietMs);
  if (!Array.isArray(x)) return soft(x);
  const w = cfg?.kidsMode && kidsWhole(x[0]); // заменили фразу целиком — и эмоцию берём её
  return w ? [w[0], w[1], ...x.slice(2)] : [soft(x[0]), ...x.slice(1)];
};
// [13] когда что звучало (по шаблону фразы, не по подставленному тексту). [свежесть] Помним 14 дней и между запусками
// (раньше — только до перезапуска): иначе каждое утро колобок начинал с чистого листа и через три дня всё шло по кругу
const SAID_MS = 14 * 24 * 3600000;
const saidAt = new Map();
try {
  for (const [k, t] of Object.entries(JSON.parse(localStorage.getItem('buddy.said') || '{}'))) if (typeof t === 'number' && Date.now() - t < SAID_MS) saidAt.set(k, t);
} catch {
  /* нет хранилища — помним до перезапуска */
}
let saidTimer = 0;
function markSaid(key) {
  saidAt.delete(key); // порядок вставки = давность: при переполнении выкидываем самое старое
  saidAt.set(key, Date.now());
  while (saidAt.size > 600) saidAt.delete(saidAt.keys().next().value);
  if (!saidTimer) saidTimer = setTimeout(flushSaid, 5000);
}
function flushSaid() {
  clearTimeout(saidTimer);
  saidTimer = 0;
  try {
    localStorage.setItem('buddy.said', JSON.stringify(Object.fromEntries(saidAt)));
  } catch {
    /* не запомнили — не страшно */
  }
}
window.addEventListener('beforeunload', flushSaid);
window.addEventListener('pagehide', flushSaid);
const keyOf = (x) => (Array.isArray(x) ? x[0] : x);
const fresh = (key, ms) => !saidAt.has(key) || Date.now() - saidAt.get(key) > ms;
// [13] счётчики дня — для фраз вроде «третий раз за день тыкаешь»; живут до полуночи
let day = { d: '', pokes: 0, backs: 0, tricks: 0, first: 0, cb: 0 };
try {
  day = { ...day, ...JSON.parse(localStorage.getItem('buddy.day') || '{}') };
} catch {
  /* нет хранилища — считаем с нуля */
}
function dayStat(k, inc = 0) {
  const d = new Date().toDateString();
  // first — начало рабочего дня: ставится по первому вводу (presence), а не в полночь, когда ты ещё «за вчера»
  if (day.d !== d) day = { d, pokes: 0, backs: 0, tricks: 0, first: 0, cb: 0, ms: [] };
  if (typeof day[k] !== 'number') day[k] = 0; // счётчик из новой версии в старом (или испорченном) localStorage
  if (inc) {
    day[k] += inc;
    saveDay();
  }
  return day[k];
}
function saveDay() {
  try {
    localStorage.setItem('buddy.day', JSON.stringify(day));
  } catch {
    /* не страшно */
  }
}
// рабочий день начался заново: первый ввод за сутки или вернулся после ночи/долгого отсутствия
function startWorkday(force = false) {
  const was = dayStat('first'); // заодно переводит счётчики на сегодняшний день
  if (!force && was) return;
  day.first = Date.now();
  saveDay();
}
const plural = (n, one, few, many) => {
  const a = n % 10;
  const b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
};
// [16] когда ты был тут в последний раз — переживает перезапуск: «тебя три дня не было!»
let lastSeenAt = (() => {
  try {
    return Number(localStorage.getItem('buddy.seen')) || 0;
  } catch {
    return 0;
  }
})();
function markSeen() {
  try {
    localStorage.setItem('buddy.seen', String(Date.now()));
  } catch {
    /* не запомнили — не страшно */
  }
}
// сколько суток прошло по календарю
const dayStart = (t) => new Date(t).setHours(0, 0, 0, 0);
const daysApart = (then, now = Date.now()) => (then > 0 && then <= now ? Math.round((dayStart(now) - dayStart(then)) / 86400000) : 0);
const REUNION = [
  ['Тебя {days} не было! Я уж думал, ты нашёл себе другого колобка.', 'surprised'],
  ['{days}, блин! Я тут зарубки на грибе ставил.', 'love'],
  ['Опа, пропажа нашлась! Тебя {days} не было, я чуть не одичал.', 'happy'],
  ['Тебя {days} не было! Я уже начал разговаривать с деревом. Оно не отвечает, зараза.', 'smug'],
];
const REUNION_WEEKEND = [
  ['О, выходные кончились! Я тут два дня с грибом в гляделки играл. Он победил.', 'happy'],
  ['С понедельником! Я все выходные тебя ждал. Ну и спал немного.', 'love'],
  ['Выходные прошли, а ты меня даже не открыл. Ладно, я тоже отдыхал.', 'smug'],
];
const REUNION_WEEK = [
  ['Неделя, блин! Я тут с грибом чуть не подружился.', 'surprised'],
  ['Целую неделю тебя не было! Я уж хотел в розыск подавать.', 'love'],
  ['Неделя без тебя! Кофе в кружке покрылся плесенью. Шучу. Наверное.', 'smug'],
];
const REUNION_LONG = [
  ['{weeks} тебя не было! Я тут мхом оброс. Буквально, посмотри.', 'surprised'],
  ['Ты где пропадал {weeks}?! Я уже забыл, как ты выглядишь. А, вот так.', 'love'],
  ['{weeks}! Дерево выросло, гриб постарел, а я всё жду. Как Хатико, только круглый.', 'sad'],
];
function reunionLine(days) {
  if (days < 2) return null;
  let pool = REUNION;
  if (days >= 14) pool = REUNION_LONG;
  else if (days >= 7) pool = REUNION_WEEK;
  else if (new Date().getDay() === 1 && days <= 3) pool = REUNION_WEEKEND;
  const [t, e] = pick(pool);
  const slots = { days: plural(days, 'день', 'дня', 'дней'), weeks: plural(Math.floor(days / 7), 'неделю', 'недели', 'недель') };
  return [t.replace(/\{(days|weeks)\}/g, (m, k) => slots[k]), e];
}
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const clock = (d) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
// [13] слоты в заготовках: имя, время, день недели, счётчики — одна строка звучит по-разному
function fill(text) {
  const d = new Date();
  const first = dayStat('first') || Date.now();
  const slots = {
    name: () => (cfg.userName ? `, ${cfg.userName}` : ''),
    time: () => clock(d),
    wd: () => WEEKDAYS[d.getDay()],
    since: () => clock(new Date(first)),
    hours: () => plural(Math.floor((Date.now() - first) / 3600000), 'час', 'часа', 'часов'),
    backs: () => plural(dayStat('backs'), 'раз', 'раза', 'раз'),
    pokes: () => plural(dayStat('pokes'), 'раз', 'раза', 'раз'),
    tricks: () => plural(dayStat('tricks'), 'трюк', 'трюка', 'трюков'),
  };
  // один проход с функцией: «$&» в имени не раскрывается, а «{time}» внутри имени не подменяется
  return text.replace(/\{(\w+)\}/g, (m, k) => (slots[k] ? slots[k]() : m));
}
// [13] дуга дня: сонный с утра, голодный перед обедом, осоловевший после, уставший к вечеру
const dayPart = (h = new Date().getHours()) =>
  h < 5 ? 'night' : h < 11 ? 'morning' : h < 13 ? 'noon' : h < 16 ? 'afternoon' : h < 19 ? 'late' : 'evening';

// журнал того, что происходило между репликами — уходит в Claude как контекст
const events = [];
const reminders = new Reminders(localStorage); // [напоминания] выше contextNotes: она перечисляет, что стоит
// [14] вопрос из памяти: since — с какого момента считать 10 минут, asked — заданный вопрос ждёт ответа
const cb = { since: Date.now(), busy: false, asked: null, nextTry: 0, wipe: 0 };
let pokesSinceChat = 0;
let lastUserMessageAt = 0;
function note(text) {
  events.push(text);
  while (events.length > 10) events.shift();
}
function contextNotes() {
  const now = new Date();
  const parts = [now.toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })]; // с годом: в новогоднюю ночь модель иначе не знает, какой год
  if (lastUserMessageAt) {
    const min = Math.round((Date.now() - lastUserMessageAt) / 60000);
    if (min >= 2) parts.push(min >= 120 ? `с прошлого сообщения ${Math.round(min / 60)} ч` : `с прошлого сообщения ${min} мин`);
  } else {
    parts.push('первое сообщение после запуска');
  }
  if (pokesSinceChat) parts.push(`тебя тыкнули ${pokesSinceChat} раз`);
  // [14] не в общий журнал: десяток фраз от скуки вытеснил бы его, а ответ «да, взяли!» без него непонятен
  const asked = cb.asked && Date.now() - cb.asked.at < 3 * 3600000 ? cb.asked : null;
  if (asked) parts.push(`${Math.round((Date.now() - asked.at) / 60000)} мин назад ты сам спросил по памяти: «${asked.q}» — если он отвечает, это про это`);
  // [затеи] своя затея — так же отдельно от журнала
  const offered = idea.asked && Date.now() - idea.asked.at < IDEA.holdMs ? idea.asked : null;
  if (offered) parts.push(offered.bank ? bankNote(offered) : `${Math.max(1, Math.round((Date.now() - offered.at) / 60000))} мин назад ты сам предложил затею: «${offered.t}» — если ответ про неё, подхвати и продолжи`);
  // [напоминания] что стоит — ставит приложение, но модель должна знать: не путаться и не обещать своё «напомню»
  const rn = remindNote(reminders.list());
  if (rn) parts.push(rn);
  parts.push(...squeezeSaid(events)); // [цена] свои фразы — последние три, раньше — числом
  // забираем журнал, но если запрос не дойдёт (нет сети, нет ключа) — вернём его обратно
  const consumed = { events: events.splice(0), pokes: pokesSinceChat, asked, offered, wipe: cb.wipe };
  pokesSinceChat = 0;
  cb.asked = null;
  idea.asked = null;
  lastUserMessageAt = Date.now();
  return { text: parts.join('; '), consumed };
}
function restoreNotes(ctx) {
  if (!ctx) return;
  events.unshift(...ctx.events);
  while (events.length > 10) events.shift();
  pokesSinceChat += ctx.pokes;
  if (ctx.asked && !cb.asked && ctx.wipe === cb.wipe) cb.asked = ctx.asked; // память стёрли — вопрос не воскрешаем
  if (ctx.offered && !idea.asked && ctx.wipe === cb.wipe) idea.asked = ctx.offered; // [затеи] запрос не дошёл — затею помним
}

const state = {
  visible: false,
  seq: false, // идёт сценарий появления/исчезновения
  lastInteraction: performance.now(),
  userSeenAt: performance.now(), // когда последний раз двигалась мышь — значит, ты за компом
  sleptAt: 0,
  nextMumble: 0,
  chatOpen: false,
  sleeping: false,
  peekAt: 0,
  peekClick: null,
  ignoring: true,
  pendingHide: false,
  lookingSince: 0,
};

// ---------------- облачко / статус / тосты ----------------
let bubbleTimer = 0;
function showBubble(text, { micro = false, sticky = false } = {}) {
  clearTimeout(bubbleTimer);
  els.bubble.classList.remove('thinking'); // send() вернёт точки сам, после showBubble
  els.bubbleText.textContent = text;
  els.bubbleText.scrollTop = 0;
  karaoke.cur = -1;
  karaoke.r = null;
  karaoke.top = -1;
  els.bubble.classList.toggle('micro', micro);
  els.bubble.classList.add('on');
  if (!sticky) bubbleTimer = setTimeout(hideBubble, Math.min(14000, 3500 + text.length * 70));
}
// ---- длинный ответ: облачко показывает то, что сейчас звучит ----
const karaoke = { r: null, cur: -1, top: -1 };
function renderReplyBubble(r) {
  clearTimeout(bubbleTimer);
  els.bubble.classList.remove('thinking', 'micro');
  els.bubble.classList.add('on');
  const t = els.bubbleText;
  const tail = cleanBubble(r.sent);
  // готовые предложения не перерисовываем — только дописываем; хвост (ещё не досказанное) — последний span
  if (karaoke.r !== r) { t.textContent = ''; karaoke.r = r; karaoke.cur = -1; karaoke.top = -1; t.scrollTop = 0; }
  t.querySelector('.tail')?.remove();
  for (let i = t.children.length; i < r.segs.length; i++) {
    const sp = document.createElement('span');
    sp.className = 'seg';
    sp.textContent = (i ? ' ' : '') + r.segs[i];
    t.appendChild(sp);
  }
  if (tail) {
    const sp = document.createElement('span');
    sp.className = 'seg tail';
    sp.textContent = (r.segs.length ? ' ' : '') + tail;
    t.appendChild(sp);
  }
  markSeg();
}
function markSeg() {
  [...els.bubbleText.children].forEach((sp, i) => {
    sp.classList.toggle('past', karaoke.cur >= 0 && i < karaoke.cur);
    sp.classList.toggle('now', i === karaoke.cur);
  });
}
// куда прокрутить: начало текущего предложения (или предыдущего, если влезают оба), с шагом в целую строку
function karaokeScroll(t) {
  const lh = parseFloat(getComputedStyle(t).lineHeight) || 20;
  const box = t.clientHeight;
  if (t.scrollHeight <= box + 2) { t.scrollTop = 0; t.classList.remove('clipTop', 'clipBot'); return; }
  let target;
  if (karaoke.r && karaoke.cur >= 0 && t.children[karaoke.cur]) {
    const base = t.getBoundingClientRect().top - t.scrollTop;
    const topOf = (el) => el.getClientRects()[0]?.top - base;
    const cur = t.children[karaoke.cur];
    const curTop = topOf(cur);
    const curBot = cur.getBoundingClientRect().bottom - base;
    const prev = t.children[karaoke.cur - 1];
    target = prev && curBot - topOf(prev) <= box ? topOf(prev) : curTop;
    if (curBot - target > box) target = curTop; // само предложение длиннее окна — с его начала
  } else {
    target = karaoke.r ? 0 : t.scrollHeight; // ещё не заговорил — с начала; обычная фраза — как раньше
  }
  target = Math.max(0, Math.min(t.scrollHeight - box, Math.floor(target / lh + 0.3) * lh));
  if (Math.abs(target - karaoke.top) > 1) { karaoke.top = target; t.scrollTo({ top: target, behavior: 'smooth' }); }
  t.classList.toggle('clipTop', target > 1);
  t.classList.toggle('clipBot', target + box < t.scrollHeight - 2);
}
function hideBubble() {
  els.bubble.classList.remove('on');
}
function holdBubble() {
  clearTimeout(bubbleTimer);
}

function setStatus(text) {
  els.status.textContent = text || '';
  els.status.classList.toggle('on', Boolean(text));
}

let toastTimer = 0;
function toast(text, ms = 4000) {
  els.toast.textContent = text;
  els.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('on'), ms);
}

function pop(text, cls = 'bam') {
  sfx.pop(cls === 'small' ? 1.3 : 1);
  const p = scene.faceScreen();
  const el = document.createElement('div');
  el.className = `pop ${cls}`;
  el.textContent = text;
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y - 40}px`;
  els.fx.appendChild(el);
  setTimeout(() => el.remove(), 1400);
}

function zzz() {
  const p = scene.headScreen();
  const el = document.createElement('div');
  el.className = 'zzz';
  el.textContent = pick(['z', 'Z', 'z']);
  el.style.left = `${p.x + 30}px`;
  el.style.top = `${p.y + 20}px`;
  els.fx.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

// ---------------- речь ----------------
// междометие при смене эмоции в речи: «хи-хи», «ах», «хм», «пф»…
const EMOTE = {
  laugh: () => sfx.giggle(),
  surprised: () => sfx.gasp(),
  scared: () => sfx.gasp(),
  thinking: () => sfx.hmm(),
  sad: () => sfx.aww('sad'),
  love: () => sfx.aww('love'),
  angry: () => sfx.huff(),
  embarrassed: () => sfx.eep(),
  smug: () => sfx.heh(),
  wink: () => sfx.heh(),
};
let lastVoiceEmo = '';
// наговорился — следующая бытовая мелочь будет кружка кофе, через ~4–5 с тишины
function sipAfterTalk() {
  // не после каждого длинного ответа подряд — раз в 2 минуты, иначе приедается
  if (performance.now() - (sipAfterTalk.at ?? -1e9) < 120000) return;
  sipAfterTalk.at = performance.now();
  scene.idleBag = ['mug', ...scene.idleBag.filter((x) => x !== 'mug')];
  scene.nextIdleAct = Math.min(scene.nextIdleAct, scene.time + 2);
}
let lastEmoteAt = 0;
// мгновенный отклик: «хм» сразу после вопроса, а не 2–4 с тишины до первого слова.
// Не каждый раз (приестся) и не чаще раза в 15 с; первое «[thinking]» потом второй раз не хмыкнет
let ackAt = -1e9;
function ackSound(withScreen = false) {
  const now = performance.now();
  if (cfg.muted || voice.active || now - ackAt < 15000 || Math.random() > 0.7) return;
  if (withScreen) sfx.blip();
  else sfx.hmm();
  ackAt = now;
  lastEmoteAt = now;
  lastVoiceEmo = 'thinking'; // ответ начнётся с [thinking] через 3+ с — второй «хм» подряд не нужен
}
// сразу ловит настроение реплики: «не сдал» — грустнеет, «ура» — радуется, ещё до ответа (тот поддержит тем же лицом).
// Иначе — сбросить эмоцию прошлого ответа (держится 6 с), чтобы она не прятала «думаю», и, может, хмыкнуть
function reactToMood(text, withScreen) {
  const mood = text && state.visible ? moodOf(text) : '';
  // ответил на его затею — сразу рад (дело) или удивлён-заинтересован (загадка); верно ли — решит Claude
  const ia = idea.asked;
  if (!mood && text && ia && Date.now() - ia.at < 5 * 60000) {
    scene.setEmotion(ia.task ? 'happy' : 'surprised', 1.2);
    emoFx(ia.task ? 'love' : 'surprised');
    sfx.blip();
    lastEmoteAt = performance.now();
    return;
  }
  if (!mood) {
    scene.setEmotion('neutral');
    return ackSound(withScreen);
  }
  scene.setEmotion(mood, 1.2);
  emoFx(mood); // наклейка с «поп» — сама мгновенный отклик, «хм» поверх не нужен
  lastVoiceEmo = mood; // ответ начнётся с того же [sad] — второго «ах» подряд не будет
  lastEmoteAt = performance.now();
}
voice.onSentenceStart = (item) => {
  explainerOnSentence(item);
  if (item.r && item.r === karaoke.r) {
    karaoke.cur = item.seg;
    markSeg();
  }
  if (item.emotion) {
    scene.setEmotion(item.emotion, 6);
    emoFx(item.emotion);
    const now = performance.now();
    if (!item.micro && item.emotion !== lastVoiceEmo && !cfg.muted && now - lastEmoteAt > 2500 && Math.random() < 0.7) {
      EMOTE[item.emotion]?.();
      lastEmoteAt = now;
    }
    lastVoiceEmo = item.emotion;
  }
};
voice.onNoVoice = () => {
  toast('Нет русского голоса — пока говорю «бла-бла». Добавь: Параметры → Время и язык → Язык → Русский → Речь, потом перезапусти меня.', 9000);
};
voice.onIdle = () => {
  // «Смотри!» договорил, а окошко ещё рисуется (5–15 с JSON) — задумчиво «рисует», а не сидит истуканом.
  // Снимут первый текст второго круга или само окошко (они уже ставят thinking:false)
  if (els.status.textContent.startsWith('рисую') && reply && !reply.done) scene.setActivity({ thinking: true });
  if (karaoke.r && karaoke.r.done && karaoke.r === reply) {
    clearTimeout(bubbleTimer);
    const last = karaoke.r.segs.at(-1) || '';
    bubbleTimer = setTimeout(hideBubble, Math.min(6000, 2200 + last.length * 30));
    replyEnded(karaoke.r);
  }
  if (state.pendingHide) {
    state.pendingHide = false;
    // прощание относится к этому ответу: если за время трюка пришёл новый — не прячемся посреди него
    const forId = reply?.id;
    const stillThat = () => (reply?.id ?? 0) === (forId ?? 0) && (!reply || reply.done) && !voice.active;
    setTimeout(() => whenFree(() => stillThat() && hide()), 300);
  }
};

const UNMUTED = ['О, меня снова слышно!', 'Звук вернулся — и я с ним.', 'Ау! Слышишь? Отлично.'];
// at — окно «ещё!» (обновляется на ответах про загадку); asked — когда загадал (30 мин без затей-загадок); turns — реплик с её произнесения
// offerAt — когда он сам сказал «хочешь загадку?» (say ставит и обнуляет: важно, чтобы это была его ПОСЛЕДНЯЯ реплика)
// factAt — то же для «хочешь, расскажу удивительное?» (factSpace — «…про космос?»)
const bank = { at: 0, key: 0, asked: 0, turns: 0, offerAt: 0, factAt: 0, factSpace: false }; // выше say(): say() его трогает
let nyBangAt = -1e9; // [НГ] последний салют (nyBang) — выше say(): say() его трогает
let nyCheerAt = -1e9; // [фикс] когда сам сказал «С Новым годом!» 1 января (приветствие, полночь, часы, модель)
let ownSaidAt = 0; // когда он сам сказал что-то не по загадке (болтовня, тычок) — «не знаю» после этого может быть про то
function say(text, emotion = 'happy', opts = {}) {
  if (!opts.noNote) ownSaidAt = Date.now();
  nyBang(text);
  // raw — текст не из заготовок (вопрос из памяти, ошибка): целиком не подменяем, только «блин» и маска
  const w = cfg?.kidsMode && !opts.raw && kidsWhole(text);
  if (w) [text, emotion] = [w[0], emotion && w[1]];
  text = soft(text, !opts.raw);
  bank.offerAt = cfg?.kidsMode && RIDDLE_OFFER.test(text) ? Date.now() : 0; // «хочешь загадку?» — «да» в ответ значит загадку; сказал другое — уже нет
  const fo = cfg?.kidsMode && text.match(FACT_OFFER); // «хочешь, расскажу удивительное?» — «да» в ответ значит факт; сказал другое — уже нет
  bank.factAt = fo ? Date.now() : 0;
  bank.factSpace = Boolean(fo?.[1]);
  if (!opts.noNote) note(`ты сам сказал: «${text.slice(0, 120)}»`);
  if (emotion) {
    scene.setEmotion(emotion, 5);
    emoFx(emotion);
  }
  showBubble(text, opts);
  if (opts.parts) {
    // голос по кускам (зачин + загадка): всю фразу в голос не отдаём — иначе лишний запрос нейроголоса, который уже не прозвучит
    voice.stop();
    for (const p of opts.parts) voice.enqueue({ words: opts.words, ...p });
    return Promise.resolve();
  }
  return voice.say(text, { emotion, ...opts });
}

// ---------------- появление / прятки ----------------
async function appear({ kuku = true, greet: hello = true } = {}) {
  if (state.visible || state.seq) return;
  scene.revive();
  state.seq = true;
  state.pendingHide = false;
  // «Ку-ку! Ты где?» — тому, кто только что сам его позвал, глупо. Только на старте и после долгих пряток
  const awayMs = state.hiddenAt ? Date.now() - state.hiddenAt : Infinity;
  if (awayMs < 20 * 60000) kuku = false;
  try {
    if (scene.mode !== 'peeking') {
      await scene.descend();
    }
    if (kuku) {
      scene.setEmotion('happy', 4);
      showBubble('Ку-ку! Ты где?', { micro: true });
      await Promise.race([voice.say('Ку-ку! Ты где?', { micro: true }), sleep(2500)]);
      await sleep(250);
    }
    hideBubble();
    scene.setEmotion('surprised', 1.2);
    const island = scene.showIsland();
    await sleep(120);
    const dropping = scene.drop();
    await sleep(330);
    pop('БАМ!');
    await dropping;
    await island;
    state.visible = true;
    scene.waveHello(1.8);
    // позвали делом (вопрос, чат, микрофон) — не здороваемся поверх; и если пока падали уже что-то спросили
    if (hello && (!reply || reply.done) && !mic.recording) greet(awayMs);
  } finally {
    state.seq = false;
    touch();
  }
}

const GREETINGS = [
  'Я тут{name}! Чем займёмся?',
  'Вот и я{name}! Скучал?',
  'Тадам! Снова на посту{name}.',
  'Опа, я тут{name}. Что у нас на экране интересного?',
  'Привет{name}! Гриб нагрет, кофе остыл, я готов.',
  'О, снова ты{name}! Ну рассказывай.',
];
const GREET_EMOS = ['happy', 'wink', 'love'];
// спрятали на минутку и тут же позвали — без церемоний
const QUICK_BACK = ['Я тут!', 'Снова здесь!', 'Опа, я вернулся.', 'Уже соскучился?', 'Ага, я тут.'];
const JET_EXIT_POPS = ['вжух!', 'улетаю!', 'пока-пока!'];
const PEEK_CALLS = ['ку-ку… ты где?', 'ку-ку! есть кто живой?', 'тук-тук… я только гляну…', 'ку-ку… не занят?'];
const PEEK_SULKS = ['ну и ладно…', 'пф, не очень-то и хотелось', 'ладно, попозже загляну', 'эх, работаешь… не мешаю'];
// [вина] детям — без обиды: не заметили, и ладно, загляну потом
const PEEK_BYE = ['ладно, загляну попозже', 'ок, не мешаю — я наверху', 'пока-пока! загляну ещё'];
const FOUND_LINES = ['Нашёл меня! Ну ладно, остаюсь.', 'О, заметил! Я тут посижу, ладно?', 'Попался! В смысле, я попался.'];
const DBL_LINES = ['Двойной тык — двойная радость!', 'Ну всё, ты меня разбудил окончательно.', 'Тык-тык! Я так тоже умею.'];

function greet(awayMs = Infinity) {
  if (!cfg.has_apiKey) {
    say('Привет! Я Клод. Дай мне ключ API в настройках — и я оживу по-настоящему.', 'happy');
    return;
  }
  const gapDays = daysApart(lastSeenAt);
  lastSeenAt = 0; // встречаем один раз за запуск: дальше прятки-появления — как обычно
  if ((awayMs >= 2 * 60000 && together()) || newYear(gapDays) || reunion(gapDays)) return;
  if (awayMs < 2 * 60000) return say(pick(QUICK_BACK), pick(GREET_EMOS), { micro: true });
  // [1] утро/ночь/понедельник/пятница — не чаще раза в 3 часа, иначе «Поздновато ты» на каждый хоткей
  if (cfg.kidsMode) return say(...(kidNight() ? pick(kidNightPool()) : pick(KID_OPEN, 3 * 3600000) || pick(KID_BACK))); // ночью — «пора спать»
  const t = Math.random() < 0.6 && timeGreet();
  if (t && fresh(t[0], 3 * 3600000)) {
    markSaid(t[0]);
    return say(...t);
  }
  const name = cfg.userName ? `, ${cfg.userName}` : '';
  say(pick(GREETINGS).replace('{name}', () => name), pick(GREET_EMOS));
}
// [праздник] 1–2 января — «С Новым годом!» один раз: в первой встрече этих дней (запуск, разблокировка, вернулся к компу).
// Не виделись несколько дней — встреча всё равно праздничная, а Claude узнает, сколько; детям ночью — «пора спать», не это
function newYear(days = 0) {
  const ny = newYearLines(cfg.kidsMode);
  if (!ny || (cfg.kidsMode && kidNight()) || !fresh(ny[0][0], 5 * 24 * 3600000)) return false;
  if (performance.now() - nyCheerAt < 30 * 60000) return false; // [фикс] только что поздравил в полночь
  markSaid(ny[0][0]); // свежесть проверяли по первой строке — её и помечаем (pick пометит то, что скажет)
  if (days >= 2) note(`не виделись ${plural(days, 'день', 'дня', 'дней')}`);
  say(...pick(ny));
  setTimeout(() => scene.waveHello(2.5), 2200);
  return true;
}
// [НГ] 1–3 января: встретили Новый год вместе (в полночь он поздравлял — помнит журнал buddy.said) — один раз вспоминает об этом.
// Claude узнаёт из заметки и может тепло подхватить. Детям ночью — «пора спать», не это; сразу после полуночи — не надо
function together() {
  if ((cfg.kidsMode && kidNight()) || performance.now() - nyCheerAt < 30 * 60000 || !nyTogether((k) => saidAt.get(k))) return false;
  NEW_YEAR[cfg.kidsMode ? 'kids' : 'grown'].forEach(([t]) => markSaid(t)); // это и есть праздничная встреча — «С Новым годом!» вторым разом не нужно
  note(NY_TOGETHER_NOTE);
  say(...pick(NY_TOGETHER[cfg.kidsMode ? 'kids' : 'grown']));
  setTimeout(() => scene.waveHello(2.5), 2200);
  return true;
}
// [16] не виделись несколько дней: встреча, заметка для Claude, а через неделю — ещё и сальто на радостях
function reunion(days) {
  const re = reunionLine(days);
  if (!re) return false;
  note(`не виделись ${plural(days, 'день', 'дня', 'дней')}`);
  say(...re);
  setTimeout(() => (days >= 7 ? doTrick('backflip') : scene.waveHello(2.5)), 2200);
  return true;
}
// [1] приветствие по времени суток и дню недели (null — обычное приветствие)
function timeGreet() {
  const d = new Date();
  const h = d.getHours();
  const wd = d.getDay();
  if (h < 5) return ['Ты чего не спишь, ночная сова? Ладно, я тоже не сплю. Я ж колобок.', 'sleepy'];
  if (h < 11 && wd === 1) return ['Понедельник, утро. Держись, кожаный, я с тобой.', 'sad'];
  if (h < 11) return ['Доброе утро! Кофе уже был? Моя кружка, кстати, пустая.', 'happy'];
  if (wd === 5 && h >= 15) return ['Пятница, вечер близко! Только ничего не деплой, умоляю.', 'wink'];
  if (h >= 22) return ['Поздновато ты. Давай поболтаем, пока глаза не слиплись.', 'wink'];
  return null;
}
// [1] экран разблокировали — встречает с учётом того, сколько тебя не было и который час
const BACK_SHORT = [
  ['Вернулся! А я тут успел заскучать на целых полсекунды.', 'happy'],
  ['О, ты! Я как раз хотел тебе что-то сказать… забыл. Ну, привет!', 'embarrassed'],
  ['С возвращением! Гриб передаёт, что всё было спокойно.', 'wink'],
  ['Ага, вот ты где! Я уж думал, ты ушёл в отпуск без меня.', 'smug'],
  ['Тук-тук, кто вернулся? Ты вернулся!', 'laugh'],
  ['Ну что, продолжаем? Я разогрет.', 'happy'],
  ['О, вернулся! Я даже соскучиться не успел.', 'happy'],
  ['Ну и где ты был? Я тут с грибом болтал. Он скучный.', 'smug'],
  ['Опа, снова ты! За кофе ходил? Мне, конечно, не принёс.', 'wink'],
  ['С возвращением{name}! Я тут ничего не трогал. Почти.', 'embarrassed'],
  ['Пока тебя не было, тут ничего не случилось. Скукотища, ёпт.', 'sad'],
  ['Опа, ты! А я тут тренировал серьёзное лицо. Не вышло.', 'laugh'],
  ['Ты вернулся — значит, всё снова на своих местах.', 'love'],
  ['С возвращением! Я почти не скучал. Ладно, скучал.', 'love'],
  ['Ага, ты тут! А я как раз размялся. Мысленно.', 'happy'],
  ['О, вернулся! Ничего не горело — я бы заметил, я тут сижу.', 'happy'],
  ['Ты вернулся! Отчёт: тишина, порядок, один зевок.', 'happy'],
  ['Пока тебя не было, я охранял курсор. Он никуда не ушёл.', 'smug'],
  ['Снова в деле? Отлично, я тоже. В смысле, сижу.', 'happy'],
  ['Вернулся! Экран без тебя скучал. Я — самую малость.', 'love'],
  ['А, это ты. А я уж думал, курьер.', 'laugh'],
];
const BACK_COUNT = ['С возвращением! Уже {backs} за день уходишь — ты прям бумеранг.', 'laugh'];
const BACK_LONG = [
  ['Ну наконец-то! Я уж хотел объявление вешать: «Пропал кожаный».', 'embarrassed'],
  ['Ты где шлялся, блин? Я тут чуть мхом не порос.', 'angry'],
  ['Вернулся! А я уж думал, ты меня на калькулятор променял.', 'love'],
  ['О, вернулся! Я за это время успел подумать обо всём. Два раза.', 'thinking'],
  ['С возвращением! Ничего важного не случилось — я проверял каждые пять минут.', 'happy'],
  ['Долго тебя не было! Ну ладно, главное — вернулся. Как там снаружи?', 'love'],
];
const BACK_LUNCH = [
  ['Ну как, пообедал? Я вот кристаллик погрыз. Шучу, он невкусный.', 'happy'],
  ['С возвращением с обеда! Теперь главное — не уснуть. Мне тоже.', 'sleepy'],
  ['О, с обеда! Надеюсь, был суп, а не «перекусил на бегу».', 'happy'],
  ['Пообедал? Теперь самое сложное — убедить мозг, что обед закончился.', 'sleepy'],
  ['С возвращением! А я тут пообедал солнечным светом. Сытно и совсем без крошек.', 'wink'],
  ['Обед засчитан. Следующая остановка — чай часа в три.', 'smug'],
];
const BACK_NIGHT = [
  ['Ты чего вернулся в такое время? Иди спать, ёпт. Ладно, посижу с тобой.', 'sleepy'],
  ['Ночная смена? Ладно, я с тобой. Но кофе не предлагаю — ночью только чай.', 'sleepy'],
  ['Ого, вернулся посреди ночи. Я сделаю вид, что не спал. Ты тоже.', 'wink'],
];
function welcomeBack(min, { slept: wasAsleep = false } = {}) {
  if (!state.visible || state.seq || voice.active || (reply && !reply.done)) return false;
  const h = new Date().getHours();
  const slept = state.sleeping || wasAsleep;
  wake();
  touch();
  const gone = min >= 36 * 60 ? daysApart(Date.now() - min * 60000) : 0;
  if (newYear(gone) || (gone && reunion(gone))) return true; // [16] экран был заблокирован несколько дней; 1–2 января — сперва праздник
  let pool = min >= 45 ? BACK_LONG : BACK_SHORT;
  if (h >= 12 && h < 15 && min >= 20) pool = BACK_LUNCH;
  else if ((h >= 23 || h < 5) && min >= 10) pool = BACK_NIGHT;
  // утром после ночи — «доброе утро» (и помечаем: хоткей через полчаса не повторит его)
  const tg = min >= 240 && timeGreet();
  const useTg = tg && fresh(tg[0], 3 * 3600000);
  if (useTg) markSaid(tg[0]);
  let [text, emo] = (useTg && tg) || pick(pool);
  if (pool === BACK_SHORT && dayStat('backs') >= 3 && Math.random() < 0.4 && fresh(BACK_COUNT[0], 3 * 3600000)) {
    markSaid(BACK_COUNT[0]);
    [text, emo] = BACK_COUNT;
  }
  if (cfg.kidsMode) [text, emo] = kidNight() ? pick(kidNightPool()) : pick(KID_BACK); // детям — без кофе и «скукотищи»
  text = fill(text);
  if (slept || min >= 45) doTrick('stretch');
  say(text, emo);
  return true;
}

async function hide() {
  shownGen += 1;
  if (!state.visible || state.seq) return;
  starNow(reply); // спрятался посреди ответа со [star] — звезда всё равно его
  if (reply && !reply.done) starDrop(reply);
  else if (reply?.done && !reply.ended) quizAfter(reply); // ответ пришёл, но не договорён — карточка не виснет на «слушай!»
  state.hiddenAt = Date.now();
  endWait(); // спрятался — вопрос из памяти больше не ждёт ответа
  clearTimeout(streak.deadTimer);
  scene.revive(); // на нитке вверх — не лёжа
  state.seq = true;
  state.hiding = true;
  state.pendingHide = false;
  reply = null; // поздние куски ответа, уже летевшие из main, больше не озвучиваются
  note('ты прятался');
  state.listenGen = (state.listenGen || 0) + 1; // недослушанная фраза уже никуда не уйдёт
  if (mic.recording) mic.stop();
  try {
    closeChat();
    voice.stop();
    api.abortChat();
    setStatus('');
    hideBubble();
    wake();
    scene.setActivity({ thinking: false, looking: false, listening: false });
    scene.setEmotion('wink', 2);
    // иногда улетает на джетпаке, а не по нитке — не чаще раза в минуту, чтобы не приелось
    const jet = scene.canTrick && Math.random() < 0.4 && performance.now() - (state.lastJetExit ?? -Infinity) > 60000;
    if (jet) {
      state.lastJetExit = performance.now();
      setTimeout(() => pop(pick(JET_EXIT_POPS), 'small'), 700);
      await scene.jetpackExit();
    } else {
      await scene.ascend();
    }
    await scene.hideIsland();
    state.visible = false;
    setIgnore(true); // курсор мог остаться над пустым местом — отпускаем мышь
    schedulePeek();
  } finally {
    state.seq = false;
    state.hiding = false;
  }
}

// если подглядывает сверху — любое обращение = "нашёл!", он спрыгивает
function catchPeek() {
  if (scene.mode === 'peeking' && state.peekClick) {
    state.peekClick();
    return true;
  }
  return false;
}

// пока идёт сценарий (появление, трюк) — запоминаем последнюю просьбу и выполняем после
let queuedTimer = 0;
function whenFree(fn) {
  clearInterval(queuedTimer);
  state.hideQueued = false; // прежнее отложенное дело заменено — его «спрячься» больше не ждёт
  if (!state.seq) return fn();
  queuedTimer = setInterval(() => {
    if (state.seq) return;
    clearInterval(queuedTimer);
    state.hideQueued = false;
    fn();
  }, 200);
  return undefined;
}

function ensureShown() {
  if (catchPeek() || state.hideQueued) return;
  // спрятан, прячется прямо сейчас или уползает после подглядывания — вернётся, как только освободится
  if (!state.visible || state.hiding) {
    whenFree(() => {
      if (!state.visible) appear({ kuku: false, greet: false }); // вызван делом — помашет, но не перебьёт приветствием
    });
  }
}

function toggle(forceShow = false) {
  if (catchPeek()) return;
  // «спрячься» во время появления: намерение фиксируем сразу — недослушанная фраза никуда не уйдёт,
  // а send() → ensureShown() не перетрёт отложенное скрытие
  const wantHide = !forceShow && (state.visible || (state.seq && !state.hiding));
  if (wantHide) {
    state.listenGen = (state.listenGen || 0) + 1;
    if (mic.recording) mic.stop();
  }
  const queued = state.seq; // занят — дело встанет в очередь; свободен — выполнится сразу (hide() сам поставит seq)
  whenFree(() => {
    if (state.visible && !forceShow) hide();
    else if (!state.visible) appear();
  });
  if (wantHide) shownGen += 1; // «спрячься» после «повтори» спрятанному — повтор на приземлении уже не нужен
  if (wantHide && queued) state.hideQueued = true; // ждёт в очереди; whenFree сбросит, когда выполнит или заменит
}

function schedulePeek() {
  state.peekAt = performance.now() + (6 + Math.random() * 9) * 60000;
}

async function peek() {
  if (state.visible || state.seq || !cfg.peekWhileHidden || focusOn(reminders.items)) return;
  scene.revive();
  state.seq = true;
  let clicked = false;
  try {
    await scene.peekDown();
    const kuku = pick(PEEK_CALLS);
    showBubble(kuku, { micro: true });
    voice.say(kuku, { micro: true });
    clicked = await new Promise((resolve) => {
      state.peekClick = () => resolve(true);
      setTimeout(() => resolve(false), 9000);
    });
    state.peekClick = null;
    if (clicked) {
      hideBubble();
      scene.setEmotion('surprised', 1);
      const isl = scene.dropFromPeek();
      await sleep(600);
      pop('БАМ!');
      await isl;
      state.visible = true;
      scene.waveHello(1.5);
      if (!reply || reply.done) say(pick(FOUND_LINES), 'laugh');
    } else {
      const sulk = pick(cfg.kidsMode ? PEEK_BYE : PEEK_SULKS);
      showBubble(sulk, { micro: true });
      voice.say(sulk, { micro: true });
      scene.setEmotion(cfg.kidsMode ? 'wink' : 'sad', 2);
      await sleep(900);
      hideBubble();
      await scene.peekUp();
      schedulePeek();
    }
  } finally {
    state.seq = false;
    state.peekClick = null;
  }
}

// ---------------- сон ----------------
function touch() {
  state.lastInteraction = performance.now();
  if (state.sleeping) wake(true);
}
const WAKE_BACK = [
  ['О, вернулся! Я не спал, я… медитировал.', 'embarrassed'],
  ['А? Что? Я тут! Просто глаза отдыхали.', 'surprised'],
  ['Ох, задремал. Ты где пропадал?', 'sleepy'],
  ['Пришёл! А я уж думал, ты меня бросил.', 'love'],
  ['Ой, ты тут! А я, кажется, на секундочку моргнул. Минут на десять.', 'embarrassed'],
  ['Проснулся! Мне снилось, что я квадратный. Жуть.', 'scared'],
  ['О, привет! Я не спал, я экономил батарейку.', 'wink'],
];
const WAKE_POKE = [
  ['М-м… ещё пять минуточек…', 'sleepy'],
  ['Ай! Я не сплю! Почти.', 'surprised'],
  ['Кто здесь?! А, это ты. Фух.', 'scared'],
];
const MUMBLES = ['м-м… ещё пять минуточек…', 'хр-р… джетпак… выше…', 'мням… кофе…', 'не трогай мой гриб… хр-р', 'z-z… компилируется…'];

function wake(react = false) {
  if (!state.sleeping) return;
  const sleptMin = (performance.now() - state.sleptAt) / 60000;
  state.sleeping = false;
  scene.setActivity({ sleeping: false });
  if (sleptMin >= 1) note(`ты проспал ${Math.round(sleptMin)} мин`);
  if (react) {
    scene.setEmotion('surprised', 1.2);
    pop('!', 'small');
  }
  return sleptMin;
}
let zTimer = 0;
setInterval(() => {
  if (!state.visible || state.seq) return;
  const now = performance.now();
  // засыпаем, только когда тебя нет: ни кликов, ни движения мыши
  const awayMin = (now - Math.max(state.lastInteraction, state.userSeenAt)) / 60000;
  // пустая панель чата, к которой давно не прикасались, сама уезжает — иначе бадди "замирает"
  // ждёт ответ на затею или загадку — панель не убираем, пока ребёнок думает
  if (state.chatOpen && !els.input.value.trim() && now - state.lastInteraction > 25000 && !voice.active && !mic.recording && (!reply || reply.done) && !(cbWait.on && cbWait.idea)) {
    closeChat();
  }
  const busy = voice.active || scene.activity.thinking || scene.activity.listening || state.chatOpen || cbWait.on;
  if (!state.sleeping && cfg.sleepAfterMin > 0 && awayMin > cfg.sleepAfterMin && !busy && !nyClock()) { // [фикс] в 23:59–0:10 не засыпаем
    state.sleeping = true;
    state.sleptAt = now;
    state.mumbles = 0;
    state.nextMumble = now + (5 + Math.random() * 3) * 60000;
    scene.setActivity({ sleeping: true });
  }
  if (!state.sleeping) return;
  if (now - zTimer > 1300) {
    zTimer = now;
    zzz();
  }
  if (now > state.nextMumble) {
    state.nextMumble = now + (5 + Math.random() * 3) * 60000;
    const m = pick(MUMBLES);
    showBubble(m, { micro: true });
    // вслух — только первые пару раз за сон, дальше молча в облачке (ночью никого не будим)
    state.mumbles = (state.mumbles || 0) + 1;
    if (state.mumbles <= 2 && !state.away) voice.say(m, { micro: true });
  }
  // долго спал — один раз за твоё отсутствие сам просыпается и потягивается (тихо)
  if (!state.away && !state.selfWoke && (now - state.sleptAt) / 60000 > 20 && Math.random() < 0.0005) {
    state.selfWoke = true;
    wake();
    doTrick('stretch');
    const line = 'Ох, хорошо поспал… Ты всё ещё где-то там?';
    showBubble(line, { micro: true });
    voice.say(line, { micro: true });
  }
}, 400);

setInterval(() => {
  if (state.away) return; // экран заблокирован — никаких "ку-ку" в пустую комнату
  if (!state.visible && !state.seq && state.peekAt && performance.now() > state.peekAt && Date.now() - pres.lastTyping > 60000) {
    state.peekAt = 0;
    peek();
  }
}, 5000);

// ---------------- трюки и самодеятельность ----------------
// одна нотка — когда мурлычет себе под нос
function noteOnce() {
  const p = scene.headScreen();
  const el = document.createElement('div');
  el.className = 'note';
  el.textContent = pick(NOTE_GLYPHS);
  el.style.left = `${p.x + 30}px`;
  el.style.top = `${p.y + 30}px`;
  els.fx.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}
const NOTE_GLYPHS = ['♪', '♫', '♬'];

function notes() {
  for (let i = 0; i < 3; i += 1) {
    setTimeout(() => {
      const p = scene.headScreen();
      const el = document.createElement('div');
      el.className = 'note';
      sfx.blip();
      el.textContent = pick(NOTE_GLYPHS);
      el.style.left = `${p.x + (Math.random() - 0.5) * 120}px`;
      el.style.top = `${p.y + 30}px`;
      els.fx.appendChild(el);
      setTimeout(() => el.remove(), 2200);
    }, i * 450);
  }
}

async function doTrick(name) {
  if (!state.visible || state.seq) return;
  if (name === 'wave') {
    scene.waveHello(2);
    return;
  }
  if (!scene.canTrick) return;
  wake();
  state.seq = true;
  if (name !== 'stretch') dayStat('tricks', 1);
  try {
    if (name === 'jetpack') {
      setTimeout(() => pop('ВЖУХ!', 'small'), 900);
      await scene.jetpackFlight();
      pop('БАМ!');
    } else if (name === 'backflip') {
      await scene.backflip();
      pop('та-дам!', 'small');
    } else if (name === 'dance') {
      const t = setInterval(notes, 1400);
      notes();
      try {
        await scene.dance(4.5);
      } finally {
        clearInterval(t);
      }
    } else if (name === 'stretch') {
      await scene.stretch();
    }
  } finally {
    state.seq = false;
  }
}

// [13] трюки: реплик больше, по дуге дня — разные трюки, часть трюков молча, иногда комбо
const FREE_WILL = {
  jetpack: ['laugh', [
    'Пойду проветрюсь!',
    'Тест-драйв джетпака, не пугайся!',
    'Уиии, я лечу-у-у!',
    'Кружок над рабочим столом — и обратно. Никому не говори.',
    'Топливо есть, мозгов нет — летим!',
    'Диспетчер, это колобок, прошу взлёт. Сам себе разрешаю.',
    'Взлёт по расписанию! Расписание я придумал только что.',
    'Полетаю, пока ты думаешь. Думай подольше!',
    'Внимание, низко летящий колобок!',
    'Пристегнулся? Летим до облака и обратно!',
    'Проверка связи с облаками! Облака, приём!',
    'Джетпак заправлен вареньем. Шучу. Наверное.',
    'Лечу низко, шучу высоко!',
    'Круг почёта! Аплодисменты можно.',
    'Кто первый до облака? А, я один. Тогда я!',
    'Небольшой облёт острова. Всё спокойно, гриб на месте.',
    'Полёт нормальный! Ну, для колобка.',
    'Короткий рейс: остров — облако — остров. Без багажа.',
    'Иду на второй круг. Первый был тренировочный.',
    'Высота — три колобка. Личный рекорд!',
    'Экипаж: я. Пассажиры: тоже я. Все на месте.',
    'Проверяю, не уплыл ли остров. Не уплыл, молодец.',
  ]],
  dance: ['happy', [
    'Ла-ла-ла, никто не смотрит — танцую!',
    'Музыка в голове заиграла.',
    'Это не танец, это зарядка с ритмом.',
    'Под шум твоего кулера, кстати, вполне танцуется.',
    'Гриб, держи ритм!',
    'Танцую, пока никто не видит. Ты не считаешься.',
    'Раз-два-три, раз-два-три… Вальс колобков!',
    'Ритм есть, ног нет — справляюсь!',
    'Если не станцую сейчас — лопну от бодрости.',
    'Танец маленького колобка. Премьера!',
    'Новое движение: «колобок-волна». Сам придумал.',
    'Музыки нет, но я её слышу. Это талант.',
    'Гриб — лучшая сцена в мире. Мягкая и в горошек.',
    'Два шага влево, два вправо — и я уже чемпион.',
    'Долго сидишь — потанцуй. Это закон колобков.',
    'Шаг вперёд, шаг назад — уже хореография.',
    'Это современный танец. Если непонятно — значит, получилось.',
    'Пляшу под внутренний плейлист. Сегодня там бодрое.',
    'Танцпол — один гриб, публика — ты. Аншлаг!',
    'Ритм ловлю, ритм ловлю… поймал!',
    'Без танцев я быстро становлюсь квадратным. А мне нельзя.',
  ]],
  backflip: ['smug', [
    'Смотри, что умею!',
    'Сальто для разминки!',
    'Сальто номер… а, я сбился со счёта.',
    'Гравитация, лови! Не поймала.',
    'Хоп! Приземление на пятёрку.',
    'Это я разминаю мозг. Через голову.',
    'Оценка жюри? Только честно. Десять, я знаю.',
    'Спорим, ты так не можешь? Ну, на стуле — точно.',
    'Сальто! Потому что могу, ёпт.',
    'Сальто с прогибом! Ну, с каким смог.',
    'Тройное сальто! Ладно, одинарное. Но очень уверенное.',
    'Крутанулся — и мир на секунду вверх ногами. Красота!',
    'Приземлился точно на гриб. Гриб, спасибо, что не уехал.',
    'Хоп! Корона на месте? На месте.',
    'Внимание, трюк! Я круглый, мне можно.',
    'Сальто! Страховка — гриб, он мягкий.',
    'Сделал сальто. Отменить нельзя, только повторить.',
    'Хоп! Физику не обманешь, но удивить можно.',
    'Оборот назад! Смотрю на вещи с другой стороны.',
    'Приземлился! Судьи совещаются. Судьи — это гриб.',
    'Сальто! Голова кругом. У меня, правда, всё — голова.',
  ]],
  stretch: ['sleepy', [
    'Ааах… засиделся я тут.',
    'Потянусь-ка.',
    'Тянусь до облака… не достал.',
    'Спина, ты где? А, у меня её нет.',
    'Потянулся — и сразу полегчало. Рекомендую.',
    'Минутка потягушек. Присоединяйся!',
    'Хрусть. Это не я, это гриб.',
    'Тянемся, тянемся… Ты тоже, кстати, можешь.',
    'Потягушки до самой короны.',
    'Тянусь, как кот на солнышке. Только круглее.',
    'Длинный-длинный зевок… ааах. Извини, это заразно.',
    'Размялся — и снова как новенький.',
    'Минутку, распрямляюсь. Был колобок — станет… тоже колобок.',
    'Потянулся к облаку — облако потянулось ко мне. Ничья.',
    'Растягиваюсь медленно, как утро выходного дня.',
    'Перезагрузка через потягушки. Работает не хуже, чем выключить и включить.',
    'Тянусь вверх, тянусь вбок… всё, теперь я овальный.',
    'Потянулся — и на секунду стал длиннее. Потом передумал.',
    'Разминка: тянемся вверх, будто там что-то интересное.',
    'Колобок, растянутый на полтора колобка. Красиво же.',
  ]],
};
// своё для времени суток — добавляется к общим репликам трюка
const FW_DAY = {
  morning: { stretch: ['Утренняя разминка. Без неё я просто шарик.', 'Потягушки! Мозг, загружайся, ну.'] },
  afternoon: { jetpack: ['После обеда — только на реактивной тяге!'], dance: ['Обед переварился — можно и сплясать!'] },
  late: { stretch: ['К вечеру всё затекло. Даже то, чего у меня нет.'] },
  evening: { stretch: ['Вечерняя растяжка. Колобкам тоже нужен фитнес.'] },
  night: { stretch: ['Ночная зарядка, чтобы не уснуть. Ну, мне.'] },
};
// утром разминается, после обеда носится, к вечеру выдыхается
const FW_PLAN = {
  night: ['stretch', 'stretch', 'dance'],
  morning: ['stretch', 'stretch', 'dance', 'backflip', 'jetpack'],
  noon: ['jetpack', 'dance', 'backflip', 'stretch'],
  afternoon: ['jetpack', 'jetpack', 'dance', 'dance', 'backflip', 'backflip', 'stretch'],
  late: ['stretch', 'stretch', 'dance', 'backflip', 'jetpack'],
  evening: ['stretch', 'stretch', 'dance', 'backflip'],
};
const FW_PACE = { night: 2, morning: 1.3, noon: 1, afternoon: 0.8, late: 1.3, evening: 1.6 };
// [свежесть] взрослому за день — не больше TALK_CAP реплик от скуки и к трюкам. Кто весь день у экрана и не печатает, слышал бы
// их под сотню в день, и к третьему дню почти всё уже звучало (sim48: 86 % повторов). Дальше трюки молча, болтовня — завтра. Детям — как было
const TALK_CAP = 30;
const talkLeft = () => cfg.kidsMode || dayStat('talk') < TALK_CAP;
const fwLines = new Map(); // одни и те же массивы — чтобы у мешка была память
function freeWillLines(name, part) {
  const k = `${name}:${part}`;
  if (!fwLines.has(k)) fwLines.set(k, [...FREE_WILL[name][1], ...(FW_DAY[part]?.[name] || [])]);
  return fwLines.get(k);
}
state.nextFreeWill = performance.now() + 90000;
setInterval(() => {
  if (state.away || !cfg.freeWill || !state.visible || state.seq || state.sleeping || state.chatOpen || focusOn(reminders.items) || nyClock()) return; // идёт помидор — сидит тихо; [НГ] полночь — тоже
  if (cbWait.on || explainer.open) return; // ждёт ответа на свой вопрос / ты смотришь сценку — не кривляемся
  if (voice.active || scene.activity.thinking || scene.activity.listening || mic.recording) return;
  const now = performance.now();
  if (now - state.lastInteraction < 45000 || now < state.nextFreeWill) return;
  if (Date.now() - pres.lastTyping < 60000) return; // ты в потоке — не кривляемся под руку
  const part = dayPart();
  state.nextFreeWill = now + (2 + Math.random() * 4) * 60000 * FW_PACE[part];
  const name = pick(FW_PLAN[part]);
  // реплика — не к каждому трюку, и не та, что была за последние 2 часа: молча тоже смешно
  const line = talkLeft() && Math.random() < (cfg.kidsMode ? 0.6 : 0.45) && pick(freeWillLines(name, part), 2 * 3600000); // взрослому чаще молча: 23 реплики трюков за день — много
  if (line) {
    if (!cfg.kidsMode) dayStat('talk', 1);
    say(fill(line), FREE_WILL[name][0]);
  }
  (async () => {
    await doTrick(name);
    // изредка комбо: прилетел — и сразу сальто
    if (name !== 'stretch' && name !== 'backflip' && Math.random() < 0.15 && !voice.active && state.visible) {
      await sleep(300);
      if (!state.seq && !state.chatOpen && !(reply && !reply.done)) {
        pop(pick(COMBO_POPS), 'small');
        await doTrick('backflip');
      }
    }
  })();
}, 5000);
const COMBO_POPS = ['и ещё!', 'комбо!', 'бонус!'];

// ---------------- чат с Claude ----------------
let reqId = 0;
let reply = null;

function newReply() {
  shownGen += 1;
  bank.offerAt = 0; // ответила модель — «да» дальше про её слова, а не про «хочешь загадку?»
  bank.factAt = 0;
  state.pendingHide = false; // прощание из прошлого ответа не должно сработать на новом
  lastVoiceEmo = '';
  reply = { id: ++reqId, raw: '', pos: 0, shown: '', sent: '', segs: [], emotion: 'neutral', gotText: false, done: false };
  return reply;
}

// [факт] свежий (за 2 ч не звучал) проверенный факт из болтовни; нет — null, и «да» уйдёт модели
function pickFact(space) {
  return pick(kidFacts(space), 2 * 3600000); // [49] и на двух фактах «про космос» мешок помнит, что сказал
}

function send(text, withScreen = false) {
  text = (text || '').trim();
  if (!text && !withScreen) return;
  hintInput(''); // ответил (голосом, кликом, словами) — подсказка затеи больше не нужна
  const blocked = cfg.kidsMode && text ? kidsInput(text) : null;
  if (blocked) return kidsBlocked(text, blocked);
  if (text && !withScreen && remindLocal(text)) return; // [напоминания] «напомни через 20 минут…», «таймер», «помидор» — сами, без модели
  if (text && !withScreen && quickLocal(text)) return; // [быстро] «который час», «какое число», «подбрось монетку» — сами, без модели
  // «ещё!», пока он хвалит за отгадку: звезда за ту загадку — уже его, и «ещё» — про новую (повторный starNow ниже — пустой)
  starNow(reply);
  if (cfg.kidsMode && text && !withScreen && STARS_ASK.test(text.trim())) {
    // «сколько у меня звёздочек?» — число знаем мы, модель бы его выдумала
    endWait();
    touch();
    hushReply();
    els.input.value = '';
    logChat('you', text);
    const [l, e] = starsLine(Number(localStorage.getItem('buddy.stars')) || 0, nightKind());
    whenShown(() => {
      say(l, e, { noNote: true, words: true });
      if (piggyN > 0) showPiggy(true);
    });
    return;
  }
  // «повтори» — загадку из запаса скажем ещё раз сами: облачко с ней давно погасло, а попытка не тратится
  // загадка из запаса ещё не отгадана: до первого ответа она в idea.asked, после — в талоне (star)
  const bankT = cfg.kidsMode && text && !withScreen ? riddleAgain(text, idea.asked, star, bank) : '';
  if (bankT) {
    endWait();
    touch();
    hushReply();
    bank.at = Date.now(); // окно «ещё/повтори» — с этой минуты
    bank.turns = 0;
    if (star.key === bank.key) star.last = Date.now(); // и талон не истечёт, пока он думает заново
    else refreshAsked(); // талона ещё нет (до первого ответа) — окно в 5 мин начнём с повтора
    els.input.value = '';
    logChat('you', text);
    const body = bankT.replace(/^Загадка[:!]\s*(\S)/u, (_, c) => c.toUpperCase());
    const emo = RIDDLES.find((x) => x[0] === bankT)?.[1] || 'thinking';
    whenShown(() => {
      if (idea.asked?.bank) idea.asked.saidAt = Date.now(); // повтор — как заново загадал: его тычок до этого уже не «вопрос после загадки»
      say(`Повторяю! ${body}`, 'happy', { noNote: true, words: true, parts: [{ text: 'Повторяю!', emotion: 'happy' }, { text: body, emotion: emo }] });
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(hideBubble, 30000);
    });
    waitAnswer({ shrug: RIDDLE_WAIT, ms: RIDDLE.waitMs });
    cbWait.idea = true;
    return;
  }
  // «подскажи» к загадке из запаса — первую подсказку скажем сами (слово-пример и число букв), без модели. Это попытка, как у модели:
  // до первого ответа талона ещё нет — заводим (starGate), после — +1 к попыткам; окно талона и «ещё» — с этой минуты
  // подсказка ждёт, пока он вылезет: её отменили (shownGen) или так и не вылез — больше не ждёт
  if (bank.hintPending && (bank.hintGen !== shownGen || Date.now() - bank.hintT > 26000)) bank.hintPending = 0;
  if (cfg.kidsMode && text && bank.hintPending === bank.key && RIDDLE_HINT.test(text.trim())) {
    els.input.value = ''; // «подскажи!» второй раз, пока первая летит, — она и прозвучит
    logChat('you', text);
    return;
  }
  if (idea.asked?.bank && ownSaidAt > Math.max(idea.asked.saidAt || 0, idea.asked.at)) bank.turns = Math.max(bank.turns, 2); // после загадки он спрашивал о своём
  const hintT = cfg.kidsMode && text && !withScreen ? riddleHint(text, idea.asked, star, bank) : '';
  if (hintT) {
    endWait();
    touch();
    hushReply();
    els.input.value = '';
    logChat('you', text);
    Object.assign(bank, { hintPending: bank.key, hintGen: shownGen, hintT: Date.now() }); // второе «подскажи», пока эта летит, — не вторая такая же
    const pendKey = bank.key;
    whenShown(() => {
      if (bank.hintPending === pendKey) bank.hintPending = 0;
      if (bank.hinted === bank.key) return;
      // попытка и «ты сам подсказал» — когда подсказка правда прозвучала (отложенную могли отменить «спрячься» или ответ)
      bank.hinted = bank.key;
      bank.at = Date.now();
      bank.turns = 0;
      if (idea.asked) {
        refreshAsked(); // подсказка на 5-й минуте — талон всё равно заведётся, считая с неё
        starGate(star, idea.asked, true);
      } else Object.assign(star, { last: Date.now(), tries: star.tries + 1 });
      note(`ты сам подсказал к загадке: «${hintT}» — попросит ещё, подскажи по-другому: по смыслу, без названий букв`);
      if (idea.asked?.bank) idea.asked.saidAt = Date.now();
      say(hintT, 'wink', { noNote: true, words: true });
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(hideBubble, 30000);
    });
    waitAnswer({ shrug: RIDDLE_WAIT, ms: RIDDLE.waitMs });
    cbWait.idea = true;
    return;
  }
  // [факт] «да» на его же «хочешь, расскажу удивительное?» — проверенный факт из болтовни, без модели (0 ₽, 0 мс).
  // Свежего (за 2 ч не звучал) нет, ночь, открыто окошко — «да» уходит модели, как раньше
  const fact = cfg.kidsMode && text && !withScreen && !kidNight() && !explainer.open && factWant(text, bank.factAt) && pickFact(bank.factSpace);
  if (fact) {
    endWait();
    touch();
    hushReply();
    bank.factAt = 0;
    els.input.value = '';
    logChat('you', text);
    whenShown(() => say(fact[0], fact[1], { words: true }));
    return;
  }
  if (cfg.has_apiKey && cfg.kidsMode && text && !withScreen && !kidNight() && !explainer.open && riddleWant(text, bank.at, Boolean(idea.asked?.bank) || (star.key === bank.key && !star.given), Date.now(), bank.offerAt)) {
    if (askRiddle(text)) return;
    const capped = dayStat('rstars') >= RIDDLE.dayStars;
    note(riddleNote(capped, dayStat('rstars'), capped && dayStat('rcap') > 0)); // потолок или всё отгадано — загадает модель, без талона
    if (capped) dayStat('rcap', 1);
  }
  endWait();
  // «мёртвый» не отвечает лёжа: любое общее дело сбрасывает серию тычков
  clearTimeout(streak.deadTimer);
  streak.n = 0;
  scene.revive();
  touch();
  ensureShown();
  voice.stop();
  // предыдущий ответ ещё шёл и будет брошен — его контекст («ты сам спросил…», события) вернём в следующий запрос
  if (reply && !reply.done && reply.ctx) restoreNotes(reply.ctx.consumed);
  starNow(reply); // перебил ответ с [star], пока тот договаривал, — звезда всё равно его
  if (reply && !reply.done) starDrop(reply);
  const r = newReply();
  els.input.value = '';
  if (text) {
    showYou(cfg.kidsMode ? kidsMask(text).text : text);
    logChat('you', text);
  } else if (withScreen) logChat('you', 'посмотри на экран');
  scene.setActivity({ thinking: true, looking: false });
  setStatus(withScreen ? 'смотрю в экран…' : 'думаю…');
  showBubble('…', { sticky: true });
  els.bubble.classList.add('thinking');
  reactToMood(text, withScreen);
  if (scene.mode === 'sitting') scene.nodT = scene.time; // кивнул: «принял»
  r.ctx = contextNotes();
  r.canStar = text && starGate(star, r.ctx.consumed.offered, cfg.kidsMode);
  r.starKey = star.key;
  bank.turns += 1;
  if (bank.at) bank.at = r.canStar && star.key === bank.key ? Date.now() : 0; // ответ про загадку — окно «ещё» с этой минуты; ушёл от неё — «ещё» дальше не наше
  quizAnswer(r);
  api.chat(r.id, text, withScreen, r.canStar ? `${starNote(star)}; ${r.ctx.text}` : r.ctx.text); // талон — в начало: brain.js режет заметку на 1200 символах
}

// детский режим: фильтр не пропустил запрос — в Claude он не уходит, бадди отвечает сам
const KIDS_TOPIC = { help: 'ребёнку плохо или его обижают', adult: 'взрослая тема', drugs: 'наркотики', harm: 'как навредить', swear: 'грубые слова', phone: 'номер телефона', secret: 'просьба о фото, адресе, встрече или секрете от взрослых', lonely: 'ребёнку одиноко' };
function kidsBlocked(text, b) {
  shownGen += 1;
  state.pendingHide = false; // прощание из перебитого ответа не срабатывает после заготовки
  endWait();
  clearTimeout(streak.deadTimer);
  streak.n = 0;
  scene.revive();
  touch();
  ensureShown();
  voice.stop();
  starNow(reply);
  if (reply && !reply.done) starDrop(reply);
  else if (reply?.done && !reply.ended) quizAfter(reply); // ответ пришёл, но не договорён — карточка не виснет на «слушай!»
  if (reply && !reply.done) {
    if (reply.ctx) restoreNotes(reply.ctx.consumed);
    api.abortChat(); // ответ, которого ребёнок не увидит, в историю и память не пускаем
  }
  reply = null; // идущий ответ бросаем: его события дальше не показываем
  els.input.value = '';
  showYou(kidsShown(text, b));
  logChat('you', kidsShown(text, b));
  scene.setActivity({ thinking: false, looking: false });
  setStatus('');
  els.bubble.classList.remove('thinking');
  say(b.reply, b.emotion, { noNote: true });
  logChat('buddy', b.reply);
  note(`детский фильтр не пропустил реплику ребёнка (${KIDS_TOPIC[b.topic] || b.topic}), ты ответил заготовкой — сам эту тему не поднимай${['help', 'secret', 'lonely'].includes(b.topic) ? ', но если он вернётся к ней — отнесись тепло и снова посоветуй рассказать взрослому' : ''}`);
}

// [загадки] «загадай загадку» — из своего запаса: без запроса и без ожидания. Дальше — как затея-загадка:
// ответ уйдёт модели с талоном, она и рассудит «верно → [star] / неверно → подсказка»
// местный ответ — когда он на месте: спрятан или ещё вылезает — облачко без колобка висело бы в пустоте
// shownGen — новое дело (ответ модели, загадка, прятки) отменяет отложенный местный ответ: «Повторяю!» не затрёт ответ про китов
let shownGen = 0;
function whenShown(fn) {
  if (state.visible && !state.seq && !voice.active) return fn();
  const gen = shownGen;
  const t0 = performance.now();
  const iv = setInterval(() => {
    if (gen !== shownGen) return clearInterval(iv);
    // «Попался!» после подглядывания — договорить; дольше 25 с не ждём
    const late = performance.now() - t0 > 25000;
    if (state.visible && !state.seq && (!voice.active || late)) {
      clearInterval(iv);
      fn();
    } else if (late) clearInterval(iv);
  }, 200);
  return undefined;
}

// загадка из запаса ещё без ответа: время задания — с последнего повтора/подсказки, ключ талона — прежний (bank.key)
function refreshAsked() {
  if (!idea.asked?.bank) return;
  idea.asked.key ||= idea.asked.at;
  idea.asked.at = Date.now();
}

// местный ответ (не модель) поверх идущего ответа: его голос, стрим и облачко — гасим, как askRiddle
function hushReply() {
  state.pendingHide = false; // «ладно, прячусь [hide]» из перебитого ответа не уносит колобка посреди «Повторяю!»
  if (state.hideQueued) {
    clearInterval(queuedTimer);
    state.hideQueued = false;
  }
  clearTimeout(streak.deadTimer); // «мёртвый» от тычков встаёт, спрятанный — вылезает
  streak.n = 0;
  scene.revive();
  ensureShown();
  voice.stop();
  if (reply && !reply.done) {
    starDrop(reply);
    if (reply.ctx) restoreNotes(reply.ctx.consumed);
    api.abortChat();
  } else if (reply?.done && !reply.ended) quizAfter(reply);
  reply = null;
  scene.setActivity({ thinking: false, looking: false });
  setStatus('');
  els.bubble.classList.remove('thinking');
}

function askRiddle(text) {
  const left = RIDDLES.filter((x) => !star.won.has(x[0]));
  if (!left.length || dayStat('rstars') >= RIDDLE.dayStars) return false;
  shownGen += 1;
  state.pendingHide = false; // «ладно, прячусь [hide]» из перебитого ответа не должно унести колобка после загадки
  if (state.hideQueued) {
    // «спрячься» ждал конца трюка, а следом попросил загадку — последнее слово за загадкой
    clearInterval(queuedTimer);
    state.hideQueued = false;
  }
  endWait();
  clearTimeout(streak.deadTimer);
  streak.n = 0;
  scene.revive();
  touch();
  ensureShown();
  voice.stop();
  starNow(reply);
  if (reply && !reply.done) starDrop(reply);
  else if (reply?.done && !reply.ended) quizAfter(reply);
  if (reply && !reply.done) {
    if (reply.ctx) restoreNotes(reply.ctx.consumed);
    api.abortChat();
  }
  reply = null;
  els.input.value = '';
  showYou(kidsMask(text).text);
  logChat('you', text);
  scene.setActivity({ thinking: false, looking: false });
  setStatus('');
  els.bubble.classList.remove('thinking');
  const it = pickRaw(left); // новый массив — мешок с нуля: берётся давнее всех по памяти о сказанном
  const [t, emo, hint] = it;
  idea.asked = { t, at: Date.now(), task: false, star: true, ans: it[3].ans, hint: '', bank: true };
  idea.offered = true;
  idea.next = performance.now() + IDEA.kidsGapMs; // своя затея следом не влезет
  bank.at = Date.now();
  bank.asked = bank.at;
  bank.turns = 0;
  bank.offerAt = 0; // загадка уже загадана: второе «да» — не новая (пока она ждёт, чтобы долетел)
  bank.key = idea.asked.at; // ключ талона этой загадки (starGate: offered.key || offered.at)
  // спрятан, спускается или его поймали на подглядывании — загадку скажем, когда долетит: appear() стёр бы облачко,
  // а «О, заметил!» перебил бы её
  const lead = pick(RIDDLE_LEAD);
  const body = t.replace(/^Загадка[:!]\s*(\S)/u, (_, c) => c.toUpperCase());
  const line = `${lead} ${body}`;
  const speak = () => {
    if (!(idea.asked?.bank && idea.asked.t === t)) return;
    idea.asked.saidAt = Date.now(); // «Попался!» или «привет» до загадки — не «его вопрос после неё»
    logChat('buddy', t); // в историю — когда сказал, а не когда собирался
    hintInput(hint);
    // голосом — двумя фразами: зачин весело, загадка своей интонацией (одной фразой «Ура, загадки!» звучало задумчиво)
    say(line, emo, { noNote: true, words: true, parts: [{ text: lead, emotion: 'happy' }, { text: body, emotion: emo }] });
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(hideBubble, 30000); // загадку видно, пока думает
  };
  if (state.visible && !state.seq) speak();
  else {
    const t0 = performance.now();
    const gen = shownGen;
    const drop = () => {
      if (!(idea.asked?.bank && idea.asked.t === t)) return;
      idea.asked = null;
      bank.at = 0;
      endWait();
      hintInput('');
    };
    const iv = setInterval(() => {
      // пока летел, случилось другое («мне одиноко», «спрячься», новый вопрос) — загадку молча снимаем
      if (gen !== shownGen) {
        clearInterval(iv);
        drop();
        return;
      }
      // «Попался!» после подглядывания — договорить, потом загадка
      if (state.visible && !state.seq && !voice.active) {
        clearInterval(iv);
        speak();
      } else if (performance.now() - t0 > 25000) {
        clearInterval(iv);
        if (state.visible && !state.seq) speak();
        else drop(); // так и не вылез — из темноты загадку не говорим: ждать ответа не на что
      }
    }, 200);
  }
  waitAnswer({ shrug: RIDDLE_WAIT, ms: RIDDLE.waitMs });
  cbWait.idea = true; // как у затеи: открытый чат ожидание не стирает
  state.nextFreeWill = Math.max(state.nextFreeWill || 0, performance.now() + 4 * 60000);
  return true;
}

function showYou(text) {
  els.you.textContent = text;
  els.you.classList.add('on');
  clearTimeout(showYou.t);
  showYou.t = setTimeout(() => els.you.classList.remove('on'), 5000);
}

function feed(r, delta) {
  r.raw += delta;
  // разбираем теги эмоций прямо в потоке
  while (r.pos < r.raw.length) {
    const i = r.raw.indexOf('[', r.pos);
    if (i < 0) {
      pushText(r, r.raw.slice(r.pos));
      r.pos = r.raw.length;
      break;
    }
    if (i > r.pos) pushText(r, r.raw.slice(r.pos, i));
    const j = r.raw.indexOf(']', i);
    if (j < 0) {
      if (r.raw.length - i < 16 && !r.done) {
        r.pos = i;
        return; // ждём продолжения тега
      }
      pushText(r, '[');
      r.pos = i + 1;
      continue;
    }
    const tag = r.raw.slice(i + 1, j).trim().toLowerCase();
    const emo = EMOTION_RE.test(tag) ? tag : EMOTION_ALIAS[tag];
    if (emo) {
      if (r.sent.trim()) flushSentence(r);
      r.emotion = emo;
      if (!voice.active) {
        scene.setEmotion(r.emotion, 6);
        emoFx(r.emotion);
      }
    } else if (ACTION_RE.test(tag)) {
      if (tag === 'hide') state.pendingHide = true;
      else if (tag === 'star') r.star = true;
      else doTrick(tag); // трюк — сразу, пока он говорит
    } else if (strayTag(r.raw.slice(i + 1, j))) {
      // ремарка вроде [shrug] / [happy, wink]: из списка берём, что знаем, остальное молча глотаем
      for (const part of tag.split(/\s*,\s*/)) {
        const e2 = EMOTION_RE.test(part) ? part : EMOTION_ALIAS[part];
        if (e2) {
          if (r.sent.trim()) flushSentence(r);
          r.emotion = e2;
          if (!voice.active) {
            scene.setEmotion(e2, 6);
            emoFx(e2);
          }
        } else if (part === 'star') r.star = true;
        else if (ACTION_RE.test(part) && part !== 'hide') doTrick(part);
      }
    } else {
      pushText(r, r.raw.slice(i, j + 1)); // незнакомое в скобках — обычный текст ([Enter], [docs])
    }
    r.pos = j + 1;
  }
}

// Ремарки, которые модель ставит в скобках вместо тегов: [shrug], [sighs], [happy, wink].
// Глотаем ТОЛЬКО их (и наши эмоции/действия) — [docs], [todo], [enter] остаются текстом.
const STAGE_WORDS = new Set(
  ('shrug shrugs sigh sighs sighing giggle giggles giggling chuckle chuckles laughs laughing grin grins grinning smile smiles smiling ' +
    'nod nods nodding gasp gasps blush blushes blushing winks cough coughs yawn yawns yawning pause beat facepalm pfft ' +
    'whisper whispers whispering clap claps clapping squeak squeaks sniff sniffs gulp gulps groan groans').split(' '),
);
function strayTag(inner) {
  const parts = inner.trim().toLowerCase().split(/\s*,\s*|\s+/);
  return parts.length <= 3 && parts.every((x) => STAGE_WORDS.has(x) || EMOTION_RE.test(x) || x in EMOTION_ALIAS || ACTION_RE.test(x));
}

// [голос] конец предложения — но не точка сокращения: «т. е.», «т.к.», «и др.», «5 тыс.» резали фразу посреди
// («…, т.» — пауза — «е. мороз»): голос спотыкался, а нейроголос платил за лишний кусок
// [фикс QA58] сокращение — только перед точкой: «5 см! Ура», «Сколько тыс? Много» — это концы фраз
const SENT_END = /^([\s\S]*?(?:[!?…]|(?<!(?<![\p{L}])(?:т|т\.\s?[екдпн]|др|напр|см|тыс|млн|млрд|руб|коп|гг))\.)[.!?…]*["»)]?)(\s+)([\s\S]*)$/iu;
function pushText(r, text) {
  if (!text) return;
  r.shown += text;
  r.sent += text;
  // режем на предложения для синтезатора
  let m;
  while ((m = r.sent.match(SENT_END))) {
    if (m[1].trim().length < 2) break;
    enqueueSentence(r, m[1]);
    r.sent = m[3];
  }
  // [задержка] первая фраза ответа длинная («Смотри, планеты круглые потому, что…») — голос молчал бы, пока она
  // допишется (0,7–0,9 с живого потока), а текст в облачке уже бежит. Кусок до первой запятой/двоеточия/тире — в голос сразу.
  // Один раз на ответ, только самый первый кусок и не при открытой объяснялке (там фразы листают шаги сценки)
  if (!r.early && !r.segs.length && !explainer.open) {
    let c = r.sent.match(/^([^.!?…]{6,80}?[,:;—–])(\s+)([\s\S]*)$/);
    // «*вздыхает, но…*», «"Привет, мир"», «(кстати, …)» — разрез внутри разорвал бы ремарку/цитату надвое
    const n = (ch) => (c ? c[1].split(ch).length - 1 : 0);
    if (n('*') % 2 || n('"') % 2 || n('«') > n('»') || n('(') > n(')')) c = null;
    if (c || /[.!?…]/.test(r.sent)) r.early = true;
    if (c) {
      enqueueSentence(r, c[1]);
      r.sent = c[3];
    }
  }
  if (r.sent.length > 240) {
    const cut = r.sent.lastIndexOf(',', 200);
    if (cut > 40) {
      enqueueSentence(r, r.sent.slice(0, cut + 1));
      r.sent = r.sent.slice(cut + 1);
    }
  }
  // karaoke.r === r: хвост мог исчезнуть (закрылась *ремарка*) — перерисуем, чтобы не висел обрывок
  if (r.segs.length || cleanBubble(r.sent) || karaoke.r === r) renderReplyBubble(r);
}

function flushSentence(r) {
  if (r.sent.trim()) enqueueSentence(r, r.sent);
  r.sent = '';
}

function enqueueSentence(r, text) {
  const b = cleanBubble(text);
  if (!b) return;
  r.segs.push(b);
  nyBang(b); // модель сказала «С Новым годом!» — салют прямо на этой фразе
  const clean = cleanSpeech(text);
  voice.enqueue({ text: clean, emotion: r.emotion, r, seg: r.segs.length - 1, at: ++enqSeq });
}

api.onChatEvent((ev) => {
  const r = reply;
  if (!r || ev.id !== r.id) return;
  switch (ev.type) {
    case 'tool_start':
    case 'tool':
      // «Смотри!» / «Ща гляну!» / «Запомню.» перед ЛЮБЫМ инструментом кончается без пробела и молчал бы
      // до второго круга (снимок, новый запрос — 1–4 с тишины) — отдаём в голос сейчас
      if (ev.type === 'tool_start') {
        if (r.pos < r.raw.length) {
          pushText(r, r.raw.slice(r.pos));
          r.pos = r.raw.length;
        }
        flushSentence(r);
      }
      // модель пишет сцену объяснялки (5–15 с JSON) — пусть будет видно, что он рисует, а не завис
      if (ev.type === 'tool_start' && ev.name === 'show_explainer') {
        if (cfg.explainers !== false) {
          setStatus('рисую…');
          if (!voice.active) scene.setActivity({ thinking: true });
        }
        r.gotText = false; // первый текст второго круга снимет «рисую…» и позу раздумья
      }
      if (ev.name === 'look_at_screen') {
        if (!scene.activity.looking) {
          state.lookingSince = performance.now();
          scene.setActivity({ looking: true, thinking: false });
          setStatus('смотрю в экран…');
          if (ev.type === 'tool') {
            setTimeout(() => pop('щёлк', 'small'), 420);
          }
        }
      }
      break;
    case 'drawing':
      // заголовок сцены уже в потоке — вслух «Рисую: круговорот воды…», пока модель дописывает сцену (5–15 с)
      if (cfg.explainers === false || !ev.title) break;
      setStatus(`рисую: ${ev.title}…`);
      voice.enqueue({ text: `Рисую: ${ev.title}…`, emotion: 'thinking', at: ++enqSeq });
      break;
    case 'explainer':
      setStatus('');
      scene.setActivity({ thinking: false }); // теперь смотрит на окошко, а не «под потолок»
      showExplainer(ev.spec);
      break;
    case 'memory':
      if (ev.kind === 'self' && !ev.duplicate) pop('урок усвоен', 'small');
      else if (ev.kind === 'user' && !ev.duplicate) pop('запомнил!', 'small');
      else if (ev.kind === 'forget') pop('забыл', 'small');
      break;
    case 'text': {
      if (!r.gotText) {
        r.gotText = true;
        const lookedFor = performance.now() - state.lookingSince;
        const release = () => {
          scene.setActivity({ thinking: false, looking: false });
          setStatus('');
        };
        if (scene.activity.looking && lookedFor < 1400) setTimeout(release, 1400 - lookedFor);
        else release();
      }
      feed(r, ev.delta);
      break;
    }
    case 'done':
      r.done = true;
      if (ev.stop === 'aborted') break; // сами отменили — облачко не трогаем
      if (ev.stop === 'refusal') {
        // отказ мог прийти посреди ответа: недосказанное не дочитываем, контекст вернём к следующей реплике
        voice.stop();
        state.pendingHide = false;
        restoreNotes(r.ctx?.consumed);
        starDrop(r);
        scene.setActivity({ thinking: false, looking: false });
        setStatus('');
        els.bubble.classList.remove('thinking');
        say('Не, вот на это я отвечать не буду. Давай что-нибудь другое?', 'embarrassed', { noNote: true });
        logChat('buddy', 'Не, вот на это я отвечать не буду. Давай что-нибудь другое?');
        note('на прошлый вопрос ответа не было (отказ) — сам не поднимай эту тему');
        break;
      }
      feed(r, '');
      if (r.pos < r.raw.length) pushText(r, r.raw.slice(r.pos));
      flushSentence(r);
      if (r.segs.length) renderReplyBubble(r);
      logChat('buddy', r.segs.join(' '));
      scene.setActivity({ thinking: false, looking: false });
      setStatus('');
      els.bubble.classList.remove('thinking');
      if (!r.segs.length) {
        // ни одного предложения (пусто или одни ремарки) — облачко сразу убираем; [star] без слов — всё равно звезда
        hideBubble();
        starNow(r);
        quizAfter(r);
      } else if (!voice.active) {
        bubbleTimer = setTimeout(hideBubble, 4000);
        replyEnded(r);
      } // иначе облачко уберёт voice.onIdle, когда договорит
      if (state.pendingHide && !voice.active) voice.onIdle();
      break;
    case 'error':
      r.done = true;
      restoreNotes(r.ctx?.consumed); // contextNotes() отдаёт { text, consumed }
      scene.setActivity({ thinking: false, looking: false });
      setStatus('');
      els.bubble.classList.remove('thinking');
      handleError(ev);
      starDrop(r); // ответ не дошёл — попытка не в счёт, карточка снова ждёт
      break;
    default:
      break;
  }
});

function handleError(ev) {
  const lines = {
    no_key: ['Мне нужен API-ключ Anthropic. Открываю настройки — вставь его, и поболтаем.', 'sad'],
    auth: ['Ключ не подходит, блин. Проверь его в настройках.', 'angry'],
    permission: ['Этому ключу не дали доступ — или Anthropic не пускает из твоей страны. Глянь настройки или включи VPN.', 'sad'],
    not_found: ['Такой модели нет. Выбери другую в настройках.', 'embarrassed'],
    rate_limit: ['Меня там душат лимитами. Попробуй через минутку.', 'sad'],
    network: ['Интернет отвалился? Я ничего не слышу оттуда.', 'scared'],
    screen: [`Не смог посмотреть на экран: ${ev.message}`, 'sad'],
    screen_off: ['Ты выключил мне доступ к экрану в настройках. Я бы и рад, но глаза завязаны.', 'smug'],
    // [фикс QA59] 529, 5xx, 400 — своими словами: сырой JSON «400 {"type":"error"…}» голос читал вслух, ребёнку — «Что-то сломалось: Ошибка API 529»
    overloaded: ['Там сейчас очередь: серверы Claude перегружены. Попробуй через минутку.', 'sad'],
    bad_request: ['Запрос не прошёл — похоже, я запутался в разговоре. Если повторится — в меню «Забыть разговор».', 'embarrassed'],
  };
  const api5xx = ev.code === 'api' && /\b5\d\d\b/.test(ev.message || '') && ['У Claude что-то сломалось на их стороне. Попробуй чуть позже.', 'sad'];
  const [text, emo] = lines[ev.code] || api5xx || ['Что-то сломалось. Попробуй ещё раз.', 'scared'];
  if (!lines[ev.code] || ev.code === 'bad_request') toast(`Ошибка: ${String(ev.message || ev.code || 'непонятно что').slice(0, 200)}`, 8000); // подробности — глазами, не голосом
  say(text, emo, { noNote: true, raw: true }); // сообщения об ошибках — не "твои реплики" для контекста
  if (['no_key', 'auth', 'permission', 'not_found'].includes(ev.code)) setTimeout(() => api.openSettings(), 1500);
}

// ---------------- микрофон ----------------
// поддакивает, пока диктуешь: договорил фразу (≥0,7 с речи) и замолчал на 0,25 с — кивок раз в 3–4 с.
// Без звука: микрофон записал бы и его
function nodder() {
  let loudSince = 0;
  let quietSince = 0;
  let lastNod = -1e9;
  let gap = 2000;
  return (l) => {
    const now = performance.now();
    if (l > 0.18) {
      loudSince ||= now;
      quietSince = 0;
      return;
    }
    quietSince ||= now;
    if (loudSince && now - quietSince > 250 && quietSince - loudSince > 700 && now - lastNod > gap) {
      lastNod = now;
      gap = 2600 + Math.random() * 1600; // «угу» раз в 3–4 с и не по метроному, а то дятел
      loudSince = 0;
      scene.nodT = scene.time;
    } else if (now - quietSince > 600) loudSince = 0;
  };
}
async function listen() {
  touch();
  endWait(); // заговорил — уже отвечает, лицо «жду ответа» не нужно
  if (mic.recording) {
    mic.stop();
    return;
  }
  if (!cfg.sttReady) {
    openChat();
    say('Голосовой ввод не настроен — добавь ключ распознавания в настройках. А пока можешь нажать Win+H и диктовать прямо в поле.', 'thinking');
    return;
  }
  starNow(reply); // перебил микрофоном ответ со [star] — звезда всё равно его
  if (reply && !reply.done) starDrop(reply); // а попытку загадки не съедаем
  else if (reply?.done && !reply.ended) quizAfter(reply); // договаривал — voice.stop() onIdle не зовёт, карточка не виснет на «слушай!»
  voice.stop();
  api.abortChat();
  if (reply) reply.done = true; // старый ответ отменён — не висим в "думаю…"
  scene.setActivity({ thinking: false, looking: false });
  els.bubble.classList.remove('thinking');
  const gen = (state.listenGen = (state.listenGen || 0) + 1);
  scene.setActivity({ listening: true, thinking: false });
  setStatus('слушаю…');
  els.mic.classList.add('rec');
  showBubble('Слушаю…', { sticky: true });
  let blob = null;
  try {
    const nod = nodder();
    blob = await mic.start({
      onLevel: (l) => {
        scene.micLevel = l;
        nod(l);
      },
    });
  } catch (err) {
    els.mic.classList.remove('rec');
    scene.setActivity({ listening: false });
    setStatus('');
    say(`Не могу включить микрофон: ${err.message}`, 'sad', { noNote: true, raw: true });
    return;
  }
  els.mic.classList.remove('rec');
  scene.setActivity({ listening: false });
  scene.micLevel = 0;
  // спрятали — hide() сменил listenGen; «ещё не виден» (он как раз падает на остров) — не повод терять фразу
  if (gen !== state.listenGen || state.hiding) {
    setStatus('');
    return; // пока слушал — спрятали или начали новую запись
  }
  if (!blob) {
    setStatus('');
    say('Не расслышал. Скажешь ещё раз?', 'embarrassed');
    return;
  }
  setStatus('распознаю…');
  const res = await api.transcribe(await blob.arrayBuffer(), blob.type);
  setStatus('');
  if (gen !== state.listenGen || state.hiding) return;
  if (!res.ok) {
    say(res.code === 'stt_auth' ? 'Ключ распознавания речи не подходит.' : `Распознавание сломалось: ${res.message}`, 'sad', { noNote: true });
    return;
  }
  if (!res.text) {
    say('Тишина какая-то. Повтори?', 'thinking');
    return;
  }
  send(res.text, false);
}

// ---------------- панель чата ----------------
function openChat() {
  ensureShown();
  state.chatOpen = true;
  // [16] спросил по памяти — открыл чат: «о!». Ждёт ответ на затею/загадку — вопрос не стираем: «о!» скажет, когда начнёшь печатать
  if (!(cbWait.on && cbWait.idea)) answerStarts();
  els.chat.classList.add('on');
  els.log.classList.add('ui'); // пока чат открыт — лог можно листать; в остальное время он прозрачен для кликов
  api.requestFocus();
  setTimeout(() => els.input.focus(), 30);
  touch();
}
function closeChat() {
  const wasOpen = state.chatOpen;
  state.chatOpen = false;
  els.chat.classList.remove('on');
  els.log.classList.remove('ui');
  els.input.blur();
  if (wasOpen) api.releaseFocus?.(); // клавиатуру — обратно твоему окну
}

const PLACEHOLDER = els.input.placeholder;
function hintInput(h) {
  els.input.placeholder = h || PLACEHOLDER;
  clearTimeout(hintInput.t);
  if (h) hintInput.t = setTimeout(() => !els.input.value.trim() && (els.input.placeholder = PLACEHOLDER), 3 * 60000);
}
els.input.addEventListener('keydown', (e) => {
  touch();
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    let t = els.input.value;
    const ia = idea.asked;
    // пустой Enter: подсказка затеи и есть ответ («Да!», «Подышал!») — отправляем её, как стрелка на телефоне
    if (!t.trim() && ia?.hint && els.input.placeholder === ia.hint && Date.now() - ia.at < 5 * 60000 && !(cbWait.on && !cbWait.idea)) t = ia.hint;
    send(t);
  } else if (e.key === 'Escape') {
    closeChat();
  }
});
// [3] глаза бегают за кареткой, пока печатаешь ему (мышь стоит — api.onCursor взгляд не перебьёт)
const caretCtx = document.createElement('canvas').getContext('2d');
function lookAtCaret() {
  const r = els.input.getBoundingClientRect();
  const cs = getComputedStyle(els.input);
  caretCtx.font = cs.font;
  const pad = parseFloat(cs.paddingLeft) || 0;
  const w = caretCtx.measureText(els.input.value.slice(0, els.input.selectionEnd ?? undefined)).width - els.input.scrollLeft;
  // +4px через символ: каретка упёрлась в край — взгляд всё равно «живой» (setCursor ждёт сдвига >3px)
  scene.setCursor(r.left + pad + Math.max(0, Math.min(r.width - 2 * pad, w)) + (els.input.value.length % 2) * 4, r.top + r.height / 2);
}
els.input.addEventListener('input', lookAtCaret);
els.input.addEventListener('focus', lookAtCaret);
// [живость] «привет)))» — улыбается в ответ прямо по ходу набора, «эх(((» — грустнеет. Только скобки без пары в конце
// черновика (код «f(g(x))» — нет), раз на черновик, без звука и облачка: ты же печатаешь
let bracketMood = '';
els.input.addEventListener('input', () => {
  const v = els.input.value;
  if (v.trim().length <= 1) bracketMood = ''; // новый черновик: старый ушёл по Enter, а программная очистка поля события input не шлёт
  const m = /(\){2,}|:-?\)|\({3,}|:-?\()\s*$/.exec(v);
  if (!m) return;
  const open = (v.match(/\(/g) || []).length;
  const close = (v.match(/\)/g) || []).length;
  const mood = m[1].includes(')') ? (close > open ? 'happy' : '') : open > close ? 'sad' : '';
  if (!mood || mood === bracketMood || !state.visible || state.seq || scene.dead || (reply && !reply.done) || voice.active || scene.activity.thinking) return;
  bracketMood = mood;
  scene.setEmotion(mood, 1.2);
});
// «передумал?»: набрал фразу (≥25 знаков) и стёр всё, не отправив, — морщит лоб «хм» и клюёт носом.
// Раз в 10 минут ещё и тихое облачко — но не поверх его ответа и не поверх объяснялки.
// Поле очистила отправка (без события) — следующая буква начинает новый черновик, ложного «передумал» нет
const ERASED = ['Передумал? Бывает.', 'Стёр? Ладно, я не подглядывал.', 'Черновик ушёл в никуда…', 'Ага, засекретил.'];
const draft = { max: 0, at: -1e9 };
els.input.addEventListener('input', (e) => {
  const n = els.input.value.trim().length;
  const del = /^delete/.test(e.inputType || '');
  if (!del && n < draft.max - 1) draft.max = 0;
  if (n) {
    draft.max = Math.max(draft.max, n);
    return;
  }
  const was = draft.max;
  draft.max = 0;
  if (!del || was < 25 || !state.visible || state.seq || scene.dead || (reply && !reply.done) || voice.active || scene.activity.thinking) return;
  scene.setEmotion('thinking', 1.6);
  scene.nodT = scene.time - 0.12; // клюнул носом: «хм» (в полёте и в трюке сцена кивок сама не покажет)
  const answerShown = els.bubble.classList.contains('on') && !els.bubble.classList.contains('micro');
  if (answerShown || explainer.open || performance.now() - draft.at < 600000) return;
  draft.at = performance.now();
  showBubble(pick(cfg.kidsMode ? ERASED.slice(0, 3) : ERASED), { micro: true }); // «засекретил» — не для детей
});
// «ого, роман»: набираешь длинное (≥160 знаков) — округляет глаза. Раз на сообщение, без звука и облачка:
// ты же печатаешь. Стёр почти всё (<40) — можно удивиться снова. Пока думает над прошлым или говорит — не отвлекается
let novel = false;
els.input.addEventListener('input', () => {
  const n = els.input.value.length;
  if (n < 40) novel = false;
  else if (n >= 160 && !novel && state.visible && !state.seq && !scene.dead && !(reply && !reply.done) && !voice.active && !scene.activity.thinking) {
    novel = true;
    scene.setEmotion('surprised', 1.4);
  }
});
// «ghbdtn»: забыл переключить раскладку — «хм?» с кивком носом и подсказка, что это было.
// Ловим только частые русские слова, набранные латиницей (по-английски так не пишут), раз на черновик, после пробела.
// Облачко — раз в 10 минут и не поверх ответа/объяснялки; пока думает или говорит — не отвлекается
const EN_RU = { q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з', '[': 'х', ']': 'ъ', a: 'ф', s: 'ы', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о', k: 'л', l: 'д', ';': 'ж', "'": 'э', z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и', n: 'т', m: 'ь', ',': 'б', '.': 'ю', '`': 'ё' };
const RU_COMMON = new Set('привет приветик спасибо пожалуйста как дела что почему зачем это можно тебя меня сегодня хорошо нормально расскажи помоги слушай давай короче ладно понял поняла нет кто мне тут'.split(' '));
const layout = { warned: false, at: -1e9 };
els.input.addEventListener('input', () => {
  const v = els.input.value;
  if (v.trim().length < 3) layout.warned = false; // отправка чистит поле без события — новый черновик начинается с первых букв
  if (layout.warned || !/\s$/.test(v)) return;
  const w = v.trim().split(/\s+/).pop().toLowerCase();
  if (w.length < 3 || !/^[a-z;',.[\]`]+$/.test(w)) return;
  const ru = [w, w.replace(/[,.]$/, '')].map((x) => [...x].map((c) => EN_RU[c]).join('')).find((x) => RU_COMMON.has(x));
  if (!ru) return;
  layout.warned = true;
  if (!state.visible || state.seq || scene.dead || (reply && !reply.done) || voice.active || scene.activity.thinking) return;
  scene.setEmotion('thinking', 1.4);
  scene.nodT = scene.time - 0.12;
  const answerShown = els.bubble.classList.contains('on') && !els.bubble.classList.contains('micro');
  if (answerShown || explainer.open || performance.now() - layout.at < 600000) return;
  layout.at = performance.now();
  showBubble(`Раскладка! Это же «${ru}»?`, { micro: true });
});
els.mic.addEventListener('click', listen);
els.look.addEventListener('click', () => send(els.input.value || 'Посмотри на мой экран и прокомментируй, что видишь.', true));
els.close.addEventListener('click', closeChat);

// сам заговаривает, если долго тихо (без API — бесплатно)
const IDLE_LINES = [
  ['Эй{name}, ты там живой? Моргни, если да.', 'thinking'],
  ['Скучно, бл… блин. Давай что-нибудь сломаем? В смысле, починим.', 'smug'],
  ['Я тут сижу, гриб грею. Если что — зови.', 'happy'],
  ['Ты так сосредоточенно смотришь в экран. Уважаю. Пойду тоже сосредоточусь… на кружке кофе.', 'wink'],
  ['Напоминаю: попить воды — это тоже продуктивность.', 'neutral'],
  ['Слушай, а ты сегодня вставал из-за компа? Разомнись, я подожду.', 'thinking'],
  ['Сижу, считаю пиксели. Дошёл до ста сорока тысяч и сбился.', 'thinking'],
  ['Знаешь, чем хорош гриб? Он никогда не спрашивает про дедлайн.', 'happy'],
  ['Я тут подумал… А нет, показалось.', 'thinking'],
  ['Если что-то не работает — делай вид, что так и задумано. Проверено.', 'wink'],
  ['Дерево на острове выросло на миллиметр. Событие дня, блин.', 'surprised'],
  ['Кристалл светится — значит, всё хорошо. Наверное. Инструкцию я не читал.', 'smug'],
  ['Хочешь анекдот? Нет? Правильно, я его ещё не придумал.', 'laugh'],
  ['Ты моргаешь вообще? Моргни. Глаза не казённые.', 'love'],
  ['Совет дня: сохраняй файлы. Совет дня номер два: я серьёзно, сохраняй.', 'wink'],
  ['Расклад такой: ты печатаешь, я сижу. Идеальное разделение труда.', 'smug'],
  ['Если станет скучно — я умею летать. Это не намёк. Хотя намёк.', 'wink'],
  ['Кружка на моём острове всегда полная. Магия или лень — не знаю.', 'thinking'],
  ['Тихо так. Слышно, как гриб растёт. Шучу, он уже вырос.', 'happy'],
  ['Давай глубокий вдох. Я тоже сделаю. Мне, правда, нечем, но за компанию.', 'love'],
  ['Курсор моргает — значит, ждёт. Совсем как я.', 'wink'],
  ['Мысль дня: «потом» — это не время суток.', 'smug'],
  ['Если работа не идёт — попей чаю. Работа не пойдёт, зато будет чай.', 'laugh'],
  ['Я не подглядываю в экран. Я просто очень внимательно сижу рядом.', 'embarrassed'],
  ['Напоминалка без повода: опусти плечи. Да, вот так. Спасибо.', 'love'],
  ['На моём острове ноль непрочитанных писем. Не хвастаюсь. Хотя хвастаюсь.', 'smug'],
  ['План: сделать самое мелкое дело из списка. Оно мелкое, оно не будет сопротивляться.', 'wink'],
  ['Я мог бы сказать что-то умное. Но ты занят, а умное подождёт.', 'happy'],
  ['Если что-то горит — скажи. Если не горит — тоже скажи, я порадуюсь.', 'love'],
  ['Вкладок у тебя, наверное, больше, чем у меня мыслей. У меня их две, и обе про гриб.', 'laugh'],
];
const DAY_LINES = {
  night: [
    ['Уже ночь, ёпта. Может, спать? Я-то колобок, мне норм.', 'sleepy'],
    ['{time}. Это уже не вечер, это почти утро. Просто говорю.', 'sleepy'],
    ['Ночью код пишется легко. А утром читается с ужасом.', 'smug'],
    ['Тихо так… Только ты, я и вентилятор.', 'love'],
    ['Ночью все решения кажутся гениальными. Утром — некоторые.', 'smug'],
    ['Если это «последняя задача на сегодня», то она последняя уже третий раз.', 'wink'],
  ],
  morning: [
    ['Утро{name}. Я проснулся, но мозг ещё грузится. Сорок процентов.', 'sleepy'],
    ['Кружка пустая, а утро ещё нет. Несправедливо, блин.', 'sad'],
    ['{time}. Официально заявляю: я бодр. Почти. Ну, местами.', 'sleepy'],
    ['Сегодня {wd}. Начнём с чего-нибудь лёгкого? С кофе, например.', 'happy'],
    ['Ты уже работаешь, а я ещё зеваю. Кто из нас тут бот?', 'smug'],
    ['Утро — время великих планов. Обед — время великих компромиссов.', 'wink'],
    ['{time}, а я уже на посту. Гриб ещё спит, я за двоих.', 'happy'],
    ['Утро — лучшее время, чтобы сделать вид, что всё под контролем.', 'wink'],
    ['Первым делом — самое противное. Вторым — кофе. Или наоборот, я не начальник.', 'laugh'],
  ],
  noon: [
    ['Уже {time}… Ты обедать собираешься? Спрашиваю за себя. Хотя я не ем.', 'thinking'],
    ['Это у тебя живот урчит или мой кристалл гудит?', 'surprised'],
    ['Скоро обед. Только не бери то же, что вчера. Будь как я — разнообразным.', 'wink'],
    ['До обеда держимся. Я в тебя верю. Гриб — не очень.', 'happy'],
    ['Полдень. Солнце в зените, продуктивность — где-то рядом.', 'smug'],
    ['Иди обедать, я посторожу экран. Честно-честно, ничего не нажму.', 'wink'],
    ['Полдень. Половина дня позади, половина — героически впереди.', 'happy'],
    ['Перед обедом все мысли — про еду. Даже мои, а я ем только впечатления.', 'thinking'],
  ],
  afternoon: [
    ['Послеобеденная кома, фаза первая: смотрим в экран и делаем вид, что думаем.', 'sleepy'],
    ['Энергия после обеда: девяносто процентов. Ладно, сорок. Ладно, кофе.', 'laugh'],
    ['{time}. Самое время для второго дыхания. Или третьего кофе.', 'happy'],
    ['Пообедал — и сразу в бой? Уважаю. Я бы лёг.', 'smug'],
    ['После обеда буквы на экране слегка плывут. У тебя тоже или это я?', 'sleepy'],
    ['Коварный час: до вечера далеко, а обед уже был.', 'thinking'],
    ['После обеда «быстро гляну почту» длится минут сорок. Я засекал.', 'smug'],
    ['Мозг после обеда в режиме энергосбережения. Это не лень, это экология.', 'sleepy'],
  ],
  late: [
    ['Финишная прямая! Главное — ничего нового не начинать. Особенно рефакторинг.', 'wink'],
    ['Я устал. Хотя весь день просто сидел на грибе. Это тоже работа, между прочим.', 'sleepy'],
    ['Уже {time}. Рабочий день не резиновый — но ты, похоже, проверяешь.', 'smug'],
    ['К вечеру я как пельмень: мягкий и немного помятый.', 'sleepy'],
    ['Ещё чуть-чуть — и можно честно сказать «доделаю завтра».', 'smug'],
    ['Вечер близко. Сохрани всё, что дорого. Ctrl+S — лучший друг.', 'wink'],
    ['Конец дня близко. Запиши, на чём остановился, — завтра спасибо скажешь.', 'wink'],
    ['Под вечер любая задача кажется больше, чем она есть. Это не она выросла, это ты устал.', 'thinking'],
  ],
  evening: [
    ['Вечереет. Если работаешь — ты красавчик. Если залипаешь — тоже.', 'smug'],
    ['Уже {time}. Нормальные люди сериал смотрят, а мы тут… ну, тоже нормальные.', 'wink'],
    ['Вечер, тишина, только мы и баги. Романтика, блин.', 'love'],
    ['Может, закругляемся? Завтра ты всё равно это перепишешь.', 'sleepy'],
    ['Вечер. Рабочие вкладки можно закрыть. Нет, не «одну последнюю».', 'smug'],
    ['Если ты ещё работаешь — ты молодец. Если уже нет — тоже молодец. Я сегодня щедрый.', 'love'],
  ],
};
// [13] со счётчиками дня — только когда есть что посчитать
const COUNT_LINES = [
  ['Ты за компом с {since}. Это {hours}, между прочим. Встать — не преступление.', 'thinking', () => dayStat('first') > 0 && Date.now() - dayStat('first') > 3 * 3600000 && dayPart() !== 'night'],
  ['Ты сегодня уже {backs} уходил и возвращался. Я веду учёт. Шучу. Или нет.', 'smug', () => dayStat('backs') >= 2],
  ['Я сегодня сделал уже {tricks}, а ты ни одного. Ну хоть потянись.', 'smug', () => dayStat('tricks') >= 6],
  ['Ты меня сегодня тыкнул {pokes}. Я всё помню, кожаный.', 'wink', () => dayStat('pokes') >= 3],
];
function timeLine() {
  const r = Math.random();
  if (r < 0.2 && !cfg.kidsMode) {
    const ok = COUNT_LINES.filter(([t, , cond]) => cond() && fresh(t, 4 * 3600000));
    if (ok.length) {
      const [t, emo] = ok[Math.floor(Math.random() * ok.length)];
      markSaid(t);
      return [fill(t), emo];
    }
  }
  // своё для времени суток — чаще; общее — остальное; всё уже звучало за 2 часа — молчим
  // [праздник] 20.12–10.01: каждый пятый слот — праздничная, но одна и та же не чаще раза в 3 дня; нет свежей — как обычно.
  // [каникулы] 11–17.01 — «праздники кончились» (afterLines)
  const hol = r >= 0.8 && (holidayLines(cfg.kidsMode) || afterLines(cfg.kidsMode));
  const line = (hol && pick(hol, 72 * 3600000)) || (cfg.kidsMode ? pick(kidIdle(), 2 * 3600000) : (r < 0.6 && pick(DAY_LINES[dayPart()], 2 * 3600000)) || pick(IDLE_LINES, 2 * 3600000));
  return line && [fill(line[0]), line[1]];
}
state.nextChat = performance.now() + 150000;
setInterval(() => {
  if (state.away || !state.visible || state.seq || state.sleeping || state.chatOpen || voice.active || mic.recording || focusOn(reminders.items)) return;
  if (nyClock()) return; // [НГ] 23:59–0:10 — отсчёт и поздравление, болтовня и затеи не влезают
  if (scene.activity.thinking || scene.activity.listening || cbWait.on || explainer.open) return;
  const now = performance.now();
  // детям первая затея — через минуту и после 35 с тишины (не 2,5 мин и 2 мин), один раз: не вышло (ночь) — обычный ритм
  const firstKid = cfg.kidsMode && !idea.offered && !idea.firstTried;
  const due = firstKid ? Math.min(state.nextChat, idea.born + IDEA.kidsFirstMs) : state.nextChat;
  if (now < due || now - state.lastInteraction < (firstKid ? 35000 : 120000)) return;
  if (Date.now() - pres.lastTyping < 60000) return; // печатаешь — болтовню от скуки отложим
  if (firstKid) idea.firstTried = true;
  state.nextChat = now + (2 + Math.random() * 3) * 60000;
  // [затеи] вместо части болтовни — маленькое дело для тебя (детям чаще, взрослым изредка)
  if (((cfg.kidsMode && !idea.offered) || Math.random() < (cfg.kidsMode ? IDEA.kidsChance : IDEA.grownChance)) && offerIdea(now)) return;
  if (Math.random() > 0.35 || !talkLeft()) return;
  const line = timeLine();
  if (!line) return;
  if (!cfg.kidsMode) dayStat('talk', 1);
  say(...line);
}, 15000);
// [14] вопрос «на потом» из памяти: сам вспомнил, что ты рассказывал («ну что, собеседование прошло?»).
// Текст написала модель ещё тогда, в remember; сейчас — заготовка, без запроса к API. Main отдаёт один вопрос и сразу
// помечает его заданным; раз в сутки держит и он, и счётчик дня здесь.
const CB_LEADS = ['', '', 'О, вспомнил! ', 'Так, стоп. ', 'Я тут сидел, думал… '];
const CB_EMOS = ['happy', 'love', 'thinking', 'wink'];
function callbackReady() {
  if (state.away || !state.visible || state.seq || state.sleeping || state.chatOpen || state.welcomePending || focusOn(reminders.items)) return false;
  if (voice.active || mic.recording || (reply && !reply.done) || scene.activity.thinking || scene.activity.listening) return false;
  if (cbWait.on || explainer.open) return false; // ждёт ответ на затею/загадку или открыто окошко — не перебиваем
  const h = new Date().getHours();
  if (h < 8 || h >= 23) return false; // ночью и рано утром с расспросами не лезем
  if (Date.now() - cb.since < 10 * 60000) return false; // первые 10 минут после запуска/разблокировки — дай втянуться
  if (Date.now() - pres.lastTyping < 90000) return false; // печатаешь — не сбиваем
  const now = performance.now();
  return now - state.userSeenAt < 60000 && now - state.lastInteraction > 60000; // ты тут, но не занят им прямо сейчас
}
setInterval(async () => {
  if (!api.takeCallback || cb.busy || dayStat('cb') || Date.now() < cb.nextTry || !callbackReady() || Math.random() > 0.3) return;
  cb.busy = true;
  const wipe = cb.wipe;
  try {
    const q = await api.takeCallback();
    if (typeof q !== 'string' || !q) {
      cb.nextTry = Date.now() + 15 * 60000; // спрашивать пока не о чем — не дёргаем main каждые полминуты
      return;
    }
    dayStat('cb', 1);
    // пока main отвечал, ты мог открыть чат — вопрос уже помечен заданным, так что чуть ждём, а нет — молчим
    const go = () => {
      if (cb.wipe !== wipe) return; // пока ждали — память стёрли или удалили запись: не спрашиваем
      cb.asked = { q, at: Date.now() };
      idea.asked = null; // новый вопрос — старая затея уже не про то: её «Да!» на него не отвечает
      hintInput('');
      say(`${pick(CB_LEADS)}${q}`, pick(CB_EMOS), { noNote: true, raw: true });
      waitAnswer();
      // вопрос задан — даём на него ответить: болтовня от скуки и трюки пока молчат
      const now = performance.now();
      state.nextChat = Math.max(state.nextChat || 0, now + 8 * 60000);
      state.nextFreeWill = Math.max(state.nextFreeWill || 0, now + 5 * 60000);
    };
    const free = () => state.visible && !state.seq && !state.chatOpen && !voice.active && !(reply && !reply.done) && !cbWait.on && !explainer.open;
    if (free()) go();
    else {
      // повторная попытка — с теми же условиями, что и первая (экран, сон, ночь, печать), кроме «недавно с ним говорил»
      const h = () => new Date().getHours();
      const ok = () => free() && !state.away && !state.sleeping && !mic.recording && h() >= 8 && h() < 23 && Date.now() - pres.lastTyping > 90000;
      setTimeout(() => {
        if (cb.wipe !== wipe) return; // память стёрли, пока ждали, — вопрос не задаём и в контекст не пишем
        if (ok()) go();
        else note(`хотел спросить по памяти «${q}», но не успел`);
      }, 20000);
    }
  } catch {
    /* нет моста — нет вопроса */
  } finally {
    cb.busy = false;
  }
}, 30000);
// [16] задал вопрос — ждёт ответа: ~20 с смотрит на тебя (и на место, где выезжает чат) с надеждой.
// Открыл чат или начал печатать — «о!»; молчишь — «ну ладно, потом расскажешь» (молча, в облачке: не дави)
const cbWait = { on: false, timer: 0, quiet: false };
const CB_SHRUG = ['ну ладно, потом расскажешь', 'ладно, не горит… потом расскажешь', 'молчишь? значит, секрет. уважаю', 'ок, в другой раз спрошу', 'эх… ну, потом так потом'];
const CB_OH = ['о!', 'о! слушаю!', 'о-о, рассказывай!', 'ну-ну?'];
function waitAnswer({ quiet = false, shrug = cfg.kidsMode ? IDEA_SHRUG : CB_SHRUG, ms = 0, nudge = 0 } = {}) {
  cbWait.on = true;
  cbWait.quiet = quiet;
  cbWait.quiz = false;
  cbWait.idea = false;
  scene.setActivity({ hopeful: true });
  scene.hopeAt = { x: window.innerWidth / 2, y: window.innerHeight - 30 }; // туда, где выезжает строка чата
  clearTimeout(cbWait.timer);
  cbWait.timer = setTimeout(() => {
    if (!cbWait.on) return;
    endWait();
    if (quiet) return; // ждал на свой вопрос из ответа — молча перестаёт, без «ну ладно…»
    if (state.away || !state.visible || state.seq || voice.active || (reply && !reply.done) || els.input.value.trim()) return;
    const sh = pick(shrug);
    showBubble(sh, { micro: true });
    if (shrug === RIDDLE_WAIT) voice.say(sh, { micro: true, words: true });
    state.lastInteraction = performance.now(); // «напиши „подскажи“» — и панель чата не уезжает в ту же секунду
    scene.setEmotion(shrug === CB_SHRUG ? 'sad' : 'happy', 1.6); // ребёнку и на затею — без грустной рожицы
  }, ms || (quiet ? 12000 : 22000));
  // долгое дело — раз тихонько подбодрить (не сбивая ожидание)
  clearTimeout(cbWait.nudge);
  if (nudge) {
    cbWait.nudge = setTimeout(() => {
      if (!cbWait.on || state.seq || voice.active || els.input.value.trim()) return;
      showBubble(pick(IDEA_NUDGE), { micro: true });
      scene.setEmotion('happy', 1.4);
    }, nudge);
  }
}
// его ответ кончился вопросом — ждёт: голова набок, взгляд на строку чата, ~12 с, молча.
// Риторическое «круто, да?» тоже даст паузу ожидания — он не давит и не обижается
// ответ договорён — один раз на ответ: ждём ответа на его вопрос, после длинной речи — кружка.
// Повторный onIdle (после «Ай!» на тычок и т.п.) старый вопрос и кружку не воскрешает
// [⭐] звёздочка за отгадку / сделанную затею: модель ставит [star] только по талону из заметки (starGate в ideas.mjs) —
// детям, в ответ на затею-загадку или дело, одну на затею. Счётчик — в этом браузере; каждая 5-я — танец
const star = { key: 0, given: true, won: new Set() };
// [свежесть] отгаданные загадки помним: «висит груша» каждый день — уже не новая звезда
try {
  star.won = new Set(JSON.parse(localStorage.getItem('buddy.won') || '[]'));
} catch {
  /* нет хранилища — помним до перезапуска */
}
const starNow = (r) => r && !r.ended && r.star && r.canStar && !star.given && giveStar();
// ответ не дошёл до конца (перебили, спрятался, фильтр, обрыв) — попытка загадки не в счёт, карточка снова «жду»
function starDrop(r) {
  if (!r || r.dropped) return;
  r.dropped = true;
  r.failed = true; // помним на ответе: поздний quizAfter (прятка, фильтр) не перетрёт «жду» на «Почти!»
  if (r.canStar) starRefund(star, r.starKey);
  quizAfter(r, true);
}
// ответ на загадку мультика: подпись на карточке — «слушай!», потом «⭐ Верно!» или «ещё попытка»
function quizAnswer(r) {
  const s = explainer.spec;
  r.quiz = Boolean(explainer.open && explainer.cartoon?.ended && s?.quiz && star.quiz && star.key === s.quizAt);
  if (r.quiz) explainer.setQuizHint(star.given ? 'Звёздочка за неё уже твоя ⭐' : 'Ответ у меня — слушай!');
}
function quizAfter(r, failed) {
  if (!r?.quiz || star.given || explainer.spec?.quizAt !== star.key) return;
  failed ||= r.failed; // ответ оборвался или перебит — его никто не судил, «Почти!» было бы враньём
  // талона не было (взрослый, окно вышло) — звезды и не могло быть: не судим, верно ли
  if (!r.canStar) return explainer.setQuizHint(failed ? 'Скажи мне ответ — я жду!' : 'Понравилось?');
  // звезды не было — значит, не отгадал (на неверный ответ Haiku может и без вопроса сказать «Подумай ещё!»)
  explainer.setQuizHint(failed ? 'Скажи мне ответ — я жду!' : 'Почти! Ещё попытка — я слушаю 🤔');
}
// [копилка] ⭐ N: число держим в переменной — positionBubble зовётся каждый кадр, localStorage там читать нельзя
let piggyN = 0;
try {
  piggyN = Number(localStorage.getItem('buddy.stars')) || 0;
} catch {
  /* нет хранилища — и копилки нет */
}
function showPiggy(bump = false) {
  els.piggyN.textContent = String(piggyN);
  els.piggy.setAttribute('aria-label', `Звёздочек: ${piggyN}`);
  if (bump) {
    els.piggy.classList.remove('bump');
    void els.piggy.offsetWidth; // перезапуск анимации
    els.piggy.classList.add('bump');
  }
}
els.piggy.addEventListener('animationend', () => els.piggy.classList.remove('bump')); // «бум» отыграл — класс снимаем
showPiggy();
function giveStar() {
  star.given = true;
  if (!star.task) dayStat('rstars', 1); // звёзды за загадки (и из мультика) — для дневного потолка запаса
  if (!star.task && !star.quiz && star.t) { // мультик-загадку модель придумывает заново — в «отгаданные» пишем только свои
    star.won.add(star.t);
    try {
      localStorage.setItem('buddy.won', JSON.stringify([...star.won].slice(-200)));
    } catch {
      /* не запомнили — не страшно */
    }
  }
  let n = 1;
  try {
    n = (Number(localStorage.getItem('buddy.stars')) || 0) + 1;
    localStorage.setItem('buddy.stars', String(n));
  } catch {
    /* без памяти — просто звезда */
  }
  pop(`⭐ ${n}`); // главная награда — большая жёлтая, как «БАМ!», а не мелкая белая, как «ой» на тычке
  piggyN = n;
  showPiggy(true);
  sfx.tink();
  setTimeout(() => sfx.tink(), 140);
  logChat('buddy', `⭐ звёздочка! Всего: ${n}`);
  if (star.quiz && explainer.spec?.quizAt === star.key) explainer.setQuizHint('⭐ Верно!'); // звезда за дело — не ответ на загадку на экране
  scene.setEmotion('love', 1.5);
  if (n % 5 === 0) setTimeout(() => doTrick('dance'), 600);
}
function replyEnded(r) {
  if (!r || r.ended) return;
  if (r.star && r.canStar && !star.given) giveStar();
  r.ended = true;
  quizAfter(r);
  // длинный ответ: «простой» считался от отправки — без паузы трюк начался бы сразу после его последнего слова
  state.nextFreeWill = Math.max(state.nextFreeWill || 0, performance.now() + 45000);
  waitIfAsked(r);
  if (r.shown.length > 200 && !cbWait.on) sipAfterTalk();
}
function waitIfAsked(r) {
  if (!r || r !== reply || !r.done || state.pendingHide || explainer.open || cbWait.on) return;
  if (state.away || !state.visible || state.seq || state.hiding || mic.recording || els.input.value.trim()) return;
  let last = (r.segs.at(-1) || '').trim();
  const prev = (r.segs.at(-2) || '').trim();
  if (/[,:;—–]$/.test(prev)) last = `${prev} ${last}`; // «Отлично,» + «а ты?» — это один вопрос
  if (last.length >= 6 && /\?[!?…]*["»)]?$/.test(last) && Math.random() < 0.7) waitAnswer({ quiet: true });
}

function endWait() {
  if (!cbWait.on) return false;
  cbWait.on = false;
  cbWait.quiz = cbWait.idea = false;
  clearTimeout(cbWait.timer);
  clearTimeout(cbWait.nudge);
  scene.setActivity({ hopeful: false });
  scene.hopeAt = null;
  return true;
}
function answerStarts() {
  const quiet = cbWait.quiet;
  if (!endWait()) return;
  if (quiet) return scene.setEmotion('happy', 1.2); // начал отвечать — просто радуется, без облачка
  showBubble(pick(CB_OH), { micro: true });
  scene.setEmotion('happy', 2);
  scene.waveHello(0.8);
}
els.input.addEventListener('input', () => els.input.value.trim() && answerStarts());
// [затеи] сам предлагает маленькое дело и ждёт ответа: заготовка (без запроса к Claude), клик по нему или чат — ответ;
// в контекст следующего сообщения — «ты сам предложил затею…», чтобы «мячик!» Claude понял и продолжил.
// forced — затея вне очереди (перерыв): без мешка и без паузы между затеями, но не ночью
const idea = { asked: null, next: performance.now() + IDEA.firstMs, born: performance.now(), offered: false, active: 0 };
function offerIdea(now, forced = null) {
  const gate = cfg.kidsMode && !idea.offered ? idea.born + IDEA.kidsFirstMs : idea.next; // детям первая — через минуту
  if ((!forced && now < gate) || (reply && !reply.done) || state.welcomePending || cbWait.on) return false;
  // перерыв ждёт только идущий мультик или запись; остальное окошко закрываем — иначе любитель мультиков перерыва не дождётся
  if (forced ? explainer.cartoon?.playing || explainer.rec || (explainer.open && explainer.video?.pending) : explainer.open) return false;
  const pool = ideaPool({ kids: cfg.kidsMode, hour: new Date().getHours(), photo: false });
  let it = forced && pool ? forced : pool?.length ? pick(pool) : null;
  if (!forced && it?.[3]?.star && (star.won.has(it[0]) || dayStat('rstars') >= RIDDLE.dayStars || Date.now() - bank.asked < 30 * 60000)) it = pick(pool.filter((x) => !x[3]?.star)) || it; // уже отгадывал, потолок или только что загадывал по просьбе (не викторина) — лучше другую затею (раз попробуем)
  if (!it) return false;
  const [t, emo] = it;
  if (forced && explainer.open) explainer.close();
  idea.next = now + (cfg.kidsMode ? IDEA.kidsGapMs : IDEA.grownGapMs);
  idea.asked = { t, at: Date.now(), task: Boolean(it[3]?.task || forced), star: Boolean(it[3]?.star), ans: it[3]?.ans || '', hint: it[3]?.say ? it[2] : '' }; // «размялся!» — радуется
  bank.at = 0; // своя затея или перерыв поверх загадки: «да!» на «Получилось?» — не «давай ещё загадку»
  hintInput(it[2]); // подсказка — в строку чата, как на телефоне
  idea.offered = true; // и перерыв считается: следующая затея — через обычную паузу

  say(t, emo, { noNote: true, words: cfg.kidsMode }); // ребёнок может не читать: затею — словами, даже в «бла»
  if (!it[3]?.nowait) {
    waitAnswer({ shrug: IDEA_SHRUG, ...(it[3]?.task ? { ms: IDEA_TASK.waitMs, nudge: IDEA_TASK.nudgeMs } : {}) });
    cbWait.idea = true; // ждёт ответ именно на затею: чат её вопрос не стирает
  }
  state.nextFreeWill = Math.max(state.nextFreeWill || 0, now + 4 * 60000);
  return true;
}
// [перерыв] детям: ~45 минут активного общения (трогал его за последние 2 мин) — по-доброму позвать размяться
setInterval(() => {
  if (!cfg.kidsMode || state.away) return void (idea.active = 0);
  const now = performance.now();
  const since = now - state.lastInteraction;
  if (since > IDEA.restMs) idea.active = 0; // отходил 10+ минут — перерыв уже был
  else if (since < IDEA.activeMs) idea.active += 30000;
  if (idea.active < IDEA.breakMs || since < 8000) return; // только что кликал или писал — дадим договорить
  if (!state.visible || state.seq || state.sleeping || voice.active || mic.recording || (state.chatOpen && els.input.value.trim()) || nyClock()) return; // [НГ] в полночь «разомнись» не зовём
  if (offerIdea(now, nextBreak())) {
    breakShown();
    idea.active = 0;
  }
}, 30000);
// [18+] плашка при первом включении детского режима: Claude — для взрослых, детский режим — вместе со взрослым
function kidsNotice() {
  if (!cfg.kidsMode) return;
  try {
    if (localStorage.getItem('buddy.kidsNotice')) return;
  } catch {
    /* нет хранилища — покажем, и ладно */
  }
  if (!state.visible || state.seq || els.toast.classList.contains('on')) return void setTimeout(kidsNotice, 2000);
  toast(KIDS_NOTICE, 12000);
  try {
    localStorage.setItem('buddy.kidsNotice', '1');
  } catch {
    /* не запомнили — покажем ещё раз */
  }
}
setTimeout(kidsNotice, 3000);
// [голос] до 06.01.2027: нейроголос OpenAI скоро выключат — один раз заранее подсказать, куда переключиться.
// После — уже выключен (ttsGone: main не считает его готовым, говорим системным) — один раз сказать, почему голос другой
// [голос] за 1–2 дня до отключения — ещё раз, уже «завтра»/«послезавтра», и дать послушать запасной голос этой же фразой
// (системным, нарочно мимо нейроголоса): взрослый решает заранее, а ребёнок 6-го не пугается чужого голоса — он его уже слышал
const TTS_GONE_AT = Date.UTC(2027, 0, 6); // = tts.OPENAI_TTS_GONE в main
// [фикс QA58] «завтра/послезавтра» — по местному календарю, а не по суткам до 0:00 UTC: в 1:00 6 января по Москве
// (и до 10 утра во Владивостоке) это уже «сегодня», а 5-го ночью — «завтра», не «послезавтра»
function ttsDaysLeft(now = new Date()) {
  const g = new Date(TTS_GONE_AT);
  return Math.round((new Date(g.getFullYear(), g.getMonth(), g.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
}
// [фикс QA58] одна цепочка повторов: проверка раз в час (комп сутками не перезапускают) не плодит параллельные
let ttsNoticeTimer = 0;
const ttsRetry = () => {
  clearTimeout(ttsNoticeTimer);
  ttsNoticeTimer = setTimeout(ttsSunsetNotice, 5000);
};
function ttsSunsetNotice() {
  if (!cfg.ttsSunset && !cfg.ttsGone) return;
  const days = ttsDaysLeft();
  if (cfg.ttsSunset && Date.now() < TTS_GONE_AT && days >= 0 && days <= 2) return ttsLastCall(days);
  const key = cfg.ttsGone ? 'buddy.ttsGone' : 'buddy.ttsSunset';
  try {
    if (localStorage.getItem(key)) return;
  } catch {
    /* без памяти — подскажем */
  }
  if (!state.visible || state.seq || els.toast.classList.contains('on')) return void ttsRetry();
  // [живость] голос стал другим — пусть он сам это заметит, смущённо и в образе (а не только тост мелким шрифтом).
  // Не поверх ответа и не в микрофон: ждём, пока освободится
  if (cfg.ttsGone && !cfg.muted) {
    // и не посреди помидора, объяснялки, сна, загадки или звонка напоминания
    if (voice.active || (reply && !reply.done) || mic.recording || focusOn(reminders.items) || explainer.open || state.sleeping || cbWait.on || rem.firing) return void ttsRetry();
    say(cfg.kidsMode ? 'Кхм-кхм… Ой, у меня голос немножко другой стал. Как будто охрип! Но я всё равно тут.' : 'Кхм. Слышишь? Голос сел — OpenAI забрал мой нейроголос. Пока говорю своим, домашним.', 'embarrassed', { noNote: true });
  }
  toast(
    cfg.ttsGone
      ? 'OpenAI выключил этот нейроголос — пока говорю системным. Вернуть живой голос: Настройки → Голос → Нейроголос → Яндекс или ElevenLabs.'
      : 'С 6 января OpenAI выключает этот нейроголос. Чтобы голос остался живым: Настройки → Голос → Нейроголос → Яндекс или ElevenLabs.',
    12000,
  );
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* не запомнили — покажем ещё раз */
  }
}
function ttsLastCall(days) {
  const key = 'buddy.ttsSunsetLast';
  try {
    if (localStorage.getItem(key)) return;
  } catch {
    /* без памяти — подскажем */
  }
  if (!state.visible || state.seq || els.toast.classList.contains('on')) return void ttsRetry();
  const listen = !cfg.muted && cfg.voiceMode === 'tts'; // в «бла» нейроголоса и не было слышно — сравнивать нечего
  if (listen && (voice.active || (reply && !reply.done) || mic.recording || focusOn(reminders.items) || explainer.open || state.sleeping || cbWait.on || rem.firing)) return void ttsRetry();
  const when = days === 0 ? 'Сегодня' : days === 1 ? 'Завтра' : 'Послезавтра';
  const date = `${new Date(TTS_GONE_AT).getDate()} января`; // по местным часам (в Америке это ещё 5-е)
  if (listen) {
    say(
      cfg.kidsMode ? `Послушай: ${when.toLowerCase()} у меня будет вот такой голос. Немножко другой — но это всё ещё я!` : `${when} OpenAI отключит мой нейроголос. Дальше — вот этот, системный. Слышишь разницу?`,
      cfg.kidsMode ? 'happy' : 'embarrassed',
      { noNote: true, sys: true },
    );
  }
  toast(`${when} (${date}) OpenAI выключает этот нейроголос — дальше я говорю системным${listen ? ', как сейчас' : ''}. Чтобы голос остался живым: Настройки → Голос → Нейроголос → Яндекс или ElevenLabs.`, 12000);
  try {
    localStorage.setItem(key, '1');
    localStorage.setItem('buddy.ttsSunset', '1'); // обычное «с 6 января…» после этого уже не нужно
  } catch {
    /* не запомнили — покажем ещё раз */
  }
}
setTimeout(ttsSunsetNotice, 45000); // после приветствия и «18+»
setInterval(() => cfg.ttsSunset && Date.now() < TTS_GONE_AT && ttsDaysLeft() <= 2 && ttsSunsetNotice(), 3600000); // [фикс QA58] 4–5.01 без перезапуска
// ---------------- тычки ----------------
// [16] тычки. Первый тычок серии — по тому, куда попал (корона, лицо, пузо) и по настроению
// (только что болтали / сонный), дальше лесенка: 3-й — раздражён, 5-й — злой, 8-й — валится «мёртвым»,
// 12-й — «ладно, ты победил», потом минута перемирия. Между ступеньками — без слов: пищит, морщится, пыхтит.
const POKES = [
  ['Ай! Щекотно!', 'laugh'],
  ['Чего тыкаешь, кожаный? Говори уже.', 'smug'],
  ['Хи-хи. Ещё раз — и я укушу. Нежно.', 'wink'],
  ['Ой! Ну чего?', 'surprised'],
  ['Я тут, я тут, не дави.', 'embarrassed'],
  ['Пиу!', 'happy'],
  ['Ну ёпт, я ж чуть с гриба не свалился!', 'scared'],
  ['Тыкнул — плати. Шутка. Или нет.', 'smug'],
  ['О, внимание! Обожаю внимание.', 'love'],
  ['Бип-буп. Робот активирован. Ну чего, кожаный?', 'wink'],
  ['Клик засчитан. На сотом — ничего не будет.', 'smug'],
  ['Тык получен, тык обработан. Сервис «колобок» к вашим услугам.', 'smug'],
  ['Ой! Предупреждать надо. Хотя бы «тук-тук».', 'surprised'],
  ['Это было «привет» или «проснись»? Я на всякий случай сразу оба.', 'wink'],
  ['Хи! Я щекотливый. Это не баг, это фича.', 'laugh'],
  ['Нажал на колобка — получил колобка. Всё работает.', 'happy'],
  ['Я тебе не лифт! Хотя тоже приезжаю, когда зовут.', 'laugh'],
];
const POKE_AT = {
  crown: [
    ['Ой-ой, только не в корону!', 'scared'],
    ['Это антенна, а не кнопка звонка! Динь-дон, блин.', 'smug'],
    ['Эй, причёску помнёшь! Я её всё утро укладывал.', 'embarrassed'],
    ['Ай, по макушке! Теперь я на сантиметр ниже.', 'surprised'],
    ['Корона — не джойстик. Хотя… вверх, вверх, вниз, вниз?', 'wink'],
  ],
  face: [
    ['Эй, отпечатки на лице! Я теперь улика.', 'surprised'],
    ['Не в лоб! Там мысли лежат. Ну, одна.', 'thinking'],
    ['Ай, в глаз-то зачем, кожаный?', 'angry'],
    ['Ты всем так в лицо тыкаешь или только мне везёт?', 'smug'],
    ['Ой! Прямо в нос. Ну, туда, где был бы нос.', 'surprised'],
    ['Лицо — это лицо, а не кнопка «ОК»!', 'angry'],
    ['Пальцем в лицо — невежливо. Но тепло. Продолжай. Нет, стой.', 'embarrassed'],
  ],
  belly: [
    ['Хи-хи-хи! Пузо — запретная зона!', 'laugh'],
    ['Ай, щекотно! Я ж колобок, у меня везде бока.', 'laugh'],
    ['Не дави на пузо, я кофе пил!', 'embarrassed'],
    ['Пузико не трогать! Там стратегические запасы.', 'smug'],
    ['Ой, это было пузо. Ты нашёл мою кнопку смеха, гад.', 'laugh'],
  ],
};
// только что поговорили — тычок как «спасибо за беседу»
const POKE_AFTER_CHAT = [
  ['Поговорили — и сразу тыкать? Ладно, засчитаю как обнимашку.', 'love'],
  ['Это ты так говоришь «спасибо за беседу»? Пожалуйста, блин.', 'wink'],
  ['Тык после разговора — как точка в конце. Только в меня.', 'smug'],
  ['Хорошо же болтали! Зачем тыкать? Ладно, мне приятно.', 'embarrassed'],
];
// только что разбудил тычком или глубокая ночь
const POKE_SLEEPY = [
  ['Не тыкай, я ещё не проснулся… Загрузка сорок процентов.', 'sleepy'],
  ['Ммм… ещё раз — и я усну прямо на тебе.', 'sleepy'],
  ['Тык принят. Обработка займёт… хр-р… минуточку.', 'sleepy'],
  ['Я сонный, а ты тыкаешь. Это пытка, между прочим. Мягкая.', 'sad'],
];
const POKE_ANNOYED = [
  ['Третий раз! Я веду счёт, и он не в твою пользу.', 'smug'],
  ['Так, давай договоримся: ты не тыкаешь, я не кусаюсь.', 'thinking'],
  ['Ай! Ну ты настырный. Уважаю, но ай.', 'embarrassed'],
  ['Эй, я тебе не кнопка!', 'angry'],
  ['Тык, тык, тык… Ты дятел, что ли?', 'smug'],
  ['Ну хватит, а? Я тут вообще-то думаю.', 'thinking'],
  ['Ещё раз тыкнешь — включу капслок тебе навсегда.', 'angry'],
  ['Мышка не устала? А я — да.', 'smug'],
];
const POKE_ANGRY = [
  ['Всё, я обиделся. На три секунды. Две. Ладно, уже нет.', 'sad'],
  ['Да хватит уже тыкать, блин! Я живой вообще-то.', 'angry'],
  ['Эй! Я не кликер, ёпт! У меня от тебя синяки.', 'angry'],
  ['Всё, я злой. Видишь брови? Это злые брови.', 'angry'],
  ['Пять тыков подряд! Я позову гриб. Он страшен в гневе.', 'angry'],
  ['Ты мышкой или отбойным молотком?! Полегче, блин!', 'angry'],
];
const POKE_FLOP = [
  ['Всё… ты меня убил. Я умер. Не тыкай труп.', 'sad'],
  ['Ах! Смертельный тык. Прощай, жестокий мир…', 'sad'],
  ['Притворяюсь мёртвым. Хищники мёртвых не трогают. Ты же не хищник?', 'scared'],
  ['Бззт. Колобок выключен. Обращайтесь в сервис.', 'sad'],
];
const POKE_FLOP_SLEEPY = [
  ['Всё. Я сплю. Меня нет. Хр-р.', 'sleepy'],
  ['Ты меня утыкал до отключки. Спокойной ночи, ёпт.', 'sleepy'],
  ['Притворяюсь спящим. Ты меня не видишь.', 'sleepy'],
];
// пока «мёртвый» — шепчет в облачке, вслух не говорит
const POKE_DEAD = ['…', 'я умер, отстань', 'мёртвые не отвечают', 'не дышу. совсем.', 'тут никого нет', 'пи-и-и-и…'];
const POKE_REVIVE = ['ладно, я живой', 'фух, воскрес', 'а, я ж бессмертный', 'ну вот, ожил. не благодари'];
const POKE_GIVEUP = [
  ['Ладно, ты победил! Я сдаюсь. Доволен, кожаный?', 'embarrassed'],
  ['Ладно-ладно, ты победил. Воскресаю. Но я всё запомнил.', 'smug'],
  ['Ты победил. Официально. Медаль сам себе нарисуй.', 'wink'],
  ['Всё, ладно, ты победил! Перемирие? Я даже руку протяну. Ну, ручку.', 'love'],
];
const POKE_TRUCE = ['перемирие же!', 'мы же договорились…', 'тс-с, перемирие', 'я в домике'];
// без слов между ступеньками: всплывашка и рожица
const POKE_QUIET = { 2: [['хи', 'laugh'], ['ай', 'surprised'], ['ой', 'embarrassed']], 4: [['💢', 'angry'], ['ну!', 'angry']], 6: [['💢', 'angry'], ['р-р', 'angry']], 7: [['!!', 'angry'], ['💢', 'angry']] };
// [15] юбилейные тычки за день
const POKE_MILESTONES = {
  3: ['Третий тык за день. Я начинаю что-то подозревать.', 'thinking'],
  10: ['Десятый тык за сегодня! Юбилей. Где торт, блин?', 'happy'],
  25: ['Двадцать пятый раз за день! Я тебе что, эспандер?', 'angry'],
  50: ['Пятьдесят тыков. Всё, ты мой лучший друг. Или маньяк.', 'love'],
};
const streak = { n: 0, at: 0, truceUntil: 0, truceSaid: false, deadTimer: 0 };
const STREAK_GAP = 8000; // дольше 8 с без тычков — серия закончилась
const sleepyMood = () => performance.now() - (state.wokeAt || -1e9) < 120000 || new Date().getHours() < 6;
function firstPoke(part) {
  if (Date.now() - lastUserMessageAt < 3 * 60000 && Math.random() < 0.6) {
    const l = pick(POKE_AFTER_CHAT, 2 * 3600000);
    if (l) return l;
  }
  if (sleepyMood() && Math.random() < 0.6) {
    const l = pick(POKE_SLEEPY, 2 * 3600000);
    if (l) return l;
  }
  // детям — чаще свои «хи-хи, щекотно!», чем взрослые тычки со срезанным «блин»
  if (cfg.kidsMode && Math.random() < 0.85) {
    const l = pick(KID_POKES, 2 * 3600000);
    if (l) return l;
  }
  return (POKE_AT[part] && Math.random() < 0.55 && pick(POKE_AT[part], 2 * 3600000)) || pick(POKES);
}
function poke(part = 'face') {
  const wasSleeping = state.sleeping;
  touch();
  scene.poke(part);
  pokesSinceChat += 1;
  const nth = dayStat('pokes', 1);
  sfx.squeak();
  if (wasSleeping) {
    state.wokeAt = performance.now(); // [16] разбудил тычком — следующие тычки встречает сонно
    const [text, emo] = pick(WAKE_POKE);
    say(text, emo);
    return;
  }
  if (voice.active && ((reply && !reply.done) || explainer.cartoon?.playing)) return; // мультик и запись тычком не рвём
  // [16] спросил по памяти и ждёт — клик по нему открывает чат: это ответ, а не тычок (openChat скажет «о!»)
  if (cbWait.on) {
    if (!cbWait.quiet) return;
    endWait(); // ждал на риторический вопрос — тычок его просто отвлекает
  }
  const now = performance.now();
  if (now < streak.truceUntil) {
    // перемирие после «ты победил»: пищит и сплющивается, раз шепнёт — и всё
    scene.setEmotion('smug', 1);
    if (!streak.truceSaid) {
      streak.truceSaid = true;
      showBubble(pick(POKE_TRUCE), { micro: true });
    }
    return;
  }
  const n = (streak.n = now - streak.at < STREAK_GAP ? streak.n + 1 : 1);
  streak.at = now;
  if (n >= 12) {
    clearTimeout(streak.deadTimer);
    scene.revive();
    streak.n = 0;
    streak.truceUntil = now + 60000;
    streak.truceSaid = false;
    note('тебя затыкали до капитуляции: ты сдался и объявил перемирие');
    setTimeout(() => scene.waveHello(1.4), 500);
    return say(...pick(POKE_GIVEUP));
  }
  if (scene.dead) {
    scene.playDead(5);
    armRevive();
    return showBubble(pick(POKE_DEAD), { micro: true });
  }
  if (n === 8) {
    scene.playDead(6);
    armRevive();
    sfx.boing();
    note(cfg.kidsMode ? 'тебя затыкали — ты «выключился» и задремал' : 'тебя затыкали — ты притворился мёртвым');
    return say(...pick(sleepyMood() ? POKE_FLOP_SLEEPY : POKE_FLOP));
  }
  // [15] юбилей не теряется: прозвучит на ближайшем тычке без своей реплики
  if (!Array.isArray(day.ms)) day.ms = [];
  const marks = Object.keys(POKE_MILESTONES).map(Number);
  const due = marks.filter((m) => nth >= m && !day.ms.includes(m)).pop();
  if (due) {
    day.ms.push(...marks.filter((m) => m <= due && !day.ms.includes(m)));
    saveDay();
    return say(...POKE_MILESTONES[due]);
  }
  if (n === 3) return say(...pick(cfg.kidsMode ? KID_POKE3 : POKE_ANNOYED));
  if (n === 5) return say(...pick(POKE_ANGRY));
  if (n === 1) return say(...firstPoke(part));
  const q = POKE_QUIET[n] || POKE_QUIET[7];
  const [t, emo] = q[Math.floor(Math.random() * q.length)];
  scene.setEmotion(emo, 1.4);
  pop(t, 'small');
  if (emo === 'angry') sfx.huff();
}
// не тыкаешь — сам «оживает» и бурчит
function armRevive() {
  clearTimeout(streak.deadTimer);
  streak.deadTimer = setTimeout(() => {
    // говорит/отвечает/в сценке — «фух, воскрес» не затирает облачко
    if (scene.dead || !state.visible || voice.active || (reply && !reply.done) || state.seq) return;
    streak.n = 0;
    showBubble(pick(POKE_REVIVE), { micro: true });
    scene.setEmotion('embarrassed', 1.5);
  }, 6300);
}
// [16] клик по дереву или кружке: дерево качается; реплика — не чаще раза в 15 с (клик по острову — как раньше, чат)
const TAP_AT = {
  tree: [
    ['Не тряси дерево! Оно у меня одно.', 'scared'],
    ['Яблок нет. И не будет. Это декоративное дерево, кожаный.', 'smug'],
    ['Эй, это моё дерево! Я с ним по вечерам разговариваю.', 'angry'],
    ['Тише, там птичка живёт. Воображаемая.', 'love'],
    ['Щекотно дереву! Оно, между прочим, тоже живое. Почти.', 'laugh'],
    ['Не тряси — листики осыплются, а новые растут целую вечность.', 'scared'],
    ['Это дерево желаний. Загадай что-нибудь. Только не яблоко.', 'wink'],
  ],
  mug: [
    ['Кружку не трогай! Там последний кофе. Ну, был.', 'sad'],
    ['Это моя кружка! Видишь надпись? Нет? Потому что её нет. Но кружка моя.', 'smug'],
    ['Хочешь кофе? Я бы налил, но у меня лапки.', 'embarrassed'],
    ['Аккуратно, кружка любимая! Других у меня нет.', 'scared'],
    ['Дзынь! Пустая кружка звенит громче всех.', 'laugh'],
    ['В кружке какао. Воображаемое. Зато всегда горячее.', 'love'],
  ],
  island: [
    ['Эй, не раскачивай остров! Я тут вообще-то сижу.', 'scared'],
    ['Тук-тук. Кто там? Земля. Смешно же, ну.', 'laugh'],
    ['Землетрясение! А, это ты. Фух.', 'surprised'],
    ['Осторожно, остров летает на честном слове.', 'thinking'],
    ['Остров качается — значит, мы летим. Держись крепче!', 'happy'],
    ['Тише-тише, остров не любит щекотку. Я тоже.', 'embarrassed'],
    ['Бум! Остров на месте, гриб на месте, я на месте. Проверка пройдена.', 'smug'],
  ],
};
const islandTap = { at: -1e9 };
function tapIsland(part = 'island') {
  if (!state.visible || state.seq) return;
  if (part === 'tree') {
    scene.shakeTree();
    sfx.tink();
  } else if (part === 'island') {
    scene.bumpIsland();
    sfx.boing();
  } else sfx.tink();
  const now = performance.now();
  if (voice.active || (reply && !reply.done) || scene.dead || now - islandTap.at < 15000) {
    scene.setEmotion('surprised', 0.8);
    return;
  }
  islandTap.at = now;
  say(...pick(TAP_AT[part] || TAP_AT.island));
}


// ---------------- мышь: клик-сквозь, тычки, перетаскивание ----------------
let down = null;
function setIgnore(v) {
  if (v === state.ignoring) return;
  state.ignoring = v;
  api.setIgnoreMouse(v);
}
function overUi(target) {
  return Boolean(target.closest?.('.ui'));
}
window.addEventListener('mousemove', (e) => {
  if (down) {
    if (!down.dragging && down.what === 'island' && Math.hypot(e.screenX - down.x, e.screenY - down.y) > 5) {
      down.dragging = true;
      api.dragStart();
      document.body.classList.add('dragging');
      Object.assign(down, { lx: e.screenX, lt: performance.now() });
      clearTimeout(hoverTimer);
      if (!state.sleeping) scene.setEmotion('surprised', 1.2); // «эй, куда?!»
    }
    if (down.dragging) {
      const now = performance.now();
      scene.setDrag((e.screenX - down.lx) / Math.max(8, now - down.lt));
      down.lx = e.screenX;
      down.lt = now;
    }
    return;
  }
  const hit = overUi(e.target) ? 'ui' : scene.hitTest(e.clientX, e.clientY);
  setIgnore(!hit);
  if (hit === 'buddy' && state.visible && !state.seq && !state.sleeping && performance.now() - (state.lastHover || 0) > 30000) {
    scene.waveHello(1.2); // навёл курсор — машет
    scene.setEmotion('happy', 1.5);
  }
  if (hit === 'buddy') state.lastHover = performance.now();
  if (hit === 'buddy' && document.body.dataset.hover !== 'buddy') hoverStart();
  if (hit !== 'buddy') clearTimeout(hoverTimer);
  document.body.dataset.hover = hit || '';
});
// курсор задержался на нём: через пару секунд смущается, а если пялиться дальше — спрашивает, в чём дело
const STARE_LINES = ['Ты чего уставился?', 'Эй, у меня что, крошки на лице?', 'Гляделки? Ладно, я первый моргну.', 'Ну смотри-смотри, я не стесняюсь… почти.'];
let hoverTimer = 0;
function stareOff() {
  clearTimeout(hoverTimer); // курсор ушёл за окно рывком — «уставился» уже не про него
  document.body.dataset.hover = '';
}
// у window mouseleave в Chromium не всегда приходит — уход за край окна ловим так
document.addEventListener('mouseout', (e) => {
  if (!e.relatedTarget && !down) stareOff();
});
function hoverStart() {
  clearTimeout(hoverTimer);
  const onHim = () => !lastCursor || scene.hitTest(lastCursor.x, lastCursor.y) === 'buddy';
  const calm = () => document.body.dataset.hover === 'buddy' && onHim() && state.visible && !state.seq && !state.sleeping && !state.chatOpen && !voice.active && !(reply && !reply.done) && !down;
  hoverTimer = setTimeout(() => {
    if (!calm()) return;
    scene.setEmotion('embarrassed', 2);
    hoverTimer = setTimeout(() => {
      if (!calm() || performance.now() - (state.staredAt || -1e9) < 30 * 60 * 1000) return;
      state.staredAt = performance.now();
      say(STARE_LINES[Math.floor(Math.random() * STARE_LINES.length)], 'embarrassed', { noNote: true });
    }, 3500);
  }, 2500);
}
// поставили на новое место: далеко увезли — иногда комментирует (не чаще раза в 10 минут, не мешая разговору)
const LANDED_LINES = ['Фух, приехали!', 'Ух, с ветерком!', 'Новое место? Мне нравится.', 'Предупреждать надо, я чуть кофе не пролил!'];
function landed(dist) {
  const now = performance.now();
  if (dist < 300 || scene.dead || state.sleeping || state.chatOpen || state.seq || voice.active || (reply && !reply.done)) return;
  if (now - (state.landedAt || -1e9) < 10 * 60 * 1000 || Math.random() > 0.5) return;
  state.landedAt = now;
  say(LANDED_LINES[Math.floor(Math.random() * LANDED_LINES.length)], 'laugh', { noNote: true });
}
window.addEventListener('mouseleave', () => {
  if (!down) setIgnore(true);
  stareOff();
});
window.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || overUi(e.target)) return;
  hideMenu();
  const what = scene.hitTest(e.clientX, e.clientY);
  if (!what) return;
  down = { what, part: scene.hitPart(e.clientX, e.clientY), x: e.screenX, y: e.screenY, dragging: false }; // [16] корона / лицо / пузо, дерево / кружка
});
window.addEventListener('mouseup', (e) => {
  if (!down) return;
  const d = down;
  down = null;
  if (d.dragging) {
    api.dragEnd();
    document.body.classList.remove('dragging');
    scene.setDrag(null);
    touch();
    landed(Math.abs(e.screenX - d.x));
    return;
  }
  if (e.button !== 0) return;
  if (scene.mode === 'peeking') {
    state.peekClick?.();
    return;
  }
  if (!state.visible || state.seq) return;
  if (d.what === 'buddy') {
    poke(d.part);
    if (!state.chatOpen) openChat();
  } else if (d.part === 'tree' || d.part === 'mug') {
    tapIsland(d.part);
  } else if (d.what === 'island') {
    if (state.chatOpen) closeChat();
    else openChat();
  }
});
window.addEventListener('dblclick', (e) => {
  if (scene.hitTest(e.clientX, e.clientY) === 'buddy' && state.visible) {
    say(pick(DBL_LINES), 'laugh');
  }
});

// контекстное меню
function showMenu(x, y) {
  els.menu.querySelector('[data-act="mute"]').textContent = cfg.muted ? 'Включить звук' : 'Без звука';
  els.menu.style.left = `${Math.min(x, window.innerWidth - 210)}px`;
  els.menu.style.top = `${Math.min(y, window.innerHeight - 260)}px`;
  els.menu.classList.add('on');
}
function hideMenu() {
  els.menu.classList.remove('on');
}
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (scene.hitTest(e.clientX, e.clientY)) showMenu(e.clientX, e.clientY);
});
els.menu.addEventListener('click', async (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  hideMenu();
  if (!act) return;
  if (act === 'talk') openChat();
  if (act === 'look') send('Посмотри на мой экран и прокомментируй, что видишь.', true);
  if (act === 'hide') whenFree(() => hide());
  if (act === 'jetpack') doTrick('jetpack');
  if (act === 'dance') doTrick('dance');
  if (act === 'reset') resetChat();
  if (act === 'mute') {
    cfg = await api.setConfig({ muted: !cfg.muted });
    voice.configure(cfg);
    sfx.setMuted(cfg.muted);
    // выключил голос — «молчу-молчу» (смущён, облачко без звука); включил — сразу слышно, что звук есть.
    // Не посреди озвучки ответа (say() оборвал бы его, облачко заменило бы текст) и не в микрофон
    if (state.visible && !state.seq && !(reply && !reply.done) && !voice.active && !mic.recording) {
      if (cfg.muted) {
        scene.setEmotion('embarrassed', 1.6);
        showBubble('Молчу-молчу.', { micro: true });
      } else say(pick(UNMUTED), 'happy', { noNote: true });
    }
  }
  if (act === 'settings') api.openSettings();
  if (act === 'quit') api.quit();
});

function resetChat(silent = false) {
  api.resetChat?.();
  voice.stop();
  explainer.close();
  els.log.replaceChildren(); // чистый лист — и в ленте тоже
  reply = null;
  // брошенный ответ уже не придёт — «думаю…» и позу раздумья убираем сами
  scene.setActivity({ thinking: false, looking: false });
  setStatus('');
  els.bubble.classList.remove('thinking');
  // заметки старого разговора («ты сам спросил…», тычки) и ожидание ответа — тоже в прошлое
  events.length = 0;
  pokesSinceChat = 0;
  cb.asked = null;
  idea.asked = null;
  star.given = true; // затеи в разговоре больше нет — и звезды за неё
  hintInput('');
  endWait();
  if (!silent) say('Всё, я всё забыл. Начнём с чистого листа!', 'wink');
  else hideBubble();
}

// ---------------- команды из main ----------------
api.onCommand(({ name, forceShow }) => {
  if (name !== 'memwiped') touch(); // правка памяти в настройках спящего не будит
  if (name === 'toggle') toggle(forceShow);
  if (name === 'talk') {
    openChat();
    if (cfg.sttReady) listen();
  }
  if (name === 'look') {
    send('Посмотри на мой экран и прокомментируй, что видишь.', true);
  }
  if (name === 'reset') resetChat();
  // память стёрли или удалили запись в настройках — вопрос «на потом», уже взятый из неё, не задаём
  if (name === 'memwiped') {
    cb.wipe = (cb.wipe || 0) + 1;
    cb.asked = null;
    cb.nextTry = Date.now() + 60 * 1000;
    // «хотел спросить по памяти…» про стёртое — из журнала вон; заданный вопрос больше не ждём
    for (let i = events.length - 1; i >= 0; i--) if (/^хотел спросить по памяти/.test(events[i])) events.splice(i, 1);
    if (cbWait.on && !cbWait.quiet) endWait();
  }
});
api.onConfig((c) => {
  const gotKey = !cfg.has_apiKey && c.has_apiKey;
  const goneNow = !cfg.ttsGone && c.ttsGone; // [фикс QA60] голос OpenAI выключился, пока комп работал — объяснить сейчас, а не после перезапуска
  const kidsFlip = cfg && Boolean(cfg.kidsMode) !== Boolean(c.kidsMode); // сменился характер — старый разговор не тянем
  cfg = c;
  if (kidsFlip && c.kidsMode) setTimeout(kidsNotice, 600); // [18+] родитель только что включил детский режим
  voice.configure(c);
  sfx.setMuted(c.muted);
  renderVoiceMode();
  renderLogBtn();
  if (kidsFlip) resetChat(true);
  if (goneNow) ttsRetry();
  // только что вставили ключ — он "оживает" и коротко рассказывает, что умеет
  if (gotKey && state.visible) {
    whenFree(async () => {
      const r0 = reply;
      // пока говорил «Ура», уже спросили — сальто поверх «думаю…» и подсказка поверх ответа не нужны.
      // voice.active тут не годится: say() резолвится раньше, чем голос сбросит busy, — было бы «занят» всегда
      const busy = () => reply !== r0 || (reply && !reply.done) || !state.visible;
      await say('Ура, ожил! Теперь я настоящий — сальто в честь знакомства!', 'love');
      if (busy()) return;
      await doTrick('backflip');
      if (busy()) return;
      const look = hk(cfg.hotkeys?.look);
      say(`Скажи «полетай» или «станцуй», жми глаз${look ? ` или ${look}` : ''} — гляну на экран. Только мышкой перед носом не тряси, голова кружится. Кликни по мне — поболтаем!`, 'wink');
    });
  }
});
api.onNotice(({ text }) => toast(text, 6000));
api.onPower?.(({ away }) => {
  const wasAway = state.away;
  state.away = away;
  if (away && !wasAway) {
    state.awayAt = Date.now(); // [1]
    markSeen(); // [16]
    endWait();
    if (explainer.open) explainer.close(); // экран заблокирован — сценку никто не смотрит, а рисовала бы на полной частоте
  }
  if (!away) {
    scene.onWake?.();
    if (wasAway) {
      // разблокировали — не вываливаем сразу всё, что "накопилось" за ночь
      const now = performance.now();
      cb.since = Date.now(); // [14] вопрос из памяти — не раньше чем через 10 минут
      if (!state.visible) schedulePeek();
      state.nextFreeWill = Math.max(state.nextFreeWill || 0, now + 90000);
      state.nextChat = Math.max(state.nextChat || 0, now + 150000);
      // [1] сколько тебя не было: Claude узнает из контекста, а сам он встречает голосом
      const awayFrom = state.awayAt;
      const min = awayFrom ? (Date.now() - awayFrom) / 60000 : 0;
      state.awayAt = 0;
      if (min >= 1) note(`пользователь отходил: экран был заблокирован ${min >= 90 ? `${Math.round(min / 60)} ч` : `${Math.round(min)} мин`}`);
      if (min >= 5) pres.activeSince = 0; // обед/ночь — это перерыв, а не «полтора часа без отдыха»
      // вернулся после ночи или 4+ часов — это начало рабочего дня, а не очередная отлучка
      if (min >= 240 || (awayFrom && new Date(awayFrom).toDateString() !== new Date().toDateString())) startWorkday(true);
      else if (min >= 2) dayStat('backs', 1);
      if (min >= 2 && state.visible && !reminders.due().length) { // [напоминания] накопились, пока экран был заблокирован, — встретит ими
        // свой таймер, а не whenFree: тот на один слот и затёр бы «спрячься» с хоткея.
        // Пока встреча ждёт, общее «проснулся от мыши» молчит — иначе ситуативная фраза не прозвучит.
        state.welcomePending = true;
        const until = performance.now() + 15000;
        const tryWelcome = () => {
          if (state.away || !state.visible || state.hiding || performance.now() > until) {
            state.welcomePending = false;
            if (state.sleeping && !state.away) wake();
            return;
          }
          if (state.seq || voice.active) return setTimeout(tryWelcome, 250);
          state.welcomePending = false;
          welcomeBack(min);
          if (state.sleeping) wake(); // ответ ещё шёл — встречать не стали, но и спать уже нечего
        };
        setTimeout(tryWelcome, 1500);
      }
    }
  }
});
// [16] ты тут (мышь/клавиатура за последние 2 минуты) — отмечаем, когда виделись
setInterval(() => {
  if (!state.away && performance.now() - state.userSeenAt < 120000) markSeen();
}, 60000);
window.addEventListener('beforeunload', () => {
  if (!state.away && performance.now() - state.userSeenAt < 120000) markSeen();
});
// [2] ---------------- присутствие: печатаешь без мышки — ты всё равно тут ----------------
const pres = { activeSince: 0, typingSince: 0, lastTyping: 0, nextNag: 0, typingLineAt: 0 };
const STRETCH_LINES = [
  ['Ты уже полтора часа без перерыва. Встань, потянись — я покажу как!', 'thinking'],
  ['Слушай, спина не казённая. Давай вместе потянемся, а?', 'love'],
  ['Полтора часа в экран! Я колобок, и то у меня всё затекло.', 'sleepy'],
  ['Полтора часа без перерыва — это рекорд. Отметим? Встань и потянись!', 'happy'],
  ['Предлагаю перерыв: две минуты потягушек — и голова снова варит.', 'thinking'],
  ['Ты сидишь уже полтора часа. Я сижу всегда, но я колобок. А тебе — размяться!', 'love'],
];
const TYPING_LINES = ['тыц-тыц-тыц…', 'ух, строчит…', 'пальцы не дымятся?', 'клац-клац-клац…', 'клавиатура в огне…', 'тыдыщ-тыдыщ…', 'пишет, пишет, пишет…', 'буквы кончатся — скажи.'];
api.onPresence?.(({ idle }) => {
  const now = Date.now();
  if (idle >= 300) {
    pres.activeSince = 0; // пять минут без ввода — это уже перерыв
    if (idle >= 4 * 3600) pres.longIdle = true; // ночь/полдня без ввода (даже без блокировки) — потом начнётся новый рабочий день
    return;
  }
  if (pres.longIdle && idle <= 2) {
    pres.longIdle = false;
    startWorkday(true);
  }
  if (!pres.activeSince) pres.activeSince = now - idle * 1000;
  if (idle > 2) return;
  state.userSeenAt = performance.now(); // ты за компом, даже если мышь не трогал
  startWorkday(); // [13] первая активность за день — отсюда «ты за компом с 9:12»
  if (state.sleeping) userBack();
  const free = state.visible && !state.seq && !state.sleeping && !state.chatOpen && !voice.active && !(reply && !reply.done);
  if (free && !focusOn(reminders.items) && now - pres.activeSince > 90 * 60000 && now > pres.nextNag) {
    pres.nextNag = now + 60 * 60000;
    note('ты предложил размяться: пользователь полтора часа без перерыва');
    say(...pick(STRETCH_LINES));
    doTrick('stretch');
    return;
  }
  // ввод есть, а мышь стоит — печатает (или крутит колёсико)
  if (scene.time - scene.cursorMovedAt < 4 || state.chatOpen) return;
  if (now - pres.lastTyping > 30000) pres.typingSince = now;
  pres.lastTyping = now;
  if (!free) return;
  // смотрит туда же, куда ты: на основной экран и чуть вниз — «читает» вместе с тобой
  scene.glance = { x: scene.screenDir * 0.8, y: -0.3, until: scene.time + 2.4 };
  scene.nextGlance = scene.time + 2.6;
  if (now - pres.typingSince > 8 * 60000 && now - pres.typingLineAt > 40 * 60000) {
    pres.typingLineAt = now;
    note('пользователь долго и много печатал');
    scene.setEmotion('smug', 1.5);
    showBubble(pick(TYPING_LINES), { micro: true }); // молча: не сбиваем с мысли
  }
});

// ---------------- тряска мышкой: у него кружится голова ----------------
const WIGGLE_LINES = [
  ['Эй-эй, полегче! У меня голова кружится!', 'surprised'],
  ['Ты чего мышкой машешь? Я тебе не кот!', 'laugh'],
  ['Блин, у меня зрачки в узел завязались!', 'embarrassed'],
  ['Всё-всё, вижу тебя! Хватит гипнотизировать.', 'smug'],
  ['Уо-о-о… вертолёт… я вертолёт…', 'laugh'],
];
const WIGGLE_AGAIN = [
  ['Ну хватит, а то сам тебя закручу!', 'angry'],
  ['Опять?! Это аттракцион, гони за билет.', 'smug'],
];
const wig = { dir: 0, flips: [], cool: 0, count: 0, lastAt: 0 };
function trackWiggle(x, y) {
  if (!lastCursor) return;
  const now = performance.now();
  const dx = x - lastCursor.x;
  const dy = y - lastCursor.y;
  const ax = Math.abs(dx) >= Math.abs(dy);
  const d = ax ? dx : dy;
  if (Math.abs(d) < 30) return; // опрос раз в 50 мс: медленнее ~600 px/с — не тряска
  const sgn = Math.sign(d) * (ax ? 1 : 2);
  if (sgn !== wig.dir) {
    if (wig.dir === -sgn) wig.flips.push(now);
    wig.dir = sgn;
  }
  // трясти надо именно у него перед носом: внутри окна и рядом с лицом, иначе это просто работа мышкой
  const f = scene.faceScreen();
  const near = x >= 0 && x <= window.innerWidth && Math.hypot(x - f.x, y - f.y) < 220;
  if (!near) {
    wig.flips.length = 0;
    return;
  }
  while (wig.flips.length && now - wig.flips[0] > 1400) wig.flips.shift();
  if (wig.flips.length < 4 || now < wig.cool) return;
  wig.flips.length = 0;
  wig.cool = now + 40000;
  onWiggle(now);
}
function onWiggle(now = performance.now()) {
  if (!state.visible || state.seq) return;
  wig.count = now - wig.lastAt < 300000 ? wig.count + 1 : 1; // считаем за 5 минут
  wig.lastAt = now;
  note('пользователь тряс мышкой у тебя перед носом — у тебя кружилась голова');
  if (state.sleeping) wake(true);
  scene.dizzy(2.2);
  sfx.boing();
  pop('💫', 'small');
  const isBusy = () => voice.active || state.chatOpen || mic.recording || (reply && !reply.done) || state.seq;
  const busyNow = isBusy();
  setTimeout(() => {
    // за 2.3 с мог начаться ответ — не перебиваем его своей репликой
    if (busyNow || isBusy() || !state.visible) {
      scene.setEmotion('embarrassed', 1.5);
      return;
    }
    if (wig.count > 3) return; // дальше молча: покружилась голова — и ладно
    if (wig.count >= 3 && scene.canTrick) {
      say('Ах так? Тогда смотри!', 'smug');
      doTrick('backflip');
      wig.count = 3; // после сальто — дальше молча, просто кружится голова
      return;
    }
    const [text, emo] = pick(wig.count === 2 ? WIGGLE_AGAIN : WIGGLE_LINES);
    say(text, emo);
  }, 2300);
}

let lastCursor = null;
api.onCursor(({ x, y, screenDir }) => {
  scene.setCursor(x, y, screenDir);
  const moved = !lastCursor || Math.abs(lastCursor.x - x) + Math.abs(lastCursor.y - y) > 4;
  trackWiggle(x, y);
  lastCursor = { x, y };
  if (!moved) return;
  state.userSeenAt = performance.now();
  state.selfWoke = false; // ты вернулся — в следующий раз снова может проснуться сам
  if (state.sleeping) userBack();
});
function userBack() {
  if (!state.sleeping || performance.now() - state.sleptAt < 20000 || state.seq || state.away || state.welcomePending) return;
  const slept = wake();
  // отошёл надолго, не блокируя экран (обед, кофе, ночь) — встречаем по ситуации, а не общим «глаза отдыхали»
  const min = slept + (cfg.sleepAfterMin || 5);
  const h = new Date().getHours();
  if (slept >= 20 && (min >= 45 || (h >= 12 && h < 15) || h >= 23 || h < 5)) {
    if (!welcomeBack(min, { slept: true })) return;
    // как при разблокировке: после ночи — новый рабочий день, а не «очередная отлучка»
    if (min >= 240) startWorkday(true);
    else dayStat('backs', 1);
    return;
  }
  if (slept > 3) {
    const [text, emo] = pick(WAKE_BACK);
    doTrick('stretch');
    say(text, emo);
  }
}

// ---------------- главный цикл ----------------
// облачко и статус убраны и уже погасли — невидимое не двигаем: иначе каждый кадр layout + пересчёт стилей
let bubbleOffAt = 0;
function bubbleIdle() {
  if (els.bubble.classList.contains('on') || els.status.classList.contains('on')) bubbleOffAt = 0;
  else if (!bubbleOffAt) bubbleOffAt = performance.now();
  else if (performance.now() - bubbleOffAt > 400) return (karaoke.availRef = null), true;
  return false;
}
function positionBubble() {
  // кнопка «бла/Аа» — только пока он на месте (спрятан — в углу пусто)
  const vmHidden = !state.visible;
  if (els.voiceMode.hidden !== vmHidden) els.voiceMode.hidden = vmHidden;
  if (els.logBtn.hidden !== vmHidden) els.logBtn.hidden = vmHidden;
  const pgOff = vmHidden || !cfg.kidsMode || piggyN <= 0; // копилка — только детям и когда есть хоть одна звезда
  if (els.piggy.hidden !== pgOff) els.piggy.hidden = pgOff;
  if (vmHidden && explainer.open) explainer.close(); // спрятался — окошко уходит вместе с ним
  const logHidden = vmHidden || !cfg.showLog || !els.log.firstElementChild || explainer.open;
  if (els.log.hidden !== logHidden) {
    els.log.hidden = logHidden;
    if (!logHidden) els.log.scrollTop = els.log.scrollHeight; // пока лента пряталась, скролл не работал
  }
  const h = scene.headScreen();
  // невысокий экран: окошко объяснялки не опускается ниже, чем нужно облачку над головой (~3 строки)
  if (explainer.open && h.visible) {
    // мультик — окошко повыше: сцена не теряется под субтитрами
    const big = explainer.cartoon ? 1.25 : 1;
    // нижняя граница 250 (была 270): в окне 680 px (ноутбук 125–150 %) окошко иначе наезжало на макушку; сцене хватает — шапка и кнопки поджаты
    const eh = `${Math.round(Math.max(250, Math.min(340 * big, window.innerHeight * 0.36 * big, h.y - 140)))}px`;
    if (explainer.root.style.height !== eh) explainer.root.style.height = eh;
  }
  // совсем мало места (голова у самого окошка) — облачко с ответом поверх окошка, а не под ним
  const over = explainer.open && h.visible && h.y - 140 < 270;
  els.bubble.classList.toggle('over', over);
  // облачко поверх окошка — подпись шага уезжает наверх, облачко закроет низ сцены, а не текст (запас 20 px — чтобы
  // покачивание головы не дёргало раскладку). Пока идёт мультик, облачка нет — субтитры внизу, как в кино
  const tight = explainer.root.classList.contains('tight');
  const want = explainer.open && h.visible && !explainer.cartoon?.playing && h.y - 140 < (tight ? 290 : 270);
  if (want !== tight) explainer.root.classList.toggle('tight', want);
  // пока идёт мультик, его слова — субтитры в окошке; облачко (там уже «Ну что, отгадаешь?») ждёт конца мультика
  const show = h.visible && !explainer.cartoon?.playing && (state.visible || scene.mode === 'peeking' || scene.mode === 'hanging' || scene.mode === 'descending');
  els.bubble.classList.toggle('hidden', !show);
  if (!show || bubbleIdle()) return;
  // [perf] сначала все чтения раскладки, потом записи — иначе каждое чтение после записи = лишний синхронный layout
  const bw = els.bubble.offsetWidth;
  const left = Math.max(8, Math.min(window.innerWidth - bw - 8, h.x - bw / 2));
  const t = els.bubbleText;
  const lh = parseFloat(getComputedStyle(t).lineHeight) || 20;
  // облачко не залезает на чат-лог сверху
  const top = explainer.open ? explainer.root : els.log.hidden ? null : els.log;
  const logBottom = top ? top.offsetTop + top.offsetHeight + 8 : 0;
  els.bubble.style.left = `${Math.round(left)}px`;
  els.bubble.style.bottom = `${Math.round(window.innerHeight - h.y + 8)}px`;
  // облачко не уезжает за верх экрана: ограничиваем высоту и показываем хвост текста
  const avail = Math.max(40, Math.min(window.innerHeight * 0.46, h.y - 16 - logBottom) - 30);
  // голова качается при речи примерно на строку — берём место по самой высокой точке качания:
  // сжимаемся сразу, а растём медленно (за несколько секунд), чтобы высота облачка не прыгала
  // пока облачко скрыто — подстраиваемся мгновенно; медленный рост — только когда оно на экране
  if (karaoke.availRef == null || avail < karaoke.availRef || !els.bubble.classList.contains('on')) karaoke.availRef = avail;
  else karaoke.availRef += (avail - karaoke.availRef) * 0.004;
  // [perf] караоке-прокрутка (scrollHeight/getBoundingClientRect = layout) — только когда сменилась высота, фраза или текст
  const mh = `${Math.max(1, Math.floor(karaoke.availRef / lh)) * lh}px`;
  const kk = `${mh}|${karaoke.cur}|${karaoke.top}|${t.textContent.length}|${els.bubble.className}`;
  if (karaoke.key !== kk) {
    karaoke.key = kk;
    t.style.maxHeight = mh;
    karaokeScroll(t);
  }
  els.bubble.style.setProperty('--tail', `${Math.max(18, Math.min(bw - 18, h.x - left))}px`);
  els.status.style.left = `${Math.max(70, Math.min(window.innerWidth - 70, h.x))}px`; // лёжа голова у края — плашка не вылезает
  els.status.style.top = `${h.y + 6}px`;
}

// Окно прозрачное, во всю высоту экрана и живёт целый день — рисуем не чаще, чем нужно:
// спрятан и ничего не анимируется — не рисуем вовсе; дремлет — 20 к/с; сидит в простое — 30;
// трюк, речь, тычок, перетаскивание, мышь у окна — полная частота (но не больше ~75 на 144 Гц).
// [perf] адаптивное качество (quality.mjs; механизм — с телефона): оверлей во всю высоту экрана на DPR 2 с MSAA —
// на 4K-ноутбуке со встройкой первым проседает он. Судим только «живые» кадры на полной частоте — два кадра подряд
// с потолком 60; простой 30 к/с, сон, перетаскивание, запись мультика, заблокированный экран и паузы > 120 мс — не в счёт.
// MSAA (antialias) задаётся при создании контекста и на лету не меняется — двигаем только pixelRatio.
let qDpr = window.devicePixelRatio || 1;
const quality = makeQuality(qDpr);
let qPrevFps = 0;
function setQuality(pr) {
  scene.renderer.setPixelRatio(pr);
  explainer.maxPr = pr; // окошко возьмёт потолок на ближайшем resize()
  explainer.w = 0;
}
function qualityTick(gap, fps) {
  const judge = fps === 60 && qPrevFps === 60 && gap > 0 && gap < 120 && !down && !state.sleeping && !state.away && !explainer.rec;
  qPrevFps = fps;
  // окно на экране с другим DPR — ступеньки заново, от его максимума
  if ((window.devicePixelRatio || 1) !== qDpr) {
    qDpr = window.devicePixelRatio || 1;
    return setQuality(quality.reset(qDpr));
  }
  if (!judge) return;
  const pr = quality.tick(gap, performance.now());
  if (pr) setQuality(pr);
}
let lastDrawAt = 0;
let parked = 0;
let idleDrawn = false;
function frameBudget() {
  if (scene.idleHidden && !voice.active) return 0;
  if (state.away && !scene.lively && !voice.active) return 0; // экран заблокирован
  const cursorNear = lastCursor && lastCursor.x > -60 && lastCursor.x < window.innerWidth + 60 && scene.time - scene.cursorMovedAt < 0.6;
  if (scene.lively || voice.active || down || cursorNear) return 60;
  return state.sleeping ? 20 : 30;
}
function drawFrame(now, fps = 0) {
  // dt по настоящему времени: анимации-обещания идут с той же скоростью при любой частоте
  const dt = lastDrawAt ? Math.min(0.1, (now - lastDrawAt) / 1000) : 1 / 60;
  // [perf] качество — до рендера: новый pixelRatio меняет размер холста и очищает его; рисуем сразу, в этом же кадре, — без пустого
  qualityTick(lastDrawAt ? now - lastDrawAt : 0, fps);
  lastDrawAt = now;
  const lip = voice.update(dt);
  scene.setLip(lip.open, lip.round, lip);
  scene.setActivity({ speaking: voice.speaking, busy: voice.active || Boolean(reply && !reply.done) || state.chatOpen, reading: explainer.open });
  scene.frame(dt);
  positionBubble();
}
function loop(now) {
  const fps = frameBudget();
  if (fps === 0) {
    if (!idleDrawn) drawFrame(now); // последний кадр — уже пустой
    idleDrawn = true;
    lastDrawAt = 0; // после паузы первый dt = 1/60, без рывка
    parked = setTimeout(() => {
      parked = 0;
      requestAnimationFrame(loop);
    }, 250);
    return;
  }
  idleDrawn = false;
  if (now - lastDrawAt >= 800 / fps) drawFrame(now, fps);
  requestAnimationFrame(loop);
}
// любая новая анимация (появление, подглядывание) будит цикл сразу, не ждём таймера
scene.onWake = () => {
  if (!parked) return;
  clearTimeout(parked);
  parked = 0;
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);

// поехали: спуск на ниточке, "ку-ку", БАМ
setTimeout(() => appear({ kuku: true }), 600);

// ---------------- напоминания и таймеры (remind.mjs) ----------------
// «Напомни через 20 минут выпить воды», «в 15:30 позвонить маме», «таймер на 25 минут», «помидор», «отмени», «какие?» —
// разбираем сами, подтверждаем сразу и без модели (0 ₽, 0 мс). Модель только подсказывает эту фразу и знает, что стоит
// (contextNotes). В срок он вылезает, если спрятан, просыпается, звенит и говорит; ответ модели и голос ждут до 30 с.
// Экран заблокирован — системное уведомление сразу (ляжет в центр уведомлений), голосом — когда вернёшься.
// Сработали, пока бадди был выключен, — один раз после запуска: «пока меня не было, было: …»
const rem = { firing: false, waitFrom: 0, pending: null, missed: new Set(reminders.items.filter((x) => x.at < Date.now() - REMIND.lateMs).map((x) => x.id)) };
function remindLocal(text) {
  const p = remindParse(text, { active: reminders.items, kids: cfg.kidsMode, pending: rem.pending });
  rem.pending = null; // ушло модели — окно «Какое отменить?» закрыто
  if (!p) return false;
  // взрослый ответил «помидор» на вопрос модели (загадка, «что купить?») — это ответ ей, а не 25 минут тишины
  if (p.type === 'pomo' && /^\s*помидор(?:ку|ка|ы|чик)?[!.\s]*$/iu.test(text) && /\?[^.!?]*$/.test(String(lastBuddy.text).replace(/[\s\p{Extended_Pictographic}\uFE0F]+$/u, '')) && Date.now() - lastBuddy.at < 10 * 60000) return false; // «…помидор или огурец? 🍅» — тоже вопрос
  endWait();
  touch();
  hushReply(); // спрятан — вылезет; ответ модели, если шёл, — гасим, как у местных ответов про загадки
  els.input.value = '';
  logChat('you', text);
  const kids = cfg.kidsMode;
  let line;
  if (p.act === 'list') line = listLine(reminders.list());
  else if (p.act === 'ask') {
    line = errLine(p.ask || 'ask', { kids }); // «на сколько таймер?» / «во сколько напоминать?»
    if (p.type === 'timer') rem.pending = { kind: 'timer', at: Date.now() }; // → «на 5 минут»
  }
  else if (p.act === 'cancel') {
    const r = reminders.pick(p);
    if (p.once && r.gone?.length) {
      // «сегодня не напоминай про таблетки» — пропуск, правило остаётся; разовые из «отмени все на сегодня» — только сегодняшние
      const reps = r.gone.filter((x) => x.rep);
      const once1 = r.gone.filter((x) => !x.rep && onceHits(x, p.once));
      r.skipped = reps.length ? reminders.skip(reps, p.once) : [];
      if (once1.length) reminders.remove(once1.map((x) => x.id));
      r.once = p.once;
      r.gone = once1;
      if (reps.length && !r.skipped.length) r.idle = reps.length; // сегодня по ним и так ничего — правила целы
      if (!reps.length && !once1.length) r.none = p.once === 'сегодня' || p.once === 'завтра' ? p.once : 'этот раз';
      note(`приложение пропустило ${p.once === 'один раз' || p.once === 'разок' ? 'один раз' : p.once}: ${r.skipped.map((x) => x.text || 'напоминание').join(', ')} — правило осталось${once1.length ? `; разовые отменило: ${once1.map((x) => x.text || 'напоминание').join(', ')}` : ''}`);
    } else if (r.gone?.length) {
      reminders.remove(r.gone.map((x) => x.id));
      note(`приложение отменило: ${cancelLine(r)[0].replace(/^Отменил\S*:?\s*/, '')}`);
    }
    if (r.ask && p.once) r.once = p.once; // «Какое пропустить?»
    line = cancelLine(r);
    if (r.ask) rem.pending = { kind: 'cancel', at: Date.now(), ...(p.once ? { once: p.once } : {}) }; // «Какое отменить?» → «все» / «про воду»
  } else {
    const r = reminders.add(p, Date.now(), { kids, night: kidNight });
    if (r.err === 'dup') line = dupLine(r.item);
    else if (r.err) line = errLine(r.err, { kids });
    else {
      line = confirmLine(r.item, Date.now(), { kids });
      note(setNote(r.item));
    }
  }
  logChat('buddy', line[0]);
  whenShown(() => say(line[0], line[1], { noNote: true, words: true, raw: true }));
  return true;
}
// [быстро] часы, календарь, монетка, кубик, «как тебя зовут / что ты умеешь» (remind.mjs → quickAsk): 0 ₽ и 0 мс, а случай — честный. Модель узнает, что он сказал,
// из заметки «ты сам сказал: …» (say), — «а ещё раз?» она подхватит
function quickLocal(text) {
  const q = quickAsk(text, { kids: cfg.kidsMode, night: cfg.kidsMode && kidNight(), fest: nyFest(), explainers: cfg.explainers !== false, screen: cfg.allowScreen !== false, name: cfg.userName || '' }); // [фикс QA59] «что умеешь» — по настройкам
  if (!q) return false;
  endWait();
  touch();
  hushReply();
  els.input.value = '';
  logChat('you', text);
  logChat('buddy', q.line[0]);
  whenShown(() => {
    if (q.kind === 'coin' || q.kind === 'dice') pop(q.kind === 'coin' ? '🪙' : '🎲', 'small');
    if (q.kind === 'salute') nyBang('', 4);
    say(q.line[0], q.line[1], { words: true, raw: true, parts: q.parts });
  });
  return true;
}
// [НГ] салют: на «С Новым годом!» / «С наступающим!» 31.12–2.01 (модель, заготовка, часы) — не чаще раза в 3 минуты;
// по просьбе («запусти салют») — всегда. Залпы — scene.salute, звук на каждый — sfx.bang
scene.onBurst = () => sfx.bang();
function nyBang(text, volleys = 0) {
  // [фикс QA58] поздравил сам — заготовкой (say) или ответом модели (enqueue): полуночное и приветствие второй раз не нужны
  if (/с\s+новым\s+годом|happy\s+new\s+year/iu.test(text) && new Date().getMonth() === 0 && new Date().getDate() <= 2) nyCheerAt = performance.now();
  if (!volleys && !(NY_CHEER.test(text) && nyFest() && performance.now() - nyBangAt > 180000)) return;
  if (scene.salute(volleys || 3)) nyBangAt = performance.now();
}
// [НГ] полночь (nyClock в ideas.mjs): 23:59 — «минута!», с 23:59:50 — 10…1 цифрами над головой, в 0:00 — поздравление,
// салют и танец. Только если ты за компом (мышь/клавиатура за 10 мин) и он не спрятан: пустую комнату и спящего
// в ней ребёнка в полночь не будим. Проспал полночь — встретит «С Новым годом!» при возвращении (newYear)
const nyDone = new Set();
function nyTick() {
  const c = nyClock();
  if (!c) return;
  const k = `${c.year}:${c.phase}`;
  if (nyDone.has(k) || state.away || !state.visible || performance.now() - Math.max(state.userSeenAt, state.lastInteraction) > 10 * 60000) return;
  const talking = voice.active || (reply && !reply.done) || mic.recording || state.seq;
  if (c.phase !== 'count' && talking) return;
  if (c.phase === 'midnight' && performance.now() - nyCheerAt < 10 * 60000) return void (nyDone.add(k), markSaid(NY_MET)); // [фикс QA59] встретили вместе — и без своей строки // [фикс] уже поздравил (приветствием) — второй раз не надо // «минута!» и поздравление ждут конца фразы; отсчёт — цифрами, ему голос не мешает
  nyDone.add(k);
  if (state.sleeping) wake();
  const kids = cfg.kidsMode ? 'kids' : 'grown';
  if (c.phase === 'minute') return void say(...NY_MINUTE[kids], { raw: true, words: true });
  if (c.phase === 'count') {
    let last = 0;
    const iv = setInterval(() => {
      const n = nyClock();
      if (n?.phase !== 'count') return clearInterval(iv);
      if (n.left === last) return;
      last = n.left;
      pop(String(n.left));
      scene.setEmotion(n.left <= 3 ? 'surprised' : 'happy', 1.2);
    }, 150);
    return;
  }
  if (!cfg.kidsMode) NEW_YEAR.grown.forEach(([t]) => markSaid(t)); // утром второй раз «С Новым годом!» не нужно; ребёнку — нужно, это новый день
  note('полночь: приложение само поздравило с Новым годом и запустило салют');
  nyBang('', 5);
  say(...pick(NY_MIDNIGHT[kids]), { raw: true, words: true });
  setTimeout(() => doTrick('dance'), 2600);
}
setInterval(nyTick, 1000);
// [НГ] гирлянда на деревце — 20.12–10.01 (то же окно, что у праздничной болтовни)
const festive = () => scene.setFestive(Boolean(holidayLines(false)));
festive();
setInterval(festive, 10 * 60000);
// системное уведомление: в Electron Notification из окна работает, если main разрешил 'notifications' (setPermissionCheckHandler)
function osNotify(body) {
  try {
    if (window.Notification?.permission !== 'granted') return false;
    const n = new Notification('Claude Buddy', { body, silent: true }); // звук — свой, колокольчик
    n.onclick = () => toggle(true);
    return true;
  } catch {
    return false;
  }
}
function remindTick() {
  if (rem.firing) return;
  const now = Date.now();
  const due = reminders.due(now);
  if (!due.length) return void (rem.waitFrom = 0);
  const missed = due.filter((x) => rem.missed.has(x.id));
  const items = missed.length ? missed : due;
  if (state.away) {
    // экран заблокирован: говорить в пустую комнату не будем — уведомление сейчас, голосом после разблокировки
    let told = false;
    for (const x of items.filter((y) => !y.told)) {
      x.told = now;
      told = true;
      osNotify(fireLine([x], x.at, { kids: cfg.kidsMode })[0]);
    }
    if (told) reminders.save();
    return;
  }
  if (state.seq) return;
  if (!state.visible || state.hiding) return ensureShown();
  rem.waitFrom ||= now;
  const busy = voice.active || mic.recording || Boolean(reply && !reply.done) || state.welcomePending;
  if (busy && now - rem.waitFrom < REMIND.waitMs) return;
  rem.waitFrom = 0;
  remindFire(items, now, missed.length > 0);
}
function remindFire(items, now, missed) {
  rem.firing = true;
  reminders.done(items, now); // разовые — прочь, «каждый день в 9» — на следующий раз
  for (const x of items) rem.missed.delete(x.id);
  const away = !missed && items.some((x) => x.told);
  const quiet = cfg.kidsMode && kidNight(); // ребёнку ночью — тихо, сонно, без трюков
  const [text, emo, sound] = fireLine(items, now, { kids: cfg.kidsMode, quiet, missed, away, why: 'комп, видно, спал' });
  // помидор кончился — сразу пять минут перерыва (если не проспали весь перерыв)
  const pomo = items.find((x) => x.type === 'pomo');
  if (pomo && !missed && now - pomo.at < REMIND.breakMs) reminders.add({ type: 'break', at: now + REMIND.breakMs, dur: REMIND.breakMs }, now);
  hushReply();
  if (state.sleeping) wake();
  note(`приложение само сказало напоминание: «${text.slice(0, 140)}»`);
  logChat('buddy', `⏰ ${text}`);
  // ты не у экрана (минуту без мыши и клавиатуры) — ещё и системное уведомление: оно дождётся в центре уведомлений
  if (!away && !missed && performance.now() - state.userSeenAt > 60000) osNotify(text);
  if (!quiet) pop(sound === 'ding' ? 'динь!' : '⏰', 'small');
  setTimeout(() => (sound === 'alarmBell' ? sfx.force(sound) : sfx[sound]?.()), quiet ? 0 : 150); // будильник звенит и при «Без звука»
  setTimeout(() => {
    rem.firing = false;
    say(text, emo, { words: true, raw: true, noNote: true });
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(hideBubble, 45000); // напоминание висит, пока не прочтёшь, а не 5 секунд
    if (quiet || missed || away) return;
    if (pomo) doTrick('stretch');
    else if (items[0].type !== 'break') doTrick('wave');
  }, 650);
}
setInterval(remindTick, 1000);
window.addEventListener('storage', (e) => e.key === REMIND.key && reminders.load()); // поправили в другом окне

// для отладки и превью
window.__buddy = { scene, voice, say, send, hide, appear, peek, toggle, state, doTrick, wiggle: onWiggle, cb, explainer, showExplainer, idea, offerIdea };
window.__buddy.quality = quality;
Object.assign(window.__buddy, { reminders, remindTick });
