// Голос: озвучка через системный синтезатор (на Windows — голоса SAPI, есть русские Irina/Pavel),
// липсинк по границам слов, и запись микрофона с автоостановкой по тишине.

const VOWEL_OPEN = {
  а: [1, 0], я: [0.95, 0], a: [1, 0],
  о: [0.85, 1], ё: [0.8, 0.8], o: [0.85, 1],
  у: [0.45, 1], ю: [0.5, 0.9], u: [0.45, 1], w: [0.4, 1],
  э: [0.7, 0], е: [0.65, 0], e: [0.65, 0],
  и: [0.45, 0], ы: [0.5, 0], i: [0.45, 0], y: [0.45, 0],
};
const CLOSED = new Set(['м', 'б', 'п', 'm', 'b', 'p', 'в', 'ф', 'v', 'f']);

function visemesFor(word) {
  const out = [];
  for (const ch of word.toLowerCase()) {
    if (VOWEL_OPEN[ch]) out.push(VOWEL_OPEN[ch]);
    else if (CLOSED.has(ch)) out.push([0.02, 0]);
    else if (/[\p{L}\p{N}]/u.test(ch)) out.push([0.22, 0]);
  }
  return out;
}

// ---------- голос под эмоцию ----------
const WIN = typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent);
// p — сдвиг высоты (шаг SAPI = 0.1), r — шаги скорости, v — множитель громкости
const PROSODY = {
  neutral: { p: 0, r: 0, v: 1 },
  happy: { p: 0.1, r: 0, v: 1 },
  laugh: { p: 0.2, r: 1, v: 1 },
  surprised: { p: 0.3, r: 0, v: 1 },
  sad: { p: -0.2, r: -1, v: 0.8 },
  angry: { p: -0.1, r: 1, v: 1 },
  thinking: { p: -0.1, r: -1, v: 0.9 },
  love: { p: 0.1, r: -1, v: 0.85 },
  smug: { p: -0.1, r: -1, v: 1 },
  sleepy: { p: -0.3, r: -2, v: 0.6 },
  scared: { p: 0.3, r: 1, v: 0.9 },
  embarrassed: { p: 0.1, r: 0, v: 0.7 },
  wink: { p: 0.1, r: 0, v: 1 },
};
// Chromium на Windows квантует скорость SAPI: шаг = trunc(10*log10(rate)). Нейтральная фраза звучит как раньше.
function stepRate(base, steps) {
  if (!WIN) return Math.min(2, Math.max(0.5, base * 1.12 ** steps));
  const st = Math.trunc(10 * Math.log10(base)) + steps;
  return Math.min(4, Math.max(0.3, 10 ** ((st + Math.sign(st) * 0.05) / 10)));
}
// пауза после фразы — по последнему знаку
function pauseAfter(text, emotion) {
  const t = text.trim();
  let ms = 120;
  if (/(…|\.\.\.)["»)]?$/.test(t)) ms = 420;
  else if (/\?["»)]?$/.test(t)) ms = 220;
  else if (/!["»)]?$/.test(t)) ms = 160;
  else if (/,$/.test(t)) ms = 40;
  return emotion === 'sleepy' || emotion === 'sad' ? ms * 1.5 : ms;
}

// [голос] русский системный голос читает латиницу и сокращения как попало: «Claude» — «клауде», «т. е.» — «тэ е»,
// «YouTube» — «йоутубе». С 06.01.2027 (OpenAI TTS выключат) им говорит почти каждый — подставляем, как сказал бы человек.
// Только для speechSynthesis: облачко, память и нейроголос видят исходный текст
const SAY_AS = [
  ['Claude Code', 'Клод Код'], ['Claude', 'Клод'], ['Anthropic', 'Антропик'], ['Buddy', 'Бадди'], ['ChatGPT', 'Чат Джи-Пи-Ти'], ['OpenAI', 'Оупен-Эй-Ай'], ['ElevenLabs', 'Элевен Лабс'],
  ['YouTube', 'Ютуб'], ['Minecraft', 'Майнкрафт'], ['Roblox', 'Роблокс'], ['Brawl Stars', 'Бравл Старс'], ['TikTok', 'Тикток'], ['LEGO', 'Лего'], ['Lego', 'Лего'], ['Pokemon', 'Покемон'], ['Pokémon', 'Покемон'],
  ['Telegram', 'Телеграм'], ['WhatsApp', 'Вотсап'], ['Google', 'Гугл'], ['iPhone', 'Айфон'], ['iPad', 'Айпад'], ['Android', 'Андроид'], ['Windows', 'Виндоус'], ['macOS', 'Мак-О-Эс'],
  ['Wi-Fi', 'вай-фай'], ['WiFi', 'вай-фай'], ['Bluetooth', 'блютус'], ['GitHub', 'Гитхаб'], ['Python', 'Пайтон'], ['JavaScript', 'Джаваскрипт'], ['TypeScript', 'Тайпскрипт'], ['Excel', 'Эксель'],
  ['email', 'имейл'], ['e-mail', 'имейл'], ['OK', 'окей'], ['Ok', 'окей'], ['ok', 'окей'], ['API', 'эй-пи-ай'], ['JSON', 'джейсон'], ['PDF', 'пэ-дэ-эф'], ['USB', 'ю-эс-би'], ['AI', 'эй-ай'],
];
const SAY_RE = new RegExp(`(?<![\\w/\\\\@-])(?:${SAY_AS.map(([w]) => w).join('|')})(?![\\w/\\\\@]|-[A-Za-z\\d])`, 'gu'); // [фикс QA58] «AI-модель», «Python-скрипт» — тоже; «Windows-10», «Wi-Fi» — как были; пути («src/OK/», «C:\\Windows\\») не трогаем // спецсимволов в словах нет; длинное раньше короткого
const SAY_MAP = new Map(SAY_AS);
// «1 градус», «3 градуса», «25 градусов»
const plural = (n, one, few, many) => {
  if (/[.,]/.test(n)) return few; // «0,5 градуса»
  const d = Math.abs(Math.trunc(Number(String(n).replace(',', '.')))) % 100;
  return d % 10 === 1 && d !== 11 ? one : d % 10 >= 2 && d % 10 <= 4 && (d < 12 || d > 14) ? few : many;
};
const NB = '(?<![\\p{L}\\p{N}])'; // граница слова для кириллицы (\b её не видит)
const ABBR = [
  [new RegExp(`${NB}т\\.\\s?е\\.(?![\\p{L}]\\.)`, 'giu'), 'то есть'], // [фикс QA58] не внутри «т.к.р.»
  [new RegExp(`${NB}т\\.\\s?к\\.(?![\\p{L}]\\.)`, 'giu'), 'так как'],
  // [фикс QA58] «…и т.д. Потом …» — точка сокращения была и концом предложения: без неё голос не делал паузу
  [new RegExp(`${NB}и\\s+т\\.\\s?д\\.(?=(["»)]?(?:\\s+\\p{Lu}|\\s*$))|)`, 'gu'), 'и так далее'],
  [new RegExp(`${NB}и\\s+т\\.\\s?п\\.(?=(["»)]?(?:\\s+\\p{Lu}|\\s*$))|)`, 'gu'), 'и тому подобное'],
  [new RegExp(`${NB}и\\s+др\\.(?=(["»)]?(?:\\s+\\p{Lu}|\\s*$))|)`, 'gu'), 'и другие'],
  [new RegExp(`${NB}напр\\.`, 'gu'), 'например'],
  [new RegExp(`${NB}([Кк])хм(?![\\p{L}])`, 'gu'), '$1хэм'], // «Кхм-кхм…»: слово без гласной синтезатор может прочитать по буквам
];
// что системный синтезатор прочитал бы вслух мусором: эмодзи (iPhone говорит «улыбающееся лицо», «праздничная хлопушка»),
// стрелки («стрелка вправо»), остатки markdown (**), маркеры списков, смайлики из скобок. Нейроголос чистит своё в main (tts.clean)
export function speakable(text, ru = true) {
  let s = String(text || '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]/gu, '')
    .replace(/\s*[\u2190-\u21FF\u27F0-\u27FF\u2900-\u297F]+\s*/g, ' — ')
    .replace(/(\d)\s*[*×]\s*(?=\d)/g, '$1 на ') // «2*3» — «два на три», а не «два звёздочка три»
    .replace(/[*•]+/g, '')
    .replace(/(^|\s)[:;=]-?[)(DPР]+(?=[\s,.!?…]|$)/gu, '$1'); // :) ;-) :D
  if (!s.includes('(')) s = s.replace(/\){2,}/g, ''); // «привет)))» — смайлик, а не «скобка-скобка-скобка»
  if (ru) {
    s = s
      .replace(/(-?\d+(?:[.,]\d+)?)\s*°(?:\s*[CС](?![\p{L}]))?/gu, (_, n) => `${n} ${plural(n, 'градус', 'градуса', 'градусов')}`)
      .replace(/(\d+(?:[.,]\d+)?)\s*км\/ч/gu, (_, n) => `${n} ${plural(n, 'километр', 'километра', 'километров')} в час`)
      .replace(/≈\s*/g, 'примерно ')
      .replace(/±\s*/g, 'плюс-минус ')
      .replace(SAY_RE, (w) => SAY_MAP.get(w) ?? w);
    for (const [re, to] of ABBR) {
      s = s.replace(re, (m, ...g) => {
        if (to.includes('$1')) return to.replace('$1', g[0]);
        const w = /^[А-ЯЁ]/u.test(m) ? to[0].toUpperCase() + to.slice(1) : to; // «Т. е.» — «То есть»
        return typeof g[0] === 'string' ? `${w}.` : w; // конец предложения — точку оставляем
      });
    }
  }
  return s
    .replace(/\s+[—–]\s+/g, ', ') // тире посреди фразы — пауза: запятую держат паузой все синтезаторы, тире — не все
    .replace(/([,!?.…])(\s*,)+/g, '$1') // «ура!, …», «так, , …» — лишняя запятая
    .replace(/^\s*[—,]\s*/, '')
    .replace(/\s+([,.!?…])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
// [голос] длинная фраза — кусками до ~120 знаков (≈ 8–10 с): Chrome обрывает сетевой «Google русский» на ~15 с и не шлёт end,
// SAPI и iOS на длинных тоже подвисают. Режем по запятой/точке с запятой/двоеточию/тире, иначе по пробелу
function splitLong(text, max = 120) {
  const out = [];
  let rest = text.trim();
  while (rest.length > max) {
    const win = rest.slice(0, max + 1);
    let cut = -1;
    for (const [s, o] of [[', ', 0], ['; ', 0], [': ', 0], [' — ', 1], [' – ', 1]]) {
      const i = win.lastIndexOf(s);
      if (i >= 0) cut = Math.max(cut, i + o);
    }
    if (cut < max * 0.4) {
      // по пробелу — но не внутри «8 100 000» (цифра-пробел-три цифры); нет такого — по любому пробелу
      cut = -1;
      for (let i = win.length - 1; i > 0; i--) if (win[i] === ' ' && !(/\d$/.test(win.slice(0, i)) && /^\d{3}(?!\d)/.test(rest.slice(i + 1)))) { cut = i; break; }
      if (cut < 20) cut = win.lastIndexOf(' ');
    }
    if (cut < 20) {
      // пробелов нет (длинная ссылка) — не рвём слово: до ближайшего пробела дальше
      const sp = rest.indexOf(' ', max);
      cut = sp > 0 ? sp : rest.length - 1;
    }
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

// ---------- выбор системного голоса ----------
// живые выше: премиум/улучшенные (iOS/macOS), нейросетевые, Google; «компактные» и голоса-шутки/Eloquence — в самый низ.
// Только ранжирование внутри языка: если других нет, берём и компактный
const JOKE_RE = /compact|eloquence|novelty|grandma|grandpa|\beddy\b|\bflo\b|\breed\b|rocko|sandy|shelley|bubbles|zarvox|whisper|bells|organ|trinoids|jester|superstar|wobble|boing|bahh|cellos|albert|\bfred\b|junior|kathy|ralph/i;
export function voiceScore(v) {
  const id = `${v.name} ${v.voiceURI || ''}`;
  let s = 0;
  if (/premium|высок/i.test(id)) s += 60;
  else if (/enhanced|улучш/i.test(id)) s += 50;
  if (/neural|natural|siri/i.test(id)) s += 45;
  if (/google/i.test(id)) s += 35; // «Google русский» (Chrome, Android) — сетевой, но живой
  if (/milena|yuri|katya|svetlana|dariya/i.test(id)) s += 10;
  if (/irina/i.test(id)) s += 5; // Windows: Ирина мягче Павла
  if (JOKE_RE.test(id)) s -= 100;
  if (v.localService) s += 2;
  return s;
}
const POOR_SCORE = 30; // ниже — «робот»: один раз подскажем, как поставить живой голос

// ---------- «бла-бла»: мультяшная речь слогами вместо синтезатора ----------
// semi — сдвиг высоты в полутонах, speed — темп, vol — громкость
const BABBLE = {
  neutral: { semi: 0, speed: 1, vol: 1 },
  happy: { semi: 2, speed: 1.05, vol: 1 },
  laugh: { semi: 4, speed: 1.2, vol: 1 },
  surprised: { semi: 5, speed: 1, vol: 1 },
  sad: { semi: -4, speed: 0.8, vol: 0.75 },
  angry: { semi: -2, speed: 1.2, vol: 1.1 },
  thinking: { semi: -1, speed: 0.85, vol: 0.85 },
  love: { semi: 2, speed: 0.9, vol: 0.85 },
  smug: { semi: -1, speed: 0.9, vol: 1 },
  sleepy: { semi: -5, speed: 0.7, vol: 0.6 },
  scared: { semi: 5, speed: 1.25, vol: 0.9 },
  embarrassed: { semi: 2, speed: 1, vol: 0.7 },
  wink: { semi: 2, speed: 1, vol: 1 },
};
// гласная задаёт «цвет» слога: а/о повыше и шире рот, у/ы пониже
const VOWEL_SEMI = { а: 1, я: 2, a: 1, о: 0, ё: 1, o: 0, у: -2, ю: -1, u: -2, э: 1, е: 2, e: 2, и: 3, ы: -1, i: 3, y: 1 };
function syllables(text) {
  const out = [];
  const words = text.match(/[\p{L}\p{N}'-]+|[,;:—–]/gu) || [];
  for (const w of words) {
    if (/^[,;:—–]$/.test(w)) {
      if (out.length) out[out.length - 1].gap += 0.12; // запятая — короткая пауза
      continue;
    }
    const before = out.length;
    for (const ch of w.toLowerCase()) {
      if (VOWEL_OPEN[ch]) out.push({ open: VOWEL_OPEN[ch][0], round: VOWEL_OPEN[ch][1], semi: VOWEL_SEMI[ch] || 0, gap: 0 });
    }
    // слово без гласных (цифры, «хм», «пф») — один слог
    if (out.length === before) out.push({ open: 0.35, round: 0, semi: 0, gap: 0 });
    out[before].w = out.length - before; // [кивки] слогов в слове: у длинного кивок на первом
    out[out.length - 1].gap += 0.05; // между словами
  }
  return out;
}

export class Voice {
  constructor() {
    this.synth = window.speechSynthesis || null;
    this.voices = [];
    // mode: 'babble' — «бла-бла» писками (по умолчанию), 'tts' — настоящий голос системы
    this.cfg = { muted: false, mode: 'babble', voiceName: '', voicePitch: 1.3, voiceRate: 1.08, voiceVolume: 1, language: 'ru', ttsReady: false, kidsMode: false };
    // нейроголос (комп): neural(text, {emotion}) → {ok, audio: ArrayBuffer, code}; ключ — в main, сюда приходят только байты.
    // Играем через WebAudio того же контекста, что «бла» (audioCtx() — см. app.js): липсинк по громкости, и звук можно записать
    this.neural = null;
    this.neuralCancel = null; // () => void — оборвать недогруженные фразы в main (не платим за то, что не прозвучит)
    this.audioCtx = null; // () => AudioContext | null
    this.onNeuralFail = null; // (code) => void — один раз: «нейроголос недоступен, говорю системным»
    this.onPoorVoice = null; // (voice) => void — один раз: системный голос «робот»
    this.neuralOffUntil = 0;
    this.neuralFails = 0;
    this.neuralWaitMs = 4000; // дольше ждать звук фразы не будем — скажем системным
    this.src = null; // играющий AudioBufferSourceNode
    this.bus = null; // общий канал голоса: → динамики, → analyser (рот), → tap (запись мультика)
    this.analyser = null;
    this.lipBuf = null;
    this.tap = null;
    this.babbler = null; // (freq, dur, offsetSec, vol) => boolean — ставит один писк в WebAudio (см. Sfx.blipVoice)
    this.hush = null; // () => void — глушит уже запланированные писки (см. Sfx.hushVoice)
    this.queue = [];
    this.busy = false;
    this.speaking = false;
    this.timeline = [];
    this.uttStart = 0;
    this.gotBoundary = false;
    this.fakeUntil = 0;
    this.open = 0;
    this.round = 0;
    this.beatAt = -9; // [кивки] когда был последний «ударный» момент речи (с), его сила и пауза перед слогом нейроголоса
    this.beatK = 1;
    this.lowFor = 0;
    this.onSentenceStart = null;
    this.onIdle = null;
    this.gen = 0; // растёт на каждом stop(): старые таймеры очереди узнают, что они устарели
    this.nextTimer = 0;
    this.born = performance.now(); // [голос] пустой список голосов в первые секунды — ещё грузятся, а не «их нет»
    if (this.synth) {
      const load = () => {
        this.voices = this.synth.getVoices();
      };
      load();
      this.synth.addEventListener?.('voiceschanged', load);
    }
  }

  configure(cfg) {
    const hush = cfg.muted === true && !this.cfg.muted;
    Object.assign(this.cfg, cfg);
    // выключили звук посреди фразы — системный голос замолкает сразу (onerror → следующая фраза уже беззвучно),
    // а не договаривает вслух под облачком «Молчу-молчу»
    if (hush && this.utt && this.synth?.speaking) this.synth.cancel();
    if (hush && this.src) this.cutSource(this.src, false); // onended → finish → дальше беззвучно
    // настройки голоса поменялись (ключ, сервис, голос) — неудачи прошлого конфига не держим.
    // main шлёт весь конфиг после любой правки, поэтому сверяем подпись TTS-полей, а не наличие ttsReady
    const sig = 'ttsSig' in cfg ? cfg.ttsSig : 'ttsReady' in cfg ? String(cfg.ttsReady) : undefined;
    if (sig !== undefined && sig !== this.ttsSig) {
      this.ttsSig = sig;
      this.neuralOffUntil = 0;
      this.neuralFails = 0;
      this.warnedNeural = false;
    }
    if (cfg.voiceMode === 'babble' || cfg.voiceMode === 'tts') this.cfg.mode = cfg.voiceMode; // имя поля в настройках компа
  }

  pickVoice(text = '') {
    if (!this.voices.length && this.synth) this.voices = this.synth.getVoices();
    const { voiceName, language } = this.cfg;
    if (voiceName) {
      const v = this.voices.find((x) => x.name === voiceName);
      if (v) return v;
    }
    const lang = (language || 'ru').toLowerCase();
    let best = null;
    let bestScore = -Infinity;
    for (const v of this.voices) {
      if (!v.lang.toLowerCase().replace('_', '-').startsWith(lang)) continue;
      const sc = voiceScore(v) + (v.default ? 1 : 0);
      if (sc > bestScore) [best, bestScore] = [v, sc];
    }
    return (
      best ||
      // английский голос кириллицу коверкает/пропускает — для русского текста лучше немой режим с подсказкой
      (/[а-яё]/i.test(text) ? null : this.voices.find((v) => v.default)) ||
      null
    );
  }

  // В очередь: {text, emotion, micro}
  enqueue(item) {
    this.queue.push(item);
    if (!this.busy) this.next();
    else this.prefetch();
  }

  // нейроголос сейчас в деле? (без ключа/после отказа/без звука — системный путь, как раньше).
  // item.sys — эту фразу системным голосом нарочно: «послушай, как я буду звучать без нейроголоса»
  wantNeural(text, item) {
    return Boolean(
      !item?.sys &&
      (this.cfg.mode === 'tts' || item?.words) && !this.cfg.muted && text && text.length <= 600 && this.cfg.ttsReady && this.neural && performance.now() >= this.neuralOffUntil,
    );
  }

  // текст → {buf: AudioBuffer} | {fail: code}. decodeAudioData — асинхронно и вне главного потока: кадр не ждёт.
  // Пригодится и мультику: const np = voice.prepare('Жил-был…'); … voice.enqueue({ text, np }) — или взять буфер себе
  prepare(text, opts = {}) {
    const t = String(text || '').trim();
    if (!t || !this.neural || !this.cfg.ttsReady) return Promise.resolve({ fail: 'tts_not_configured' });
    this.inflight = (this.inflight || 0) + 1;
    return Promise.resolve()
      .then(() => this.neural(t, { emotion: opts.emotion || '' }))
      .then(async (r) => {
        if (!r?.ok || !r.audio) return { fail: r?.code || 'tts_error' };
        const ctx = this.audioCtx?.();
        if (!ctx) return { fail: 'no_audio' };
        return { buf: await ctx.decodeAudioData(r.audio), cached: Boolean(r.cached) };
      })
      .catch(() => ({ fail: 'tts_decode' }))
      .finally(() => {
        this.inflight -= 1;
      });
  }

  // следующие 2 фразы грузим, пока звучит текущая — между фразами нет дыр
  prefetch() {
    let n = 0;
    for (const it of this.queue) {
      if (n >= 2) break;
      const t = it.text.trim();
      if (!this.wantNeural(t, it)) continue;
      n += 1;
      if (!it.np) it.np = this.prepare(t, it);
    }
  }

  // Сказать прямо сейчас (с обрывом текущего), вернуть промис окончания
  say(text, opts = {}) {
    this.stop();
    return new Promise((resolve) => {
      this.enqueue({ text, ...opts, done: resolve });
    });
  }

  stop() {
    this.gen += 1;
    clearTimeout(this.nextTimer);
    clearTimeout(this.startTimer);
    this.utt = null;
    const pending = this.queue;
    this.queue = [];
    pending.forEach((q) => q.done?.());
    if (this.current) {
      const c = this.current;
      this.current = null;
      c.done?.();
    }
    if (this.synth) this.synth.cancel();
    this.hush?.();
    if (this.src) this.cutSource(this.src, true);
    if (this.inflight > 0) this.neuralCancel?.();
    this.busy = false;
    this.speaking = false;
    this.timeline = [];
    this.fakeUntil = 0;
    clearTimeout(this.safety);
  }

  get active() {
    return this.busy || this.queue.length > 0;
  }

  next() {
    const item = this.queue.shift();
    if (!item) {
      this.busy = false;
      this.speaking = false;
      this.onIdle?.();
      return;
    }
    this.busy = true;
    this.current = item;
    const text = item.text.trim();
    const neural = this.wantNeural(text, item) || Boolean(item.np && (this.cfg.mode === 'tts' || item.words) && !this.cfg.muted);
    // нейроголос: облачко-караоке и сценка объяснялки листаются, когда фраза ЗАЗВУЧАЛА (а не пока грузится)
    if (!neural) this.onSentenceStart?.(item);
    const finish = () => {
      if (this.current !== item) return;
      clearTimeout(this.safety);
      clearTimeout(this.startTimer);
      this.utt = null;
      this.current = null;
      this.speaking = false;
      this.timeline = [];
      this.fakeUntil = 0;
      item.done?.();
      const gen = this.gen;
      this.nextTimer = setTimeout(() => {
        if (gen === this.gen) this.next();
      }, item.micro ? 60 : pauseAfter(text, item.emotion) * (item.neural ? 0.5 : 1)); // в нейро-звуке уже есть своя тишина по краям
    };

    // мультик (item.words): словами, даже если выбран «бла», — если для языка есть голос; нет — лучше «бла», чем тишина
    const words = item.words && !this.cfg.muted && (neural || this.pickVoice(text));
    if (this.cfg.mode === 'babble' && !words && !this.cfg.muted && text) {
      this.babble(item, text, finish);
      return;
    }
    if (neural) {
      this.neuralSay(item, text, finish);
      return;
    }
    this.speakSystem(item, text, finish);
  }

  neuralSay(item, text, finish) {
    const gen = this.gen;
    const np = item.np || this.prepare(text, item);
    item.np = null;
    this.prefetch();
    let settled = false;
    const fallback = (code) => {
      if (gen !== this.gen || this.current !== item) return;
      this.neuralFailed(code);
      this.onSentenceStart?.(item);
      // «словами» в режиме «бла», а системного голоса нет — лучше «бла», чем немой рот
      if (item.words && this.cfg.mode === 'babble' && !this.pickVoice(text)) return this.babble(item, text, finish);
      this.speakSystem(item, text, finish); // без ключа/сети/при 500 — системный голос (или немой рот)
    };
    // звук не успел — не молчим: эту фразу скажет системный голос
    this.startTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      fallback('tts_slow');
    }, this.neuralWaitMs);
    np.then((r) => {
      if (settled || gen !== this.gen || this.current !== item) return;
      settled = true;
      clearTimeout(this.startTimer);
      if (!r.buf) return fallback(r.fail);
      if (this.cfg.muted) {
        // выключили звук, пока грузилось: рот шевелится молча, как у системного пути
        this.onSentenceStart?.(item);
        return this.speakSystem(item, text, finish);
      }
      this.neuralFails = 0;
      this.playBuffer(item, r.buf, finish);
    });
  }

  neuralFailed(code) {
    if (code === 'tts_cancelled') return;
    const hard = code === 'tts_auth' || code === 'tts_model' || code === 'tts_voice' || code === 'tts_not_configured' || code === 'denied';
    this.neuralFails += 1;
    // ключ неверный — до смены настроек; сеть/500/медленно дважды подряд — минуту говорим системным, не дёргаемся
    if (hard || this.neuralFails >= 2) {
      this.neuralOffUntil = performance.now() + (hard ? 1e12 : 60000);
      this.neuralFails = 0;
    }
    if (!this.warnedNeural) {
      this.warnedNeural = true;
      this.onNeuralFail?.(code);
    }
  }

  ensureBus(ctx) {
    if (this.bus && this.bus.context === ctx) return;
    this.bus = ctx.createGain();
    this.bus.connect(ctx.destination);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512; // ~11 мс окна: хватает на громкость слога, чтение — копейки на кадр
    this.lipBuf = new Float32Array(this.analyser.fftSize); // один раз: в кадре без аллокаций
    this.bus.connect(this.analyser);
    this.tap = null;
  }

  // для мультика: живой поток голоса → new MediaStream([...canvas.captureStream().getVideoTracks(), ...voice.captureStream().getAudioTracks()]).
  // Системный speechSynthesis сюда не попадает (его играет ОС) — в записи будет только нейроголос
  captureStream() {
    const ctx = this.audioCtx?.();
    if (!ctx) return null;
    this.ensureBus(ctx);
    if (!this.tap) {
      this.tap = ctx.createMediaStreamDestination();
      this.bus.connect(this.tap);
    }
    return this.tap.stream;
  }

  playBuffer(item, buf, finish) {
    const ctx = this.audioCtx?.();
    if (!ctx || ctx.state !== 'running') {
      ctx?.resume?.().catch(() => {});
      this.onSentenceStart?.(item);
      this.speakSystem(item, item.text.trim(), finish);
      return;
    }
    this.ensureBus(ctx);
    const P = PROSODY[item.emotion] || PROSODY.neutral;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = Math.min(1, (this.cfg.voiceVolume ?? 1) * (item.micro ? 0.85 : P.v));
    src.connect(g).connect(this.bus);
    src.gainNode = g;
    this.src = src;
    this.mouthGain = item.micro ? 1 : P.v;
    item.neural = true;
    src.onended = () => {
      if (this.src !== src) return;
      this.src = null;
      clearTimeout(this.safety);
      try {
        g.disconnect();
      } catch {
        /* уже отключён */
      }
      finish();
    };
    this.speaking = true;
    this.gotBoundary = true; // рот ведёт громкость звука (update), без «немой» болтанки
    this.timeline = [];
    this.fakeUntil = 0;
    this.uttStart = performance.now() / 1000;
    clearTimeout(this.safety);
    // onended потерялся (контекст уснул) — не зависаем
    this.safety = setTimeout(() => this.src === src && this.cutSource(src, false), (buf.duration + 2) * 1000);
    this.onSentenceStart?.(item);
    src.start();
  }

  // мягко гасим за ~15 мс (без щелчка); silent — без onended/finish (stop() сам всё сбросил)
  cutSource(src, silent) {
    if (silent) {
      src.onended = null;
      if (this.src === src) this.src = null;
    }
    try {
      const t = src.context.currentTime;
      src.gainNode?.gain.setTargetAtTime(0, t, 0.005);
      src.stop(t + 0.03);
    } catch {
      /* уже остановлен */
    }
  }

  speakSystem(item, text, finish) {
    const voice = this.pickVoice(text);
    text = speakable(text, /^ru/i.test(voice?.lang || this.cfg.language || 'ru')); // [голос] эмодзи, стрелки и ** не читаем вслух; «Claude» — «Клод»
    const estimate = 0.4 + text.length * 0.075;
    if (!voice && this.synth && !this.cfg.muted && text && !this.warnedNoVoice && (this.voices.length || performance.now() - this.born > 3000)) {
      this.warnedNoVoice = true;
      this.onNoVoice?.();
    }
    // [голос] русского голоса нет (английская Windows без речи, Linux без speech-dispatcher), а звук включён —
    // «бла-бла», а не немой рот: после 06.01.2027 у многих это был бы полностью молчащий колобок.
    // Пустой список в первые 3 с — голоса ещё грузятся (Chrome, Safari): там как раньше
    if (!voice && !this.cfg.muted && text && (!this.synth || this.voices.length || performance.now() - this.born > 3000)) return this.babble(item, text, finish);
    if (voice && !this.cfg.muted && !this.warnedPoor && voiceScore(voice) < POOR_SCORE && this.onPoorVoice) {
      this.warnedPoor = true;
      this.onPoorVoice(voice);
    }
    if (this.cfg.muted || !this.synth || !voice || !text) {
      // без звука — рот всё равно шевелится в такт "чтению"
      this.speaking = Boolean(text);
      this.uttStart = performance.now() / 1000;
      // сцена мультика без звука — столько, чтобы ребёнок успел прочитать субтитр (~1,5 с + 70 мс на знак)
      const dur = Math.min(12, item?.scene != null ? Math.max(estimate * 0.85, 1.5 + text.length * 0.07) : estimate * 0.85);
      this.fakeUntil = this.uttStart + dur;
      this.gotBoundary = false;
      this.safety = setTimeout(finish, dur * 1000);
      return;
    }

    const micro = item.micro;
    const P = PROSODY[item.emotion] || PROSODY.neutral;
    // лёгкий разброс высоты и чуть выше на вопросах — чтобы не звучать роботом
    const jit = [-0.1, 0, 0, 0.1][Math.floor(Math.random() * 4)];
    const q = /\?["»)]?$/.test(text) ? 0.1 : 0;
    // шаг SAPI = trunc(pitch*10-10): ниже 1.0 сдвигаем вниз, выше — вверх, чтобы не съедало шаг
    // ползунки настроек общие с «бла» (их середина — 1.3/1.08), а настоящему голосу родные 1.0/1.0:
    // 1.3 давал «бурундука». speechPitch/speechRate — явные значения (телефон)
    const basePitch = this.cfg.speechPitch ?? 1 + ((this.cfg.voicePitch ?? 1.3) - 1.3);
    // детям чуть медленнее; на Windows SAPI шагает по ~20 % — там оставляем как есть
    const baseRate = (this.cfg.speechRate ?? (this.cfg.voiceRate ?? 1.08) / 1.08) * (this.cfg.kidsMode && !WIN ? 0.94 : 1);
    // [голос] детям эмоции голосом вполовину и без крайностей: «удивлённый вопрос» на 1.5 — писк,
    // «сонный» на 0.6 и темпе 0.6 — бас из фильма ужасов. Остаётся 0.9–1.2 по высоте; темп — не быстрее обычного, медленнее — на шаг
    const kids = this.cfg.kidsMode && !micro;
    const shift = kids ? Math.min(0.2, Math.max(-0.1, (P.p + jit + q) / 2)) : P.p + jit + q;
    const pv = Math.round((basePitch + shift) * 10) / 10;
    const pitch = Math.min(2, Math.max(0.5, pv + (pv < 1 ? -0.005 : 0.005)));
    const uPitch = micro ? Math.min(1.5, basePitch + 0.3) : pitch; // было 2 — писк, детей пугает
    const uRate = micro ? Math.min(2, baseRate * 1.15) : stepRate(baseRate, kids ? Math.min(0, Math.max(-1, P.r)) : P.r);
    const uVol = micro ? Math.min(1, this.cfg.voiceVolume * 0.75) : Math.min(1, this.cfg.voiceVolume * P.v);
    this.mouthGain = micro ? 1 : P.v; // тихий/сонный голос — и рот открывается меньше
    // [голос] длинное — кусками (splitLong); облачко и шаг объяснялки — по фразе целиком (onSentenceStart уже был)
    const parts = micro ? [text] : splitLong(text);
    const sayPart = (k) => {
      const part = parts[k];
      const u = new SpeechSynthesisUtterance(part);
      u.voice = voice;
      u.lang = voice.lang;
      u.pitch = uPitch;
      u.rate = uRate;
      u.volume = uVol;
      this.utt = u; // держим ссылку: иначе сборщик мусора съедает utterance и onend теряется (Chromium)
      const done = () => {
        if (this.current !== item || this.utt !== u) return; // запоздалый end старой фразы — не трогаем страховку новой
        clearTimeout(this.safety);
        if (k + 1 < parts.length && !this.cfg.muted) sayPart(k + 1); // выключили звук посреди — остаток не договариваем
        else finish();
      };
      u.onstart = () => {
        clearTimeout(this.startTimer);
        this.speaking = true;
        if (k === 0) {
          this.uttStart = performance.now() / 1000;
          this.gotBoundary = false;
        }
        this.timeline = [];
      };
      u.onboundary = (ev) => {
        if (ev.name && ev.name !== 'word') return;
        this.gotBoundary = true;
        const rest = part.slice(ev.charIndex);
        const word = (ev.charLength ? rest.slice(0, ev.charLength) : rest.match(/^[\p{L}\p{N}'-]+/u)?.[0]) || '';
        const vis = visemesFor(word);
        const now = performance.now() / 1000;
        const per = 0.072 / u.rate;
        const g = 0.55 + 0.45 * (this.mouthGain ?? 1);
        this.timeline = vis.map(([open, round], i) => ({ t: now + i * per, open: open * g, round }));
        this.timeline.push({ t: now + vis.length * per, open: 0.05, round: 0 });
        const ex = /^[\p{L}\p{N}'-]+["»)]?\s*!/u.test(rest); // [кивки] слово перед «!» или длинное (от 9 букв) — кивок на его начале
        if (ex || vis.length >= 9) this.timeline[0].beat = ex ? 1.4 : 1;
      };
      u.onend = done;
      u.onerror = done;
      // движок завис посреди куска — отменяем и идём дальше, а не ждём следующую в очереди
      this.safety = setTimeout(() => {
        u.onend = null;
        u.onerror = null;
        this.synth.cancel();
        done();
      }, ((0.4 + part.length * 0.075) / u.rate) * 1000 * 1.8 + 2500);
      this.synth.speak(u);
    };
    // движок так и не начал говорить — переходим на "немой" рот, чтобы бадди не застыл
    this.startTimer = setTimeout(() => {
      const u = this.utt;
      if (this.current !== item || this.speaking || !u) return;
      u.onend = null;
      u.onerror = null;
      u.onstart = null; // отменённая фраза, стартовавшая с опозданием, не должна дёргать рот следующей
      u.onboundary = null;
      this.utt = null;
      this.synth.cancel();
      this.speaking = true;
      this.uttStart = performance.now() / 1000;
      this.fakeUntil = this.uttStart + Math.min(12, estimate * 0.85);
      clearTimeout(this.safety);
      this.safety = setTimeout(finish, Math.min(12, estimate * 0.85) * 1000);
    }, 2000);
    sayPart(0);
  }

  // «бла-бла»: на каждый слог — короткий писк нужной высоты и открытие рта в такт
  babble(item, text, finish) {
    const P = BABBLE[item.emotion] || BABBLE.neutral;
    const syl = syllables(text).slice(0, 140); // сначала режем, потом считаем темп — иначе тараторит зря
    const micro = item.micro;
    let per = (micro ? 0.06 : 0.085) / P.speed / Math.max(0.6, Math.min(1.6, this.cfg.voiceRate || 1));
    // очень длинная фраза — тараторит, но не дольше ~9 с
    if (syl.length * per > 9) per = 9 / syl.length;
    const base = (micro ? 620 : 300) * 2 ** (((this.cfg.voicePitch || 1.3) - 1.3) * 1.5);
    const vol = Math.min(1.2, (this.cfg.voiceVolume ?? 1) * P.vol) * (micro ? 0.8 : 1);
    const q = /\?["»)]?$/.test(text);
    const ex = /!["»)]?$/.test(text);
    const now = performance.now() / 1000;
    const g = 0.55 + 0.45 * Math.min(1, P.vol);
    this.timeline = [];
    let off = 0.03;
    syl.forEach((s, i) => {
      const last = syl.length - 1 - i; // сколько слогов до конца
      // интонация: вопрос — вверх в конце, восклицание — выше в начале, точка — чуть вниз
      let into = 0;
      if (q && last < 3) into = (3 - last) * 1.6;
      else if (ex && i < 3) into = 2;
      else if (!q && last === 0) into = -2;
      const semi = P.semi + s.semi * 0.6 + into + (Math.random() * 3 - 1.5);
      const dur = per * (0.75 + Math.random() * 0.3);
      this.babbler?.(base * 2 ** (semi / 12), dur, off, vol);
      const beat = s.w && (ex && last < 4 ? 1.4 : s.w >= 4 ? 1 : 0); // [кивки] длинное слово или последнее перед «!»
      this.timeline.push({ t: now + off, open: Math.min(1, s.open * g + 0.1), round: s.round, beat });
      this.timeline.push({ t: now + off + dur * 0.7, open: 0.06, round: 0 });
      off += per + s.gap;
    });
    this.mouthGain = P.vol;
    this.speaking = true;
    this.gotBoundary = true; // рот ведёт таймлайн слогов, без «немой» болтанки
    this.uttStart = now;
    this.fakeUntil = 0;
    // лепет быстрее речи, а облачко-караоке листается по фразам — держим паузу, чтобы успели прочитать
    // кусок, оборванный на запятой («Смотри,» — голос с первой запятой), — продолжение той же фразы: паузу «дочитать облачко» не держим
    const hold = micro || (/[,:;—–]$/.test(text) && text.length < 90) ? 0 : Math.min(9, 0.3 + text.length * 0.05);
    const gen = this.gen;
    clearTimeout(this.safety);
    this.safety = setTimeout(() => gen === this.gen && finish(), (Math.max(off, hold) + 0.05) * 1000);
  }

  // вызывается каждый кадр: считаем открытие рта
  update(dt = 1 / 60) {
    const now = performance.now() / 1000;
    let target = 0;
    let round = 0;
    let beat = 0;
    if (this.speaking && this.src && this.analyser) {
      // нейроголос: рот по громкости (RMS) последних ~11 мс; «о/у» — по редким переходам через ноль (тёмный звук)
      const b = this.lipBuf;
      this.analyser.getFloatTimeDomainData(b);
      let sum = 0;
      let zc = 0;
      let prev = 0;
      for (let i = 0; i < b.length; i += 1) {
        const v = b[i];
        sum += v * v;
        if ((v >= 0) !== (prev >= 0)) zc += 1;
        prev = v;
      }
      const rms = Math.sqrt(sum / b.length);
      const g = 0.55 + 0.45 * Math.min(1, this.mouthGain ?? 1);
      target = Math.min(1, Math.max(0, (rms - 0.012) * 6)) * g;
      round = target > 0.08 ? Math.min(0.8, Math.max(0, (0.045 - zc / b.length) * 25)) : 0;
      if (target > 0.5 && this.lowFor > 0.12) beat = /!["»)]?\s*$/.test(this.current?.text || '') ? 1.4 : 1; // громкий слог после паузы
      this.lowFor = target < 0.15 ? this.lowFor + dt : 0;
    } else if (this.speaking) {
      const fallback = this.fakeUntil ? now < this.fakeUntil : !this.gotBoundary && now - this.uttStart > 0.25;
      if (this.timeline.length) {
        let cur = null;
        for (const p of this.timeline) {
          if (p.t <= now) cur = p;
          else break;
        }
        if (cur && now - cur.t < 0.25) {
          target = cur.open;
          round = cur.round;
        }
        if (cur?.beat && cur !== this.beatCur) beat = cur.beat;
        this.beatCur = cur;
      } else if (fallback) {
        const tt = now * 13;
        target = 0.25 + 0.45 * Math.abs(Math.sin(tt)) * (0.6 + 0.4 * Math.sin(now * 3.7));
        round = Math.max(0, Math.sin(now * 2.3)) * 0.5;
      }
    }
    // сглаживание не зависит от частоты кадров (60/144/30 Гц выглядят одинаково)
    const f = Math.min(4, dt * 60);
    const k = 1 - (1 - (target > this.open ? 0.55 : 0.35)) ** f;
    this.open += (target - this.open) * k;
    this.round += (round - this.round) * (1 - 0.7 ** f);
    if (beat && now - this.beatAt > 0.6) {
      this.beatAt = now;
      this.beatK = beat;
    }
    return { open: this.open, round: this.round, beat: now - this.beatAt, beatK: this.beatK, ask: this.speaking && /\?["»)]?\s*$/.test(this.current?.text || '') };
  }
}

// ---------- микрофон ----------
export class Mic {
  constructor() {
    this.level = 0;
    this.recording = false;
  }

  async start({ onLevel, maxSec = 25, silenceMs = 1300 } = {}) {
    if (this.recording) return null;
    this.recording = true;
    // stop() до того, как микрофон открылся, тоже должен сработать
    let cancelled = false;
    this.stop = () => {
      cancelled = true;
    };
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      this.recording = false;
      throw err;
    }
    if (cancelled) {
      stream.getTracks().forEach((tr) => tr.stop());
      this.recording = false;
      return null;
    }
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

    return new Promise((resolve) => {
      const t0 = performance.now();
      let floor = 0.01;
      let speechAt = 0;
      let lastLoud = 0;
      let raf = 0;
      const cleanup = () => {
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((tr) => tr.stop());
        ctx.close().catch(() => {});
        this.recording = false;
        this.level = 0;
        onLevel?.(0);
      };
      rec.onstop = () => {
        cleanup();
        if (!speechAt || !chunks.length) return resolve(null);
        resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
      };
      this.stop = () => {
        if (rec.state !== 'inactive') rec.stop();
      };
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        const now = performance.now();
        // шумовой пол меряем по первым 350 мс, но с потолком: если сразу заговорил — речь не станет "шумом"
        if (now - t0 < 350) floor = Math.min(0.02, Math.max(floor, rms));
        const thr = Math.max(0.016, floor * 2.2);
        if (rms > thr) {
          lastLoud = now;
          if (!speechAt) speechAt = now;
        }
        this.level = Math.min(1, rms * 9);
        onLevel?.(this.level);
        const quietFor = now - lastLoud;
        if ((speechAt && quietFor > silenceMs) || now - t0 > maxSec * 1000 || (!speechAt && now - t0 > 7000)) {
          this.stop();
          return;
        }
        raf = requestAnimationFrame(tick);
      };
      rec.start(250);
      raf = requestAnimationFrame(tick);
    });
  }

  stop() {
    /* переопределяется во время записи */
  }
}
