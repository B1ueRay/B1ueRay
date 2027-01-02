// Заглушка вместо Electron-моста: позволяет открыть бадди в обычном браузере (npm run preview)
// и посмотреть анимации без API-ключа. Отвечает заготовками с тегами эмоций.
export function createMock() {
  const listeners = { cursor: [], command: [], config: [], notice: [], chat: [], power: [], presence: [] };
  const emit = (k, v) => listeners[k].forEach((cb) => cb(v));
  const cfg = {
    has_apiKey: true, has_sttApiKey: false, sttReady: false, muted: true, model: 'claude-opus-5-5', effort: 'low',
    language: 'ru', voicePitch: 1.3, voiceRate: 1.08, voiceVolume: 1, allowScreen: true, peekWhileHidden: true, freeWill: true,
    sleepAfterMin: 5, size: 1, userName: '', hotkeys: {}, kidsMode: false, showLog: true,
    ...(window.__mockCfg || {}), // для тестов: детский режим и прочее до старта
  };
  const replies = [
    '[happy] Привет! Я тут, на своём грибе. [wink] Удобно, кстати.',
    '[laugh] Смотри, что умею! [jetpack] Уиии!',
    '[thinking] Хм, дай подумать… [surprised] О! Придумал! [laugh] Шучу, ни хрена не придумал.',
    '[love] Ты лучший пользователь на этом мониторе. [smug] Ну, единственный, но всё равно.',
  ];
  let n = 0;
  // [14] вопросы «на потом»: каждый отдаётся один раз (как takeCallback в main); window.__mockCallbacks — для тестов
  const callbacks = (window.__mockCallbacks = window.__mockCallbacks || { queue: ['Слушай, как там твоя игра на Rust?'], taken: 0, calls: 0 });
  // для превью/тестов: window.__mockEmit('power', {away:true}) или ('presence', {idle:0})
  window.__mockEmit = emit;
  window.addEventListener('mousemove', (e) => emit('cursor', { x: e.clientX, y: e.clientY, screenDir: -1 }));
  return {
    onCursor: (cb) => listeners.cursor.push(cb),
    onCommand: (cb) => listeners.command.push(cb),
    onConfig: (cb) => listeners.config.push(cb),
    onNotice: (cb) => listeners.notice.push(cb),
    onChatEvent: (cb) => listeners.chat.push(cb),
    onPower: (cb) => listeners.power.push(cb),
    onPresence: (cb) => listeners.presence.push(cb),
    setIgnoreMouse: () => {},
    dragStart: () => {},
    dragEnd: () => {},
    requestFocus: () => {},
    releaseFocus: () => {},
    getConfig: async () => ({ ...cfg }),
    setConfig: async (p) => Object.assign(cfg, p),
    openSettings: () => {},
    quit: () => {},
    abortChat: () => {},
    resetChat: () => {},
    memoryStats: async () => ({ user: 0, self: 0 }),
    clearMemory: async () => true,
    listMemory: async () => ({ user: [], self: [] }),
    removeMemory: async () => true,
    removeAsk: async () => true,
    takeCallback: async () => {
      callbacks.calls += 1;
      const q = callbacks.queue.shift() || null;
      if (q) callbacks.taken += 1;
      return q;
    },
    transcribe: async () => ({ ok: false, code: 'stt_not_configured', message: 'превью' }),
    saveVideo: async (buf, ext, name) => {
      window.__savedVideo = { size: buf.byteLength, ext, name }; // для тестов
      return { ok: true, file: `(превью) ${name}.${ext}` };
    },
    // для тестов: window.__mockTts(text, opts) → {ok, audio: ArrayBuffer} (и cfg.ttsReady в __mockCfg)
    tts: async (text, opts) => (window.__mockTts ? window.__mockTts(text, opts) : { ok: false, code: 'tts_not_configured' }),
    ttsCancel: () => window.__mockTtsCancel?.(),
    chat: (id, _text, withScreen, notes) => {
      window.__mockLastNotes = notes; // для тестов: что ушло в [контекст, не зачитывай: …]
      window.__mockChats = (window.__mockChats || 0) + 1; // для тестов: сколько ушло «в Claude»
      const text = window.__mockReply ? window.__mockReply : withScreen ? '[surprised] Ого, сколько окон! [laugh] Вкладок больше, чем у меня мыслей.' : replies[n++ % replies.length];
      const chunks = text.match(/.{1,6}/gs);
      let i = 0;
      if (withScreen) emit('chat', { id, type: 'tool', name: 'look_at_screen', input: {} });
      // __mockDrawing — как живой стрим: tool_start, через миг «drawing» (заголовок из аргументов), окошко — через 3 с
      if (window.__mockExplainer && window.__mockDrawing) {
        setTimeout(() => emit('chat', { id, type: 'tool_start', name: 'show_explainer' }), 900);
        setTimeout(() => emit('chat', { id, type: 'drawing', title: window.__mockExplainer.title }), 1200);
      }
      if (window.__mockExplainer) setTimeout(() => emit('chat', { id, type: 'explainer', spec: window.__mockExplainer }), window.__mockDrawing ? 4000 : 400);
      setTimeout(function tick() {
        if (i < chunks.length) {
          emit('chat', { id, type: 'text', delta: chunks[i++] });
          setTimeout(tick, 40);
        } else emit('chat', { id, type: 'done', stop: 'end_turn' });
      }, withScreen ? 1500 : 700);
    },
    __emit: emit,
  };
}
