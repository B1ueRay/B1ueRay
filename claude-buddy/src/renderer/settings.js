/* global buddy */
const $ = (id) => document.getElementById(id);
const FIELDS = ['model', 'effort', 'userName', 'language', 'voiceName', 'voicePitch', 'voiceRate', 'sttBaseUrl', 'sttModel', 'sleepAfterMin', 'size', 'ttsProvider', 'ttsBaseUrl', 'ttsModel', 'ttsVoice', 'ttsStyle', 'ttsFolderId'];
const PICKS = ['voiceMode']; // меняются и снаружи (кнопка «бла» в оверлее) — шлём только если тронули тут
const CHECKS = ['muted', 'allowScreen', 'peekWhileHidden', 'freeWill', 'launchAtLogin', 'kidsMode', 'showLog', 'explainers'];

function fillVoices(selected) {
  const sel = $('voiceName');
  const voices = speechSynthesis.getVoices();
  sel.length = 1;
  voices.forEach((v) => {
    const o = document.createElement('option');
    o.value = v.name;
    o.textContent = `${v.name} (${v.lang})`;
    sel.appendChild(o);
  });
  sel.value = selected || '';
}

function outputs() {
  $('pitchOut').textContent = Number($('voicePitch').value).toFixed(2);
  $('rateOut').textContent = Number($('voiceRate').value).toFixed(2);
  $('sizeOut').textContent = `${Math.round(Number($('size').value) * 100)}%`;
}

let savedVoice = '';
let shown = {}; // что было в форме при открытии: шлём только то, что пользователь реально поменял
$('ttsProvider').addEventListener('change', providerChanged);
let forget = false;
$('ttsForget').addEventListener('click', () => {
  forget = true;
  $('ttsKeyState').textContent = 'забудем при сохранении';
  $('ttsForget').hidden = true;
});
speechSynthesis.addEventListener('voiceschanged', () => fillVoices($('voiceName').value || savedVoice));

// сменил сервис голоса — голос и модель прошлого сервиса ему не подходят (coral у Яндекса / ElevenLabs — ошибка)
const OPENAI_VOICE = /^(alloy|ash|ballad|coral|echo|fable|nova|onyx|sage|shimmer|verse|marin|cedar)$/i;
const OPENAI_MODEL = /^(tts-1|gpt-4o)/;
const YANDEX_VOICE = /^(alena|filipp|ermil|jane|madirus|omazh|zahar|dasha|julia|lera|masha|marina|alexander|kirill|anton)$/;
const prevVoice = {}; // что было у сервиса при открытии — вернулся к нему, вернули и голос
const prevModel = {};
let keyFor = ''; // чей сохранённый ключ
const TTS_HINT = { openai: 'coral', elevenlabs: 'voice_id из библиотеки ElevenLabs', yandex: 'alena / marina / filipp' };
function providerChanged() {
  const p = $('ttsProvider').value;
  const v = $('ttsVoice');
  const m = $('ttsModel');
  const voice = v.value.trim();
  const model = m.value.trim();
  if (p === 'yandex') {
    if (!YANDEX_VOICE.test(voice)) v.value = YANDEX_VOICE.test(prevVoice.yandex || '') ? prevVoice.yandex : 'alena';
    if (OPENAI_MODEL.test(model) || /^eleven_/.test(model)) m.value = '';
  } else if (p === 'elevenlabs') {
    const id = /^[A-Za-z0-9]{20}$/; // voice_id ElevenLabs — 20 букв и цифр
    if (!id.test(voice)) v.value = id.test(prevVoice.elevenlabs || '') ? prevVoice.elevenlabs : '';
    if (!/^eleven_/.test(model)) m.value = prevModel.elevenlabs && /^eleven_/.test(prevModel.elevenlabs) ? prevModel.elevenlabs : 'eleven_flash_v2_5';
  } else if (p === 'openai') {
    // свой сервер со своими голосами не трогаем — меняем только голос Яндекса или voice_id ElevenLabs
    if (!voice || YANDEX_VOICE.test(voice) || /^[A-Za-z0-9]{20}$/.test(voice)) v.value = prevVoice.openai || 'coral';
    if (!model || /^eleven_/.test(model)) m.value = prevModel.openai || 'gpt-4o-mini-tts';
  }
  v.placeholder = TTS_HINT[p] || '';
  keyState();
}
function keyState() {
  const p = $('ttsProvider').value;
  const st = $('ttsKeyState');
  if (!shownCfg) return;
  $('ttsForget').hidden = !shownCfg.has_ttsApiKey || forget;
  if (forget) return void (st.textContent = 'забудем при сохранении');
  if (shownCfg.has_ttsApiKey && keyFor && p !== 'off' && keyFor !== p) st.textContent = 'сохранённый ключ — от другого сервиса: при сохранении забудем, вставь ключ этого';
  else if (shownCfg.has_ttsApiKey) st.textContent = p === 'off' ? 'ключ сохранён (лежит, пока голос выключен)' : 'ключ сохранён';
  else st.textContent = p === 'openai' && shownCfg.sttReady ? 'можно пусто — возьмём ключ «ушей», если адрес тот же' : '';
}
let shownCfg = null;

async function load() {
  const cfg = await buddy.getConfig();
  [...FIELDS, ...PICKS].forEach((f) => {
    if ($(f) && cfg[f] !== undefined) $(f).value = cfg[f];
  });
  CHECKS.forEach((f) => {
    $(f).checked = Boolean(cfg[f]);
  });
  // показываем по-человечески: Ctrl+Alt+K вместо CommandOrControl+Alt+K (Electron понимает оба)
  const short = (k) => (k || '').replace(/CommandOrControl|CmdOrCtrl/g, 'Ctrl');
  $('hk_talk').value = short(cfg.hotkeys?.talk);
  $('hk_toggle').value = short(cfg.hotkeys?.toggle);
  $('hk_look').value = short(cfg.hotkeys?.look);
  $('apiKeyState').textContent = cfg.has_apiKey ? 'ключ сохранён (оставь поле пустым, чтобы не менять)' : '';
  $('sttKeyState').textContent = cfg.has_sttApiKey ? 'ключ сохранён' : '';
  shownCfg = cfg;
  keyFor = cfg.ttsKeyFor || cfg.ttsProvider || 'openai'; // ttsKeyFor считает main (старый конфиг — по виду ключа)
  forget = false;
  if (cfg.ttsProvider) {
    prevVoice[cfg.ttsProvider] = cfg.ttsVoice;
    prevModel[cfg.ttsProvider] = cfg.ttsModel;
  }
  keyState();
  // [фикс QA60] после 06.01 в форме по-прежнему «OpenAI · gpt-4o-mini-tts», и ничто не говорит, что он уже не работает
  $('ttsTestState').textContent = cfg.ttsGone ? '⚠️ этот голос OpenAI выключен — выбери Яндекс или ElevenLabs' : '';
  $('kidsPinState').textContent = cfg.has_kidsPin ? 'ПИН задан' : 'ПИН не задан — выключить режим сможет кто угодно';
  $('ttsVoice').placeholder = TTS_HINT[cfg.ttsProvider] || $('ttsVoice').placeholder;
  fillVoices(cfg.voiceName);
  savedVoice = cfg.voiceName;
  outputs();
  shown = formState();
}

function formState() {
  const st = {};
  CHECKS.forEach((f) => {
    st[f] = $(f).checked;
  });
  PICKS.forEach((f) => {
    st[f] = $(f).value;
  });
  st.hotkeys = JSON.stringify([$('hk_talk').value.trim(), $('hk_toggle').value.trim(), $('hk_look').value.trim()]);
  return st;
}

async function save() {
  const patch = {};
  FIELDS.forEach((f) => {
    patch[f] = $(f).value;
  });
  // галки и хоткеи — только изменённые: «без звука» могли переключить из трея, пока окно открыто
  const now = formState();
  CHECKS.forEach((f) => {
    if (now[f] !== shown[f]) patch[f] = $(f).checked;
  });
  PICKS.forEach((f) => {
    if (now[f] !== shown[f]) patch[f] = now[f];
  });
  ['voicePitch', 'voiceRate', 'sleepAfterMin', 'size'].forEach((f) => {
    patch[f] = Number(patch[f]);
  });
  if (now.hotkeys !== shown.hotkeys) patch.hotkeys = { talk: $('hk_talk').value.trim(), toggle: $('hk_toggle').value.trim(), look: $('hk_look').value.trim() };
  if ($('apiKey').value.trim()) patch.apiKey = $('apiKey').value.trim();
  if ($('sttApiKey').value.trim()) patch.sttApiKey = $('sttApiKey').value.trim();
  if ($('ttsApiKey').value.trim()) patch.ttsApiKey = $('ttsApiKey').value.trim();
  else if (forget) patch.clear_ttsApiKey = true;
  if ($('kidsPin').value.trim()) {
    if (!/^\d{4,8}$/.test($('kidsPin').value.trim())) {
      $('saved').textContent = 'ПИН — от 4 до 8 цифр';
      return;
    }
    patch.kidsPin = $('kidsPin').value.trim();
  }
  if ($('kidsPinCheck').value.trim()) patch.kidsPinCheck = $('kidsPinCheck').value.trim();
  try {
    await buddy.setConfig(patch);
  } catch (err) {
    // ПИН проверяет main: неверный — не сохраняем ничего
    $('saved').textContent = /kids_pin/.test(String(err?.message)) ? 'Неверный ПИН родителя — ничего не сохранено' : `Не сохранилось: ${err?.message || err}`;
    return;
  } finally {
    $('kidsPin').value = '';
    $('kidsPinCheck').value = '';
  }
  $('apiKey').value = '';
  $('sttApiKey').value = '';
  $('ttsApiKey').value = '';
  $('saved').textContent = 'Сохранено ✓';
  setTimeout(() => ($('saved').textContent = ''), 2500);
  load();
}

async function memStats() {
  const m = await buddy.memoryStats();
  $('memStats').textContent =
    m.corrupt === 'locked'
      ? 'Файл памяти сейчас занят другой программой (антивирус, бэкап). Ничего не стирай — просто открой настройки чуть позже.'
      : m.corrupt
        ? 'Файл памяти повреждён — бадди его не трогает. Копия лежит рядом с memory.json (memory.json.bad-…). «Стереть память» начнёт с нуля.'
        : `Фактов о тебе: ${m.user}, уроков себе: ${m.self}`;
  const mem = await buddy.listMemory();
  const ul = $('memList');
  ul.textContent = '';
  for (const kind of ['user', 'self']) {
    mem[kind].forEach((item, index) => {
      const li = document.createElement('li');
      const tag = document.createElement('em');
      tag.textContent = kind === 'user' ? 'о тебе' : 'урок';
      const text = document.createElement('span');
      text.textContent = item.text; // textContent: запись из памяти — данные, не HTML
      // [14] вопрос, который бадди задаст сам; видно и можно убрать, сам факт остаётся
      if (kind === 'user' && typeof item.ask === 'string' && item.ask) {
        const ask = document.createElement('small');
        ask.className = 'ask';
        const q = document.createElement('i');
        const when = item.asked_at ? `спросил ${new Date(item.asked_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}` : 'спросит сам';
        q.textContent = `${when}: «${item.ask}»`;
        const off = document.createElement('button');
        off.type = 'button';
        off.textContent = item.asked_at ? 'убрать' : 'не спрашивать';
        off.addEventListener('click', async () => {
          off.disabled = true;
          try {
            await buddy.removeAsk(kind, index, item.text);
          } catch (err) {
            alert(`Не получилось: ${err.message}`);
          } finally {
            memStats();
          }
        });
        ask.append(q, off);
        text.append(ask);
      }
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'удалить';
      del.addEventListener('click', async () => {
        del.disabled = true; // двойной клик не должен снести соседнюю запись
        li.style.opacity = '0.4';
        try {
          await buddy.removeMemory(kind, index, item.text);
        } catch (err) {
          alert(`Не получилось удалить: ${err.message}`);
        } finally {
          memStats();
        }
      });
      li.append(tag, text, del);
      ul.appendChild(li);
    });
  }
}
$('clearMem').addEventListener('click', async () => {
  if (!confirm('Стереть всю долгую память бадди? Это не отменить.')) return;
  try {
    await buddy.clearMemory();
  } catch (err) {
    alert(`Не получилось стереть: ${err.message}`);
  } finally {
    memStats();
  }
});
memStats();
$('save').addEventListener('click', save);
['voicePitch', 'voiceRate', 'size'].forEach((f) => $(f).addEventListener('input', outputs));
$('testVoice').addEventListener('click', () => {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance('Привет! Это я, Клод. Как тебе мой голосок?');
  const v = speechSynthesis.getVoices().find((x) => x.name === $('voiceName').value);
  if (v) {
    u.voice = v;
    u.lang = v.lang;
  } else u.lang = 'ru-RU';
  u.pitch = Number($('voicePitch').value);
  u.rate = Number($('voiceRate').value);
  speechSynthesis.speak(u);
});
// нейроголос слушаем тут же: звук готовит main по СОХРАНЁННЫМ настройкам
let testCtx = null;
$('testNeural').addEventListener('click', async () => {
  $('ttsTestState').textContent = '…';
  const t0 = performance.now();
  const r = await buddy.tts('Привет! Это я, Клод. Хочешь, расскажу, почему небо голубое?', { emotion: 'happy' });
  if (!r?.ok) {
    $('ttsTestState').textContent = r?.code === 'tts_not_configured' ? ($('ttsProvider').value === 'elevenlabs' && !/^[A-Za-z0-9]{20}$/.test($('ttsVoice').value.trim()) ? 'не настроен: нужен voice_id голоса ElevenLabs' : 'не настроен: нужен ключ') : r?.code === 'tts_voice' ? 'ElevenLabs не знает такой голос — нужен voice_id' : r?.code === 'tts_model' ? `модель выключена — возьми ElevenLabs или Яндекс (${r?.message || ''})` : `не вышло: ${r?.message || r?.code}`;
    return;
  }
  testCtx = testCtx || new AudioContext();
  const buf = await testCtx.decodeAudioData(r.audio);
  const src = testCtx.createBufferSource();
  src.buffer = buf;
  src.connect(testCtx.destination);
  src.start();
  $('ttsTestState').textContent = `ответ за ${Math.round(performance.now() - t0)} мс`;
});
load();
