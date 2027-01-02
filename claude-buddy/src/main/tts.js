'use strict';
// Нейроголос: текст фразы → готовый звук (wav/mp3/ogg), который renderer играет через WebAudio.
// Ключ живёт только здесь, в main: renderer шлёт текст и эмоцию, получает байты звука или код ошибки.
//   openai     — любой OpenAI-совместимый POST {base}/audio/speech (OpenAI до 06.01.2027, локальные
//                Silero/Piper/Kokoro-серверы, прокси-агрегаторы); instructions — только для gpt-4o*-tts
//   elevenlabs — POST https://api.elevenlabs.io/v1/text-to-speech/{voice}
//   yandex     — POST https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize (API v1, Api-Key)
const crypto = require('crypto');

const MAX_CHARS = 700; // фраза голосовой очереди — до ~240; длиннее — подозрительно, режем отказом
const TIMEOUT_MS = 9000; // вся фраза целиком; renderer ждёт меньше и уходит на системный голос раньше
const CACHE_MAX_CHARS = 90; // кэшируем короткие частые («Ку-ку! Ты где?», «Ай!», приветствия)
const CACHE_ITEMS = 120;
const CACHE_BYTES = 24 * 1024 * 1024;

const cache = new Map(); // key → { buf, mime } в порядке LRU
let cacheBytes = 0;
const inflight = new Map(); // key → promise: префетч и обычный запрос одной фразы — один HTTP
const ctrls = new Set();

// тон по эмоции фразы: короткая добавка к инструкции (только модели, которые понимают instructions)
const EMO = {
  happy: 'cheerful, smiling',
  laugh: 'playful, with a little laugh in the voice',
  surprised: 'pleasantly surprised',
  sad: 'soft and a bit sad, but reassuring',
  angry: 'mildly grumpy, comic, never aggressive',
  thinking: 'thoughtful, slightly slower',
  love: 'tender and warm',
  smug: 'playfully confident',
  sleepy: 'sleepy, quiet and slow',
  scared: 'comically nervous, not really scared',
  embarrassed: 'shy and quiet',
  wink: 'playful, conspiratorial',
};
const KIDS_STYLE =
  'Speak Russian. You are a warm, gentle, friendly storyteller for a 7-year-old child. ' +
  'Calm, unhurried pace with small pauses, clear diction, a smile in the voice. Never shout, never sound scary or sarcastic.';
const ADULT_STYLE =
  'Speak Russian. You are Claude, a small friendly cartoon character: warm, lively, natural conversational pace, light humor, no announcer tone.';

// что не должно звучать: ремарки *вздыхает*, теги [happy], <xml>, код, ссылки, эмодзи
function clean(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[[^\]]{0,40}\]/g, ' ')
    .replace(/<[^>]{0,200}>/g, ' ')
    .replace(/\*[^*]{1,120}\*/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ссылка ')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[`#~|_*<>[\]{}\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// чей ключ, если не записано: Яндекс — «AQV…», ElevenLabs — «sk_…», OpenAI и совместимые — «sk-…»; иначе — текущий сервис
function keyOwner(key, provider) {
  const k = String(key || '');
  if (/^AQV/.test(k)) return 'yandex';
  if (/^sk_/.test(k)) return 'elevenlabs';
  if (/^sk-/.test(k)) return 'openai';
  return provider && provider !== 'off' ? provider : 'openai';
}

function keyFor(cfg) {
  // ключ другого сервиса (настроен до того, как ключи стали «чьими») — чужому вендору не шлём
  const owner = cfg.ttsKeyFor || keyOwner(cfg.ttsApiKey, cfg.ttsProvider);
  if (cfg.ttsApiKey && owner === (cfg.ttsProvider || 'openai')) return cfg.ttsApiKey;
  // удобство: тот же OpenAI-ключ, что уже введён для «ушей» (STT), — если адрес тот же
  const host = (u) => {
    try {
      return new URL(u).host;
    } catch {
      return '';
    }
  };
  if ((cfg.ttsProvider || 'openai') === 'openai' && cfg.sttApiKey && host(cfg.ttsBaseUrl) && host(cfg.ttsBaseUrl) === host(cfg.sttBaseUrl)) return cfg.sttApiKey;
  return '';
}

// голоса OpenAI: остались в настройках после переключения на ElevenLabs/Яндекс — им они ничего не скажут
const OPENAI_VOICE = /^(alloy|ash|ballad|coral|echo|fable|nova|onyx|sage|shimmer|verse|marin|cedar)$/i;
// OpenAI выключает tts-1 и gpt-4o-mini-tts 06.01.2027 (замена gpt-realtime-2.1-mini не работает через /audio/speech)
const OPENAI_TTS_GONE = Date.UTC(2027, 0, 6);
const DEAD_MODEL = /^(tts-1|gpt-4o-mini-tts)/;
// [фикс QA60] OpenAI (или прокси к нему) уже ответил «такой модели нет» — на этих настройках голос мёртв и до даты:
// renderer узнаёт сразу (onGone → main шлёт config), следующие фразы не стучатся. Только в памяти: после перезапуска — одна проверка
let goneSig = '';
const sigOf = (cfg) => `${cfg.ttsProvider || 'openai'}\n${cfg.ttsBaseUrl}\n${cfg.ttsModel}`;
function retired(cfg, now = Date.now()) {
  if ((cfg.ttsProvider || 'openai') !== 'openai') return false;
  if (goneSig && goneSig === sigOf(cfg)) return true;
  if (now < OPENAI_TTS_GONE) return false;
  let h = '';
  try {
    h = new URL(cfg.ttsBaseUrl).host;
  } catch {
    /* кривой адрес — не OpenAI */
  }
  return /(^|\.)openai\.com$/.test(h) && DEAD_MODEL.test(cfg.ttsModel || 'gpt-4o-mini-tts');
}
// голоса Яндекса для ru-RU; чужое (voice_id ElevenLabs, голос своего сервера) — alena, иначе 400 по кругу
const YANDEX_VOICE = /^(alena|filipp|ermil|jane|madirus|omazh|zahar|dasha|julia|lera|masha|marina|alexander|kirill|anton)$/;
const yandexVoice = (v) => (YANDEX_VOICE.test(v || '') ? v : 'alena');

function ready(cfg) {
  const p = cfg.ttsProvider;
  if (!p || p === 'off') return false;
  if (p === 'yandex') return Boolean(keyFor(cfg));
  if (p === 'elevenlabs') return Boolean(keyFor(cfg) && cfg.ttsVoice && !OPENAI_VOICE.test(cfg.ttsVoice)); // нужен свой voice_id
  // openai-совместимый: локальному серверу ключ не нужен
  return Boolean(cfg.ttsBaseUrl && cfg.ttsModel && (keyFor(cfg) || /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(cfg.ttsBaseUrl)));
}

function style(cfg, emotion) {
  const base = (cfg.ttsStyle || '').trim().slice(0, 600) || (cfg.kidsMode ? KIDS_STYLE : ADULT_STYLE);
  return EMO[emotion] ? `${base} Emotion of this line: ${EMO[emotion]}.` : base;
}

function request(text, opts, cfg) {
  const p = cfg.ttsProvider || 'openai';
  const key = keyFor(cfg);
  if (p === 'elevenlabs') {
    const kids = cfg.kidsMode;
    return {
      url: `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cfg.ttsVoice)}?output_format=mp3_44100_128`,
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        model_id: cfg.ttsModel && /^eleven_/.test(cfg.ttsModel) ? cfg.ttsModel : 'eleven_flash_v2_5',
        // language_code принимают только Flash/Turbo v2.5; multilingual_v2 и др. с ним отвечают ошибкой — язык они слышат по тексту
        ...(/^eleven_(flash|turbo)_v2_5$/.test(cfg.ttsModel && /^eleven_/.test(cfg.ttsModel) ? cfg.ttsModel : 'eleven_flash_v2_5') ? { language_code: 'ru' } : {}),
        voice_settings: { stability: kids ? 0.6 : 0.45, similarity_boost: 0.75, speed: kids ? 0.92 : 1 },
      }),
    };
  }
  if (p === 'yandex') {
    const form = new URLSearchParams({ text, lang: 'ru-RU', voice: yandexVoice(cfg.ttsVoice), format: 'oggopus', speed: cfg.kidsMode ? '0.9' : '1.0' });
    if (/^(alena|jane|omazh)$/.test(yandexVoice(cfg.ttsVoice))) form.set('emotion', 'good');
    if (cfg.ttsFolderId) form.set('folderId', cfg.ttsFolderId);
    return {
      url: 'https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize',
      headers: { Authorization: `Api-Key ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    };
  }
  const model = cfg.ttsModel || 'gpt-4o-mini-tts';
  const body = { model, voice: cfg.ttsVoice || 'coral', input: text, response_format: cfg.ttsFormat || 'wav' };
  if (/^gpt-4o.*tts/.test(model)) body.instructions = style(cfg, opts.emotion);
  else if (cfg.kidsMode) body.speed = 0.92; // tts-1 и совместимые: темп — параметром (gpt-4o-mini-tts speed игнорирует)
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  return { url: `${String(cfg.ttsBaseUrl).replace(/\/+$/, '')}/audio/speech`, headers, body: JSON.stringify(body) };
}

function fail(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function remember(k, v) {
  cache.delete(k);
  cache.set(k, v);
  cacheBytes += v.buf.length;
  for (const [old, o] of cache) {
    if (cache.size <= CACHE_ITEMS && cacheBytes <= CACHE_BYTES) break;
    cache.delete(old);
    cacheBytes -= o.buf.length;
  }
}

// → { buf: Buffer, mime, cached }
async function speak(rawText, opts, cfg) {
  if (!ready(cfg)) throw fail('tts_not_configured');
  if (retired(cfg)) throw fail('tts_model', 'OpenAI tts-1 / gpt-4o-mini-tts выключены с 06.01.2027'); // не стучимся зря: сразу на системный и подсказка
  const text = clean(rawText);
  if (!/[\p{L}\p{N}]/u.test(text)) throw fail('tts_empty');
  if (text.length > MAX_CHARS) throw fail('tts_too_long');
  const req = request(text, opts || {}, cfg);
  // в ключ кэша — всё, что влияет на звук, кроме самого ключа API
  const k = crypto.createHash('sha1').update(`${req.url}\n${req.body}`).digest('hex');
  const hit = cache.get(k);
  if (hit) {
    cache.delete(k);
    cache.set(k, hit);
    return { ...hit, cached: true };
  }
  if (inflight.has(k)) return inflight.get(k);
  const ctrl = new AbortController();
  ctrls.add(ctrl);
  const timer = setTimeout(() => ctrl.abort(fail('tts_timeout')), TIMEOUT_MS);
  const job = (async () => {
    let res;
    try {
      res = await fetch(req.url, { method: 'POST', headers: req.headers, body: req.body, signal: ctrl.signal });
    } catch (err) {
      throw fail(ctrl.signal.aborted ? ctrl.signal.reason?.code || 'tts_cancelled' : 'tts_network', String(err?.message || err).slice(0, 160));
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      // 404/400 про модель — модель выключена (OpenAI гасит tts-1/gpt-4o-mini-tts 06.01.2027): до смены настроек, как неверный ключ
      // «модель выключена» — только у самого OpenAI; у своего сервера 404 — скорее адрес без /v1, пусть видно ответ
      let oa = false;
      try {
        const h = new URL(cfg.ttsBaseUrl).host;
        oa = (cfg.ttsProvider || 'openai') === 'openai' && /(^|\.)openai\.com$/.test(h);
        // [фикс QA60] прокси-агрегатор к OpenAI (из РФ api.openai.com напрямую не открыть): после 06.01 его 404/400 про tts-1/gpt-4o-mini-tts —
        // тоже «модель выключена», а не «сервис не отвечает» с повтором каждую минуту. Свой сервер в локалке (Kokoro/openedai-speech зовут модель tts-1) — нет
        if (!oa && (cfg.ttsProvider || 'openai') === 'openai' && Date.now() >= OPENAI_TTS_GONE && DEAD_MODEL.test(cfg.ttsModel || '')) {
          oa = !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(h) && h.includes('.');
        }
      } catch {
        /* кривой адрес */
      }
      const gone = oa && (res.status === 404 || res.status === 410 || (res.status === 400 && /model/i.test(t))); // 410 Gone — тоже «выключили»
      if (gone && DEAD_MODEL.test(cfg.ttsModel || '') && goneSig !== sigOf(cfg)) {
        goneSig = sigOf(cfg);
        setImmediate(() => module.exports.onGone?.()); // main разошлёт config: renderer скажет «голос сел» сейчас, а не после перезапуска
      }
      // у ElevenLabs 404 — нет такого голоса (voice_id), а не выключенная модель
      const noVoice = cfg.ttsProvider === 'elevenlabs' && (res.status === 404 || ((res.status === 400 || res.status === 422) && /voice_id|voice_not_found|voice.{0,20}not.{0,10}(found|exist)/i.test(t)));
      throw fail(res.status === 401 || res.status === 403 ? 'tts_auth' : noVoice ? 'tts_voice' : gone ? 'tts_model' : res.status === 429 ? 'tts_rate' : 'tts_http', `TTS ${res.status}: ${t.slice(0, 160)}`);
    }
    let buf;
    try {
      buf = Buffer.from(await res.arrayBuffer());
    } catch (err) {
      throw fail(ctrl.signal.aborted ? ctrl.signal.reason?.code || 'tts_cancelled' : 'tts_network', String(err?.message || err).slice(0, 160));
    }
    if (buf.length < 64) throw fail('tts_empty', 'пустой ответ');
    if (buf.length > 8 * 1024 * 1024) throw fail('tts_http', 'слишком большой ответ');
    const out = { buf, mime: res.headers.get('content-type') || 'application/octet-stream' };
    if (text.length <= CACHE_MAX_CHARS) remember(k, out);
    return { ...out, cached: false };
  })().finally(() => {
    clearTimeout(timer);
    ctrls.delete(ctrl);
    inflight.delete(k);
  });
  inflight.set(k, job);
  return job;
}

// stop() в голосе: всё недоговорённое не нужно — не платим за фразы, которые уже не прозвучат
function cancelAll() {
  for (const c of ctrls) c.abort(fail('tts_cancelled'));
  ctrls.clear();
}

module.exports = { speak, cancelAll, ready, retired, keyOwner, clean, OPENAI_TTS_GONE, onGone: null, _cache: cache };
