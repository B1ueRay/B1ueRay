'use strict';
// Хранилище настроек. Ключи шифруются через safeStorage (DPAPI на Windows),
// в renderer никогда не уходят — только флаги "ключ есть / нет".
const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

const DEFAULTS = {
  apiKey: '',
  model: 'claude-opus-5-5',
  effort: 'low',
  language: 'ru',
  userName: '',
  // голос
  muted: false,
  voiceName: '',
  voiceMode: 'babble', // 'babble' — «бла-бла» писками, 'tts' — голос системы
  voicePitch: 1.3,
  voiceRate: 1.08,
  voiceVolume: 1,
  // нейроголос для режима «словами»: openai (любой OpenAI-совместимый /audio/speech), elevenlabs, yandex; 'off' — только системный.
  // Без ключа или при ошибке — системный голос. Ключ OpenAI можно не вводить второй раз: возьмём ключ «ушей», если адрес тот же
  ttsProvider: 'openai',
  ttsBaseUrl: 'https://api.openai.com/v1',
  ttsApiKey: '',
  ttsModel: 'gpt-4o-mini-tts',
  ttsVoice: 'coral',
  ttsStyle: '', // свой тон (instructions); пусто — тёплый «рассказчик для ребёнка» в детском режиме, живой колобок — во взрослом
  ttsFolderId: '',
  // распознавание речи (любой OpenAI-совместимый /audio/transcriptions: OpenAI, Groq, локальный whisper-сервер)
  sttBaseUrl: 'https://api.openai.com/v1',
  sttApiKey: '',
  sttModel: 'whisper-1',
  // поведение
  allowScreen: true,
  peekWhileHidden: true,
  freeWill: true, // самодеятельность: сам иногда летает, танцует, потягивается
  sleepAfterMin: 5,
  size: 1,
  launchAtLogin: false,
  // детский режим: правила для ребёнка + фильтры; выключить можно только с ПИНом родителя (храним хэш)
  kidsMode: false,
  kidsPinHash: '',
  showLog: true, // маленький прозрачный чат поверх экрана
  explainers: true, // объяснялки: окошко с 3D-анимацией, когда он что-то объясняет
  hotkeys: {
    // с Shift — чтобы не отнимать у IDE Ctrl+Alt+L (Reformat), Ctrl+Alt+H, Ctrl+Alt+K
    talk: 'CommandOrControl+Alt+Shift+K',
    toggle: 'CommandOrControl+Alt+Shift+H',
    look: 'CommandOrControl+Alt+Shift+L',
  },
};

const SECRET_FIELDS = ['apiKey', 'sttApiKey', 'ttsApiKey'];

function file() {
  return path.join(app.getPath('userData'), 'config.json');
}

function canEncrypt() {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function load() {
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    raw = {};
  }
  const cfg = { ...DEFAULTS, ...raw, hotkeys: { ...DEFAULTS.hotkeys, ...(raw.hotkeys || {}) } };
  // миграция: старые хоткеи по умолчанию (без Shift) отнимали Ctrl+Alt+L/H/K у IDE — меняем на новые
  const OLD = { talk: 'CommandOrControl+Alt+K', toggle: 'CommandOrControl+Alt+H', look: 'CommandOrControl+Alt+L' };
  // окно настроек какое-то время сохраняло их в короткой записи «Ctrl+Alt+K» — сравниваем после нормализации
  const norm = (h) => String(h || '').replace(/^(?:Ctrl|CmdOrCtrl|Control)\+/, 'CommandOrControl+');
  // один раз (флаг hotkeysV): если потом сам выбрал Ctrl+Alt+K — это его выбор, не отбираем на каждом запуске
  if (!raw.hotkeysV) for (const k of Object.keys(OLD)) if (norm(cfg.hotkeys[k]) === OLD[k]) cfg.hotkeys[k] = DEFAULTS.hotkeys[k];
  cfg.hotkeysV = 2;
  for (const k of SECRET_FIELDS) {
    const enc = raw[`${k}Enc`];
    if (enc && canEncrypt()) {
      try {
        cfg[k] = safeStorage.decryptString(Buffer.from(enc, 'base64'));
      } catch {
        cfg[k] = '';
      }
    }
    delete cfg[`${k}Enc`];
  }
  if (!cfg.apiKey && process.env.ANTHROPIC_API_KEY) cfg.apiKey = process.env.ANTHROPIC_API_KEY;
  return cfg;
}

function save(cfg) {
  const out = { ...cfg };
  for (const k of SECRET_FIELDS) {
    if (canEncrypt() && out[k]) {
      out[`${k}Enc`] = safeStorage.encryptString(out[k]).toString('base64');
      delete out[k];
    }
  }
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  // атомарно: пишем во временный файл и переименовываем — краш посреди записи не убьёт ключи
  const tmp = `${file()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(out, null, 2), 'utf8');
  fs.renameSync(tmp, file());
}

// То, что можно показать в renderer: без секретов.
function publicView(cfg) {
  const view = { ...cfg };
  for (const k of SECRET_FIELDS) {
    view[`has_${k}`] = Boolean(cfg[k]);
    delete view[k];
  }
  view.has_kidsPin = Boolean(cfg.kidsPinHash);
  delete view.kidsPinHash;
  view.sttReady = Boolean(cfg.sttApiKey && cfg.sttBaseUrl && cfg.sttModel);
  const tts = require('./tts');
  view.ttsReady = tts.ready(cfg); // renderer знает только «нейроголос есть / нет»
  // до 06.01.2027 — предупредить заранее: этот голос OpenAI скоро выключат
  view.ttsSunset = view.ttsReady && !tts.retired(cfg) && tts.retired(cfg, tts.OPENAI_TTS_GONE);
  // с 06.01.2027 этот голос OpenAI выключен: renderer сразу говорит системным (а не ловит отказ первой фразой каждого запуска),
  // мультик пишет со шкатулкой, и один раз объясняет, почему голос стал другим
  view.ttsGone = view.ttsReady && tts.retired(cfg);
  if (view.ttsGone) view.ttsReady = false;
  // чей ключ — как решит merge (старый конфиг без ttsKeyFor: по виду ключа), чтобы окно настроек писало то же, что сделает main
  view.ttsKeyFor = cfg.ttsApiKey ? cfg.ttsKeyFor || tts.keyOwner(cfg.ttsApiKey, cfg.ttsProvider) : '';
  // подпись настроек голоса (хэш, ключа в ней нет): renderer сбрасывает «нейроголос сломан», только если она поменялась
  view.ttsSig = require('crypto')
    .createHash('sha256')
    .update(JSON.stringify(['ttsProvider', 'ttsBaseUrl', 'ttsApiKey', 'ttsModel', 'ttsVoice', 'ttsFolderId', 'apiKey', 'sttApiKey', 'sttBaseUrl'].map((k) => cfg[k] ?? '')))
    .digest('hex')
    .slice(0, 12);
  return view;
}

// Пустое поле секрета в форме = "оставить как было".
function merge(current, patch) {
  const next = { ...current, ...patch, hotkeys: { ...current.hotkeys, ...(patch.hotkeys || {}) } };
  for (const k of SECRET_FIELDS) {
    if (patch[k] === undefined || patch[k] === '') next[k] = current[k];
    if (patch[`clear_${k}`]) next[k] = '';
    delete next[`clear_${k}`];
  }
  // ключ нейроголоса — одного сервиса: сменил сервис без нового ключа — старый забываем, а не шлём чужому вендору
  next.ttsProvider = String(next.ttsProvider || '').toLowerCase();
  next.ttsProvider = ['openai', 'elevenlabs', 'yandex', 'off'].includes(next.ttsProvider) ? next.ttsProvider : 'openai';
  // «выключен» — не смена вендора: ключ лежит до возврата. Старый конфиг без хозяина ключа — угадываем по виду ключа
  const { keyOwner } = require('./tts');
  const owner = current.ttsKeyFor || keyOwner(current.ttsApiKey, current.ttsProvider);
  if (patch.ttsApiKey) next.ttsKeyFor = next.ttsProvider === 'off' ? keyOwner(patch.ttsApiKey, 'openai') : next.ttsProvider || 'openai';
  else if (!next.ttsApiKey) next.ttsKeyFor = '';
  else if (next.ttsProvider !== 'off' && (next.ttsProvider || 'openai') !== owner) {
    next.ttsApiKey = '';
    next.ttsKeyFor = '';
  } else next.ttsKeyFor = owner;
  next.size = Math.min(1.6, Math.max(0.6, Number(next.size) || 1));
  next.voiceMode = next.voiceMode === 'tts' ? 'tts' : 'babble';
  for (const k of ['ttsBaseUrl', 'ttsModel', 'ttsVoice', 'ttsFolderId']) next[k] = String(next[k] ?? '').trim().slice(0, 200);
  next.ttsStyle = String(next.ttsStyle ?? '').slice(0, 600);
  next.userName = String(next.userName ?? '').trim(); // [фикс QA60] «Маша » из формы: «А ты — Маша , я помню!», «Привет, Маша !»
  next.kidsMode = Boolean(next.kidsMode);
  next.showLog = next.showLog !== false;
  next.explainers = next.explainers !== false;
  next.voicePitch = Math.min(2, Math.max(0.1, Number(next.voicePitch) || 1));
  next.voiceRate = Math.min(2, Math.max(0.5, Number(next.voiceRate) || 1));
  next.sleepAfterMin = Math.max(0, Number(next.sleepAfterMin) || 0);
  return next;
}

module.exports = { DEFAULTS, load, save, publicView, merge };
