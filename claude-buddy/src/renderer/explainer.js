// Объяснялка: окошко с маленькой 3D-сценкой и подписями по шагам. Сцену описывает Claude
// (show_explainer, проверка — explainer-spec.mjs), здесь только рисуем. Своя WebGL-сцена и свой цикл кадров,
// который крутится только пока окошко открыто.
import * as THREE from '../../node_modules/three/build/three.module.js';

const PALETTE = ['#ff8a5b', '#4fb3ff', '#7ad36b', '#ffd04d', '#c58bff', '#ff6f91', '#46d5c3'];
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const TEXT_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
// мультик: рожица колобка на сцену; кадр видео 640×360 (16:9), не дольше минуты
const CARTOON_EMO = ['happy', 'surprised', 'thinking', 'happy', 'love', 'smug'];
const CARTOON_MAX_SEC = 60;
const REC_W = 640;
const REC_H = 360;
// mp4 (H.264) открывается везде, включая телефоны; нет — webm (Chromium/Electron), vp8 дешевле vp9 для процессора
const REC_TYPES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
// музыкальная шкатулка: 16 нот мягкой пентатоники (C-dur), один раз в буфер — потом крутится петлёй на аудиопотоке,
// главный поток и кадры не трогает (несколько мс при старте записи)
let boxBuf = null;
function musicBox(rate) {
  if (boxBuf?.sampleRate === rate) return boxBuf;
  const notes = [72, 76, 79, 76, 74, 77, 81, 77, 72, 76, 79, 84, 81, 79, 76, 74];
  const step = 0.5625; // ≈ 107 ударов в минуту, спокойно
  const len = Math.ceil(notes.length * step * rate);
  const ctx = new OfflineAudioContext(1, len, rate);
  boxBuf = ctx.createBuffer(1, len, rate);
  const d = boxBuf.getChannelData(0);
  notes.forEach((m, i) => {
    const f = 440 * 2 ** ((m - 69) / 12);
    const s0 = Math.floor(i * step * rate);
    const n = Math.min(len - s0, Math.floor(1.4 * rate));
    for (let k = 0; k < n; k++) {
      const t = k / rate;
      const env = Math.min(1, t * 200) * Math.exp(-t * 3.2);
      d[(s0 + k) % len] += env * 0.12 * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t));
    }
  });
  return boxBuf;
}
export const recMime = () => (typeof MediaRecorder === 'undefined' ? '' : REC_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '');

// надпись для кадра видео: перенос по словам, до lines строк; full — во весь кадр (заставка, загадка)
function hudTexture(text, { px = 24, weight = 700, maxW = REC_W - 40, lines = 3, full = false, bg = 'rgba(20, 16, 34, 0.74)' } = {}) {
  const font = `${weight} ${px}px ${TEXT_FONT}`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font;
  const pad = 14;
  const rows = [];
  let cur = '';
  for (const w of text.split(' ')) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && probe.measureText(t).width > maxW - pad * 2) {
      rows.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) rows.push(cur);
  if (rows.length > lines) {
    rows.length = lines;
    rows[lines - 1] += '…';
  }
  const lh = Math.round(px * 1.28);
  const w = full ? REC_W : Math.min(maxW, Math.ceil(Math.max(...rows.map((r) => probe.measureText(r).width))) + pad * 2);
  const h = full ? REC_H : Math.ceil(rows.length * lh + pad * 1.2);
  const tex = canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    if (full) g.fillRect(0, 0, w, h);
    else {
      const r = Math.min(16, h / 2);
      g.beginPath();
      g.roundRect ? g.roundRect(0, 0, w, h, r) : g.rect(0, 0, w, h);
      g.fill();
    }
    g.font = font;
    g.fillStyle = '#fff6ef';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const top = h / 2 - ((rows.length - 1) * lh) / 2;
    rows.forEach((r, i) => g.fillText(r, w / 2, top + i * lh));
  });
  return { tex, w, h };
}

const CSS = `
.explainer { display: flex; flex-direction: column; overflow: hidden; border-radius: 18px;
  background: linear-gradient(180deg, rgba(27, 33, 64, 0.88), rgba(52, 38, 72, 0.88));
  border: 1px solid rgba(255, 255, 255, 0.22); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); color: #fff6ef;
  font: 600 14px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
  transform-origin: 50% 100%; animation: explIn 0.35s cubic-bezier(.2, 1.4, .4, 1); }
.explainer[hidden] { display: none; }
.explainer.closing { animation: explOut 0.22s ease-in forwards; }
@keyframes explIn { from { opacity: 0; transform: scale(0.85) translateY(10px); } }
@keyframes explOut { to { opacity: 0; transform: scale(0.9) translateY(8px); } }
.explainer .ex-head { display: flex; align-items: center; gap: 8px; padding: 8px 8px 4px 14px; }
.explainer .ex-title { flex: 1; min-width: 0; font-size: 15px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.explainer button { font: inherit; color: inherit; cursor: pointer; border: 0; background: rgba(255, 255, 255, 0.14);
  border-radius: 999px; min-width: 32px; height: 32px; padding: 0 10px; -webkit-tap-highlight-color: transparent; }
.explainer button:active { transform: scale(0.94); }
.explainer button:disabled { opacity: 0.35; }
.explainer .ex-stage { position: relative; flex: 1; min-height: 80px; }
.explainer canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; }
.explainer .ex-cap { padding: 6px 14px 4px; min-height: 2.7em; font-size: 15px; }
.explainer .ex-cap.swap { animation: capIn 0.3s ease-out; }
@keyframes capIn { from { opacity: 0; transform: translateY(4px); } }
.explainer .ex-nav { display: flex; align-items: center; gap: 8px; padding: 4px 10px 10px; }
.explainer .ex-dots { flex: 1; display: flex; justify-content: center; gap: 6px; }
.explainer .ex-dots i { width: 7px; height: 7px; border-radius: 50%; background: rgba(255, 255, 255, 0.3); transition: background 0.2s, transform 0.2s; }
.explainer .ex-dots i.on { background: #ffb38a; transform: scale(1.35); }
.explainer .ex-play, .explainer .ex-save, .explainer .ex-rec { display: none; }
.explainer.cartoon .ex-play, .explainer.cartoon .ex-save:not([hidden]) { display: inline-block; }
.explainer.cartoon .ex-cap { text-align: center; font-size: 16px; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45); }
.explainer .ex-card { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  padding: 12px 16px; text-align: center; font-size: 21px; font-weight: 800; background: rgba(20, 16, 34, 0.5); pointer-events: none; animation: capIn 0.3s ease-out; }
.explainer .ex-card[hidden] { display: none; }
.explainer .ex-card.end { pointer-events: auto; font-size: 17px; background: rgba(20, 16, 34, 0.62); }
.explainer .ex-card small { font-size: 13px; font-weight: 600; opacity: 0.85; }
.explainer .ex-card .row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.explainer .ex-card .row button { height: 36px; padding: 0 14px; background: #ffb38a; color: #2a1a12; }
.explainer.rec .ex-rec { display: inline; color: #ff7b7b; font-size: 12px; font-weight: 800; animation: recBlink 1s steps(2) infinite; }
@keyframes recBlink { 50% { opacity: 0.35; } }
.explainer.rec .ex-cap, .explainer.rec .ex-card { visibility: hidden; }
.explainer.rec canvas { object-fit: contain; pointer-events: none; }
.explainer.rec .ex-nav button { opacity: 0.35; pointer-events: none; }
/* низкое окошко (телефон SE, ноутбук 125–150 %): поджимаем шапку, подпись и кнопки — каждый пиксель сцене */
@media (max-height: 700px) {
  .explainer .ex-head { padding: 5px 6px 0 12px; }
  .explainer .ex-title { font-size: 14px; }
  .explainer .ex-cap { padding: 4px 12px 2px; min-height: 2.6em; font-size: 14px; line-height: 1.3; }
  .explainer.cartoon .ex-cap { font-size: 15px; }
  .explainer .ex-nav { padding: 2px 8px 7px; }
  .explainer button { min-width: 30px; height: 30px; }
}
/* [фикс QA59] телефон боком (высота ≤ 500): шапка + сцена (мин. 80) + подпись + кнопки не влезают в шторку 40vh (156 px на 390) —
   ряд «‹ … ›» уезжал под поле ввода и не нажимался. Кнопки — поверх окошка по бокам, на уровне сцены */
@media (max-height: 500px) and (orientation: landscape) {
  .explainer .ex-nav { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%); padding: 0 6px; pointer-events: none; }
  .explainer .ex-nav > * { pointer-events: auto; }
  .explainer .ex-dots { pointer-events: none; visibility: hidden; }
  .explainer .ex-cap { padding-left: 44px; padding-right: 44px; }
}
/* облачко легло поверх окошка (мало места над головой) — подпись шага наверх, под заголовок: облачко закроет низ сцены, а не текст */
.explainer.tight .ex-head { order: -2; }
.explainer.tight .ex-cap { order: -1; padding-top: 0; }
`;

function injectCss() {
  if (document.getElementById('explainer-css')) return;
  const s = document.createElement('style');
  s.id = 'explainer-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function emojiSprite(ch, size) {
  const tex = canvasTexture(160, 160, (g, w, h) => {
    g.font = `120px ${EMOJI_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, w / 2, h / 2 + 8);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.setScalar(size * 1.25);
  return s;
}

function textSprite(text, height, { bg = 'rgba(20, 16, 34, 0.72)', fg = '#fff6ef', weight = 700 } = {}) {
  const px = 44;
  const pad = 18;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `${weight} ${px}px ${TEXT_FONT}`;
  const tw = Math.ceil(probe.measureText(text).width);
  const w = Math.min(1024, tw + pad * 2);
  const h = px + pad * 1.2;
  const tex = canvasTexture(w, h, (g) => {
    if (bg) {
      g.fillStyle = bg;
      const r = h / 2;
      g.beginPath();
      g.moveTo(r, 0);
      g.arcTo(w, 0, w, h, r);
      g.arcTo(w, h, 0, h, r);
      g.arcTo(0, h, 0, 0, r);
      g.arcTo(0, 0, w, 0, r);
      g.fill();
    }
    g.font = `${weight} ${px}px ${TEXT_FONT}`;
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2, w - pad);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set((height * w) / h, height, 1);
  s.renderOrder = 10;
  return s;
}

let glowTex = null;
function glowTexture() {
  if (!glowTex) {
    glowTex = canvasTexture(128, 128, (g, w, h) => {
      const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)');
      grd.addColorStop(0.35, 'rgba(255,255,255,0.35)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    });
  }
  return glowTex;
}

function safeColor(c, i) {
  const col = new THREE.Color(PALETTE[i % PALETTE.length]);
  if (c) {
    try {
      col.setStyle(c);
    } catch {
      /* неизвестное имя цвета — остаётся палитра */
    }
  }
  return col;
}

// высота «тела» объекта — над ней вешаем подпись
function bodyHeight(o) {
  if (o.kind === 'emoji') return o.size * 1.25;
  if (o.kind === 'text' || o.kind === 'arrow') return 0.3;
  if (o.kind === 'torus' || o.kind === 'ring') return o.size * 0.3;
  return o.size;
}

function buildObject(o, i) {
  const group = new THREE.Group();
  const col = safeColor(o.color, i);
  const mat = () =>
    new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.55,
      metalness: 0.05,
      flatShading: true,
      emissive: o.glow ? col : new THREE.Color(0),
      emissiveIntensity: o.glow ? 0.9 : 0,
    });
  const s = o.size;
  let body;
  switch (o.kind) {
    case 'sphere':
      body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 * s, 2), mat());
      break;
    case 'box':
      body = new THREE.Mesh(new THREE.BoxGeometry(0.8 * s, 0.8 * s, 0.8 * s), mat());
      break;
    case 'cylinder':
      body = new THREE.Mesh(new THREE.CylinderGeometry(0.35 * s, 0.35 * s, s, 18), mat());
      break;
    case 'cone':
      body = new THREE.Mesh(new THREE.ConeGeometry(0.45 * s, s, 18), mat());
      break;
    case 'torus':
      body = new THREE.Mesh(new THREE.TorusGeometry(0.4 * s, 0.14 * s, 10, 28), mat());
      break;
    case 'ring': {
      // плоское кольцо-«дорожка» (орбита, круговорот)
      body = new THREE.Mesh(new THREE.TorusGeometry(s, 0.025 * Math.max(1, s), 6, 64), mat());
      body.rotation.x = Math.PI / 2;
      break;
    }
    case 'emoji':
      body = emojiSprite(o.emoji, s);
      break;
    case 'text':
      body = textSprite(o.text, 0.42 * s, { bg: '', fg: `#${col.getHexString()}`, weight: 800 });
      break;
    case 'arrow': {
      body = new THREE.Group();
      const from = new THREE.Vector3(...o.pos);
      const dir = new THREE.Vector3(...o.to).sub(from);
      const len = Math.max(0.2, dir.length());
      const head = Math.min(0.45 * s, len * 0.4);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.06 * s, len - head, 8), mat());
      shaft.position.y = (len - head) / 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18 * s, head, 12), mat());
      tip.position.y = len - head / 2;
      body.add(shaft, tip);
      body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      break;
    }
    default:
      body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 * s, 1), mat());
  }
  group.add(body);
  if (o.glow) {
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    halo.scale.setScalar(2.4 * s);
    group.add(halo);
  }
  if (o.label) {
    const lab = textSprite(o.label, 1);
    lab.userData.label = lab.scale.x; // ширина при высоте 1 — во frame() держим подписи одного экранного размера
    lab.position.y = bodyHeight(o) / 2 + 0.32;
    if (o.kind === 'arrow') lab.position.set(...new THREE.Vector3(...o.to).sub(new THREE.Vector3(...o.pos)).multiplyScalar(0.5).toArray()).add(new THREE.Vector3(0, 0.3, 0));
    group.add(lab);
  }
  group.position.set(...o.pos);
  group.scale.setScalar(0.0001);
  group.userData = { o, body, base: new THREE.Vector3(...o.pos), vis: 0, target: 0, angle: Math.atan2(o.pos[2], o.pos[0]) || 0, phase: i * 0.9 };
  return group;
}

function disposeTree(root) {
  root.traverse((n) => {
    if (!n.isSprite) n.geometry?.dispose?.(); // у спрайтов геометрия общая на весь three.js — её не трогаем
    const m = n.material;
    if (m) {
      if (m.map && m.map !== glowTex) m.map.dispose();
      m.dispose();
    }
  });
}

export class Explainer {
  /** root — пустой контейнер; позицию и размер задаёт платформа (CSS), содержимое строим здесь. */
  constructor(root, { onClose, onStep } = {}) {
    injectCss();
    this.root = root;
    this.onClose = onClose;
    this.onStep = onStep;
    root.classList.add('explainer');
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.innerHTML = `
      <div class="ex-head"><div class="ex-title"></div><span class="ex-rec">● запись</span><button type="button" class="ex-close" aria-label="Закрыть">✕</button></div>
      <div class="ex-stage"><canvas></canvas><div class="ex-card" hidden></div></div>
      <div class="ex-cap" aria-live="polite"></div>
      <div class="ex-nav"><button type="button" class="ex-prev" aria-label="Назад">‹</button><button type="button" class="ex-play" aria-label="Пауза">❚❚</button><div class="ex-dots"></div><button type="button" class="ex-save" aria-label="Сохранить видео">🎬</button><button type="button" class="ex-next" aria-label="Дальше">›</button></div>`;
    const q = (s) => root.querySelector(s);
    this.els = { title: q('.ex-title'), stage: q('.ex-stage'), canvas: q('canvas'), cap: q('.ex-cap'), dots: q('.ex-dots'), prev: q('.ex-prev'), next: q('.ex-next'), play: q('.ex-play'), save: q('.ex-save'), card: q('.ex-card') };
    q('.ex-close').addEventListener('click', () => this.close());
    // в мультике стрелки — перемотка по сценам с озвучкой
    const seek = (i) => (this.cartoon ? this.cartoonSeek(i) : this.go(i, true));
    this.els.prev.addEventListener('click', () => seek(this.step - 1));
    this.els.next.addEventListener('click', () => seek(this.step + 1 >= this.spec.steps.length ? 0 : this.step + 1));
    this.els.play.addEventListener('click', () => this.cartoonToggle());
    this.els.save.addEventListener('click', () => this.record());
    this.els.card.addEventListener('click', (e) => {
      const act = e.target.closest?.('[data-act]')?.dataset.act;
      if (act === 'again') this.cartoonSeek(0, true);
      else if (act === 'save') this.record();
      else if (act === 'take' && this.video) this.takeVideo(true);
    });
    this.open = false;
    this.renderer = null;
    this.raf = 0;
    this.drag = null;
    this.yaw = 0;
    this.pitch = 0.42;
    this.userYaw = 0;
    const c = this.els.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, yaw: this.userYaw, pitch: this.pitch };
      c.setPointerCapture?.(e.pointerId);
      c.style.cursor = 'grabbing';
      this.manual = true;
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.userYaw = this.drag.yaw - (e.clientX - this.drag.x) * 0.01;
      this.pitch = Math.min(1.25, Math.max(-0.2, this.drag.pitch + (e.clientY - this.drag.y) * 0.008));
    });
    const up = () => {
      this.drag = null;
      c.style.cursor = '';
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('lostpointercapture', up);
  }

  ensureRenderer() {
    if (this.renderer) return;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.els.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(this.maxPr || 2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.scene.add(new THREE.HemisphereLight(0xfff4e8, 0x3a3060, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(4, 7, 6);
    this.scene.add(sun);
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.center = new THREE.Vector3();
    this.centerTo = new THREE.Vector3();
    this.dist = 8;
    this.distTo = 8;
  }

  show(spec) {
    this.ensureRenderer();
    this.clearWorld();
    this.cartoonReset();
    this.spec = spec;
    this.byId = new Map();
    spec.objects.forEach((o, i) => {
      const g = buildObject(o, i);
      this.byId.set(o.id, g);
      this.world.add(g);
    });
    this.els.title.textContent = spec.title;
    this.els.dots.innerHTML = spec.steps.map(() => '<i></i>').join('');
    this.els.dots.hidden = spec.steps.length < 2;
    this.manual = Boolean(spec.cartoon); // мультик листает его голос (cartoonAt), а не таймер и не фразы ответа; рисуем 30 к/с
    this.userYaw = 0;
    this.pitch = 0.42;
    this.t = 0;
    this.swayT = 0;
    this.drag = null;
    clearTimeout(this.closeTimer);
    this.closingUntil = 0;
    this.root.classList.remove('closing');
    this.root.hidden = false;
    this.open = true;
    this.go(0, false, true);
    if (spec.cartoon) this.cartoonStart();
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }
  }

  go(i, byUser = false, snap = false) {
    if (!this.spec) return;
    const n = this.spec.steps.length;
    this.step = Math.max(0, Math.min(n - 1, i));
    if (byUser) this.manual = true;
    const st = this.spec.steps[this.step];
    const vis = st.show ? new Set(st.show) : null;
    if (vis && st.focus) vis.add(st.focus); // камера не должна смотреть в пустоту
    // объект на орбите тянет за собой центр — его тоже показываем
    if (vis) for (const id of [...vis]) {
      const o = this.byId.get(id)?.userData.o;
      if (o?.orbit) vis.add(o.orbit.around);
    }
    for (const [id, g] of this.byId) g.userData.target = !vis || vis.has(id) ? 1 : 0;
    const cap = this.els.cap;
    cap.textContent = st.text;
    if (this.rec) this.hudSet('sub', st.text);
    cap.classList.remove('swap');
    void cap.offsetWidth;
    cap.classList.add('swap');
    [...this.els.dots.children].forEach((d, k) => d.classList.toggle('on', k === this.step));
    this.els.prev.disabled = this.step === 0;
    this.els.next.textContent = this.step === n - 1 && n > 1 ? '↻' : '›';
    this.els.next.disabled = n < 2;
    this.stepAt = performance.now();
    this.stepMs = 3800 + st.text.length * 55;
    this.focusId = st.focus;
    if (st.focus) this.byId.get(st.focus).userData.pop = 1;
    this.fit(snap);
    this.onStep?.(this.step, n);
  }

  // камера: по центру видимых объектов (или фокуса) и так, чтобы всё влезло
  fit(snap) {
    const box = new THREE.Box3();
    let any = false;
    for (const g of this.byId.values()) {
      const { o, target } = g.userData;
      if (!target) continue;
      const r = o.kind === 'ring' ? o.size : Math.max(0.3, bodyHeight(o) / 2);
      const p = o.orbit ? this.byId.get(o.orbit.around).userData.base : g.userData.base;
      // орбита и кольцо лежат в плоскости XZ — по высоте не раздуваем
      const flat = o.orbit ? o.orbit.radius + r : o.kind === 'ring' ? r : 0;
      const e = new THREE.Vector3(Math.max(flat, r), o.kind === 'ring' ? 0.2 : r + (o.label ? 0.35 : 0), Math.max(flat, r));
      box.expandByPoint(p.clone().sub(e));
      box.expandByPoint(p.clone().add(e));
      if (o.move) box.expandByPoint(new THREE.Vector3(...o.move));
      if (o.kind === 'arrow') box.expandByPoint(new THREE.Vector3(...o.to));
      if (o.bounce) box.expandByPoint(g.userData.base.clone().add(new THREE.Vector3(0, o.bounce + r, 0)));
      any = true;
    }
    if (!any) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(2, 2, 2));
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    const f = this.focusId && this.byId.get(this.focusId);
    this.centerTo.copy(f ? f.userData.base.clone().lerp(mid, 0.4) : mid);
    const aspect = this.camera.aspect || 1;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    // камера качается по кругу — ширину берём с запасом на глубину; сверху смотрим под углом — высоте добавляем глубину
    const wide = Math.max(size.x, size.z * 0.8);
    const tall = size.y + size.z * Math.sin(this.pitch) * 0.6;
    const d = Math.max(tall / 2 / tan, wide / 2 / (tan * aspect)) + Math.max(size.x, size.z) * 0.35;
    this.distTo = Math.max(2.2, d * (f ? 0.8 : 1));
    // кадр видео: снизу субтитры на треть высоты — чуть отъезжаем и поднимаем сцену над ними
    if (this.rec) {
      this.distTo *= 1.15;
      this.centerTo.y -= this.distTo * 0.1;
    }
    if (snap) {
      this.center.copy(this.centerTo);
      this.dist = this.distTo;
    }
  }

  resize() {
    // запись: кадр видео 640×360 при любом окошке (на экране — с полями, object-fit: contain)
    const [w, h] = this.rec ? [REC_W, REC_H] : [this.els.stage.clientWidth, this.els.stage.clientHeight];
    if (!w || !h) return;
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(this.rec ? 1 : Math.min(this.maxPr || 2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fit(false);
  }

  frame(now) {
    this.raf = 0;
    if (!this.open && !this.closingUntil) return;
    // ровные ~60 к/с: на 120-Гц экране второй WebGL-контекст иначе рисовал бы каждый vsync — вдвое больше работы
    // мультик идёт сам и никто не крутит — 30 к/с хватает (и запись видео 30 к/с): второй WebGL-контекст вдвое дешевле
    if (now - this.last < (this.cartoon && !this.drag ? 1000 / 30 - 4 : 11)) {
      this.raf = requestAnimationFrame((t) => this.frame(t));
      return;
    }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    this.resize();
    // пока он рассказывает этот же ответ, шаги листает речь (hold), а таймер ждёт — иначе убегает вперёд
    if (this.hold?.()) this.stepAt = now;
    else if (!this.manual && (this.spec.steps.length < 2 || now - this.stepAt > this.stepMs)) {
      if (this.step < this.spec.steps.length - 1) this.go(this.step + 1);
      else this.manual = true; // показали всё — дальше листает сам ребёнок
    }
    for (const g of this.byId.values()) this.animate(g, dt);
    const lh = this.dist * 0.055; // ≈ 7% высоты окошка, на любом удалении камеры
    for (const g of this.byId.values()) {
      for (const c of g.children) if (c.userData.label) c.scale.set(c.userData.label * lh / Math.max(0.2, g.scale.x), lh / Math.max(0.2, g.scale.x), 1);
    }
    this.center.lerp(this.centerTo, 1 - Math.exp(-dt * 3));
    this.dist += (this.distTo - this.dist) * (1 - Math.exp(-dt * 3));
    // лёгкое покачивание, чтобы было видно, что это 3D; тянешь пальцем — крутишь сам
    if (!this.drag) this.swayT += dt; // пока держишь — покачивание замирает, а не обнуляется (без рывка)
    this.yaw = this.userYaw + Math.sin(this.swayT * 0.35) * 0.45;
    const cp = Math.cos(this.pitch);
    this.camera.position.set(
      this.center.x + Math.sin(this.yaw) * cp * this.dist,
      this.center.y + Math.sin(this.pitch) * this.dist,
      this.center.z + Math.cos(this.yaw) * cp * this.dist
    );
    this.camera.lookAt(this.center);
    this.declutter(dt); // [ярлыки] подписи не наезжают друг на друга
    if (this.rec) {
      // кадр видео: сцена на фоне-градиенте + субтитры/заставка поверх, тем же WebGL-контекстом (без второго холста и readPixels)
      const R = this.renderer;
      R.autoClear = false;
      R.clear();
      R.render(this.scene, this.camera);
      R.clearDepth();
      R.render(this.hud, this.hudCam);
      R.autoClear = true;
    } else this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  // [ярлыки] подписи — экранные прямоугольники (проекция камеры). Пары, что пересекаются, расходятся по вертикали
  // (верхняя — вверх, нижняя — вниз, не дальше 2,5 высоты подписи), вылезшие за край окошка — внутрь. Сдвиг — плавный, без дрожи.
  // ≤ 16 подписей × 8 проходов — копейки на кадр, без аллокаций в цикле (кроме массива L)
  declutter(dt) {
    const W = this.w;
    const H = this.h;
    const cam = this.camera;
    if (!W || !H || !this.byId) return;
    cam.updateMatrixWorld();
    const k = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const v = (this.lv ||= new THREE.Vector3());
    const L = [];
    for (const g of this.byId.values()) {
      if (!g.visible) continue;
      for (const c of g.children) {
        if (!c.userData.label) continue;
        const b = (c.userData.base ||= c.position.clone());
        v.copy(b).multiplyScalar(g.scale.x).add(g.position).applyMatrix4(cam.matrixWorldInverse);
        if (v.z > -0.05) continue;
        const ppw = H / (k * -v.z); // пикселей на единицу мира на этой глубине
        v.applyMatrix4(cam.projectionMatrix);
        L.push({ c, s: g.scale.x, ppw, x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, w: c.scale.x * g.scale.x * ppw, h: c.scale.y * g.scale.x * ppw, dx: 0, dy: 0 });
      }
    }
    // край окошка и предел сдвига (2,5 высоты подписи)
    const edge = (l) => {
      l.dy = Math.max(-2.5 * l.h, Math.min(2.5 * l.h, l.dy));
      const x = l.x + l.dx;
      const y = l.y + l.dy;
      if (l.w < W - 8) l.dx += Math.max(0, 4 - (x - l.w / 2)) - Math.max(0, x + l.w / 2 - (W - 4));
      if (l.h < H - 4) l.dy += Math.max(0, 2 - (y - l.h / 2)) - Math.max(0, y + l.h / 2 - (H - 2));
    };
    L.forEach(edge);
    // порядок сверху вниз — по тому, как подписи стоят на экране сейчас (со сдвигом прошлых кадров): у края и при равной
    // высоте пары не меняются местами каждый кадр (иначе верхняя упирается в край, нижняя скачет туда-сюда и наезд остаётся)
    for (const l of L) l.key = l.y - (l.c.userData.off?.y || 0) * l.ppw;
    L.sort((a, b) => a.key - b.key);
    for (let it = 0; it < 10; it++) {
      let moved = false;
      for (let i = 0; i < L.length; i++) {
        for (let j = i + 1; j < L.length; j++) {
          const a = L[i]; // a — выше b
          const b = L[j];
          const ox = (a.w + b.w) / 2 + 3 - Math.abs(a.x + a.dx - b.x - b.dx);
          const oy = (a.h + b.h) / 2 + 2 - (b.y + b.dy - (a.y + a.dy));
          if (ox <= 0 || oy <= 0) continue;
          a.dy -= oy / 2;
          b.dy += oy / 2;
          moved = true;
        }
      }
      L.forEach(edge);
      if (!moved) break;
    }
    const right = (this.lr ||= new THREE.Vector3()).setFromMatrixColumn(cam.matrixWorld, 0);
    const up = (this.lu ||= new THREE.Vector3()).setFromMatrixColumn(cam.matrixWorld, 1);
    const f = 1 - Math.exp(-dt * 10);
    for (const l of L) {
      const o = (l.c.userData.off ||= { x: 0, y: 0 }); // в единицах мира: масштаб группы (пружинка, пульс) его не дёргает
      o.x += (l.dx / l.ppw - o.x) * f;
      o.y += (-l.dy / l.ppw - o.y) * f;
      if (l.s < 0.05) continue;
      l.c.position.copy(l.c.userData.base).addScaledVector(right, o.x / l.s).addScaledVector(up, o.y / l.s);
    }
  }

  animate(g, dt) {
    const u = g.userData;
    const { o } = u;
    const speed = o.grow ? 1.2 : 4.5;
    u.vis += (u.target - u.vis) * (1 - Math.exp(-dt * speed));
    if (u.target && u.vis > 0.995) u.vis = 1;
    let s = u.target && !o.grow ? 1 - Math.pow(1 - u.vis, 2) * Math.cos(u.vis * 9) : u.vis; // пружинка при появлении
    if (o.pulse) s *= 1 + Math.sin(this.t * 4 + u.phase) * 0.08;
    if (u.pop) {
      u.pop = Math.max(0, u.pop - dt * 1.6);
      s *= 1 + Math.sin((1 - u.pop) * Math.PI) * 0.18;
    }
    g.scale.setScalar(Math.max(0.0001, s));
    g.visible = s > 0.002;
    const p = g.position.copy(u.base);
    if (o.orbit) {
      const c = this.byId.get(o.orbit.around).position;
      u.angle += o.orbit.speed * Math.PI * 2 * dt;
      p.set(c.x + Math.cos(u.angle) * o.orbit.radius, c.y + (u.base.y - this.byId.get(o.orbit.around).userData.base.y), c.z + Math.sin(u.angle) * o.orbit.radius);
    }
    if (o.move) {
      const k = (1 - Math.cos(this.t * 0.9 + u.phase)) / 2;
      p.lerp(new THREE.Vector3(...o.move), k);
    }
    if (o.bounce) p.y += Math.abs(Math.sin(this.t * 3 + u.phase)) * o.bounce;
    if (o.spin && o.kind !== 'emoji' && o.kind !== 'text') u.body.rotation.y += o.spin * Math.PI * 2 * dt;
    if (o.spin && o.kind === 'emoji') u.body.material.rotation += o.spin * Math.PI * 2 * dt * 0.25;
  }

  // ---------- мультик: сцены играют сами под голос колобка ----------
  // Платформа даёт: narrate(lines, restart) — поставить реплики в очередь голоса (каждая с scene), hush() — замолчать,
  // audioTap() — AudioNode(ы) для звука в видео, onVideo(video, byTap) — отдать файл (false — нужен тап по «Забрать видео»).
  // Обратно платформа зовёт cartoonAt(scene) на старте реплики, cartoonDone() после последней, cartoonStopped() если голос оборвали.
  cartoonReset() {
    this.recFinish(false);
    clearTimeout(this.cardTimer);
    this.cartoon = null;
    this.video = null;
    this.root.classList.remove('cartoon');
    this.els.card.hidden = true;
  }

  cartoonStart() {
    this.cartoon = { playing: false, ended: false, paused: false };
    this.root.classList.add('cartoon');
    this.els.save.hidden = !recMime() || !this.els.canvas.captureStream;
    this.showCard(`🎬 ${this.spec.title}`, 1800);
    this.cartoonPlay(0, false); // «Смотри!» перед окошком не обрываем — сцены встают в очередь за ним
  }

  cartoonLines(from) {
    const lines = this.spec.steps.slice(from).map((s, k) => ({ text: s.text, scene: from + k, emotion: CARTOON_EMO[(from + k) % CARTOON_EMO.length] }));
    if (this.spec.quiz) lines.push({ text: `Загадка! ${this.spec.quiz}`, scene: 'quiz', emotion: 'wink' });
    return lines;
  }

  cartoonPlay(from, restart) {
    const c = this.cartoon;
    if (!c || !this.narrate) return;
    this.quizHint = ''; // смотрит снова (старт, «Ещё раз», запись) — карточка опять «жду», а не прошлое «⭐ Верно!»
    this.narrate(this.cartoonLines(from), restart);
    Object.assign(c, { playing: true, ended: false, paused: false });
    this.els.play.textContent = '❚❚';
    this.els.play.setAttribute('aria-label', 'Пауза');
  }

  cartoonAt(i) {
    if (!this.open || !this.cartoon) return;
    if (i !== 'quiz') {
      if (i !== this.step) this.go(i);
      return;
    }
    const text = `❓ ${this.spec.quiz}`;
    this.els.cap.textContent = text;
    if (this.rec) this.hudSet('sub', text);
  }

  cartoonDone() {
    const c = this.cartoon;
    if (!c || !this.open) return;
    Object.assign(c, { playing: false, ended: true });
    this.els.play.textContent = '↻';
    this.els.play.setAttribute('aria-label', 'Ещё раз');
    this.endCard();
    if (this.rec) this.rec.end = setTimeout(() => this.recFinish(true), 2500); // финальная карточка — 2,5 с в кадре
  }

  cartoonStopped() {
    const c = this.cartoon;
    if (!c?.playing) return;
    c.playing = false;
    this.els.play.textContent = '▶';
    this.els.play.setAttribute('aria-label', 'Смотреть дальше');
    if (this.rec) this.recFinish(false); // запись с дыркой не отдаём
  }

  cartoonToggle() {
    const c = this.cartoon;
    if (!c || this.rec) return;
    if (c.playing) {
      this.hush?.();
      this.cartoonStopped();
      c.paused = true;
    } else this.cartoonSeek(c.ended ? 0 : this.step, true);
  }

  cartoonSeek(i, play = !this.cartoon?.paused) {
    if (!this.cartoon || this.rec) return;
    i = Math.max(0, Math.min(this.spec.steps.length - 1, i));
    this.showCard('');
    this.go(i, true);
    if (play) this.cartoonPlay(i, true);
  }

  showCard(text, ms = 0) {
    const card = this.els.card;
    clearTimeout(this.cardTimer);
    card.classList.remove('end');
    card.hidden = !text;
    card.textContent = text;
    if (this.rec) this.hudSet('card', text);
    if (text && ms) this.cardTimer = setTimeout(() => this.showCard(''), ms);
  }

  // подпись под загадкой: «жду» → «ответ у меня — слушай!» → «⭐ Верно!»
  setQuizHint(t) {
    this.quizHint = t;
    const h = this.open && this.els.card.querySelector('.quiz-hint');
    if (h && this.spec?.quiz) h.textContent = t;
  }

  endCard() {
    const q = this.spec.quiz;
    this.showCard(q ? `❓ ${q}` : 'Конец! 🎬');
    const card = this.els.card;
    card.classList.add('end');
    const hint = document.createElement('small');
    hint.textContent = q ? this.quizHint || 'Скажи мне ответ — я жду!' : 'Понравилось?';
    hint.className = 'quiz-hint';
    if (q) this.els.cap.textContent = ''; // вопрос — на карточке, в подписи второй раз не нужен
    const row = document.createElement('div');
    row.className = 'row';
    const btn = (act, label) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.act = act;
      b.textContent = label;
      row.append(b);
    };
    btn('again', '↻ Ещё раз');
    if (!this.els.save.hidden) btn(this.video?.pending ? 'take' : 'save', this.video?.pending ? '📥 Забрать видео' : '🎬 Сохранить видео');
    card.append(hint, row);
    if (this.rec) {
      this.hudSet('sub', ''); // загадка уже крупно на карточке
      this.hudSet('card', q ? `❓ ${q}` : 'Конец!');
    }
  }

  // «Сохранить видео»: проигрываем мультик заново с начала и пишем кадр окошка (30 к/с) + звук WebAudio
  record() {
    const c = this.cartoon;
    const mime = recMime();
    if (!c || this.rec || !this.open || !this.narrate) return;
    const cv = this.els.canvas;
    if (!mime || !cv.captureStream) return this.onVideo?.(null);
    this.video = null;
    this.go(0, true);
    this.cartoonPlay(0, true);
    const video = cv.captureStream(30);
    const audio = this.recAudio();
    const tracks = [...video.getVideoTracks(), ...(audio ? audio.dest.stream.getAudioTracks() : [])];
    let mr;
    try {
      mr = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 1500000 });
    } catch {
      video.getTracks().forEach((t) => t.stop());
      audio?.off();
      return this.onVideo?.(null);
    }
    const chunks = [];
    mr.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    // предохранитель: даже если голос завис, дольше минуты не пишем
    this.rec = { mr, chunks, video, audio, mime, t0: performance.now(), cap: setTimeout(() => this.recFinish(true), (CARTOON_MAX_SEC + 3) * 1000) };
    this.root.classList.add('rec');
    this.hudOn();
    this.w = 0; // resize() переключит холст на кадр 640×360
    this.showCard(`🎬 ${this.spec.title}`, 1800);
    mr.start(1000);
  }

  // звук в видео: узлы WebAudio от платформы — [узел, усиление] (лепет и звуки — sfx.master, нейро-голос — его шина;
  // узел из другого AudioContext тоже годится — сведём через поток). Системный speechSynthesis сюда не попадает никак
  recAudio() {
    try {
      const taps = [].concat(this.audioTap?.() || []).map((x) => (Array.isArray(x) ? x : [x, 1])).filter((x) => x[0]);
      const music = this.recMusic?.();
      if (!taps.length && !music) return null;
      // звуков нет (выключен звук, контекст ещё не создан) — шкатулке хватит своего контекста; запись идёт из тапа — разбудить можно
      const ctx = taps[0]?.[0].context || (this.musicCtx ||= new AudioContext());
      if (ctx.state !== 'running') ctx.resume?.().catch(() => {});
      const dest = ctx.createMediaStreamDestination();
      const undo = [];
      for (const [n, gain] of taps) {
        const g = ctx.createGain();
        g.gain.value = gain;
        g.connect(dest);
        if (n.context === ctx) {
          n.connect(g);
          undo.push(() => n.disconnect(g), () => g.disconnect());
        } else {
          const d = n.context.createMediaStreamDestination();
          n.connect(d);
          const src = ctx.createMediaStreamSource(d.stream);
          src.connect(g);
          undo.push(() => n.disconnect(d), () => src.disconnect(), () => g.disconnect());
        }
      }
      // голоса в записи нет (системный голос в запись не попадает) — тихая музыкальная шкатулка, чтобы видео не было немым
      if (music) {
        const src = ctx.createBufferSource();
        src.buffer = musicBox(ctx.sampleRate);
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = 0.5;
        src.connect(g).connect(dest);
        src.start();
        undo.push(() => src.stop(), () => g.disconnect());
      }
      return {
        dest,
        off: () => {
          for (const f of undo) {
            try {
              f();
            } catch {
              /* узел уже отключён */
            }
          }
        },
      };
    } catch {
      return null; // звука нет — видео всё равно пишем, с субтитрами
    }
  }

  recFinish(keep) {
    const r = this.rec;
    if (!r) return;
    this.rec = null;
    clearTimeout(r.cap);
    clearTimeout(r.end);
    this.root.classList.remove('rec');
    this.hudOff();
    this.w = 0; // вернуть холсту размер окошка
    const done = () => {
      r.video.getTracks().forEach((t) => t.stop());
      r.audio?.off();
      if (!keep || !r.chunks.length) return;
      const type = r.mime.split(';')[0];
      const name = (this.spec?.title || 'Мультик').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Мультик';
      this.video = { blob: new Blob(r.chunks, { type }), name, ext: type === 'video/mp4' ? 'mp4' : 'webm', sec: (performance.now() - r.t0) / 1000 };
      this.takeVideo(false);
    };
    if (r.mr.state === 'inactive') done();
    else {
      r.mr.onstop = done;
      r.mr.stop();
    }
  }

  async takeVideo(byTap) {
    const v = this.video;
    if (!v) return;
    let ok = true;
    try {
      ok = (await this.onVideo?.(v, byTap)) !== false;
    } catch {
      ok = false;
    }
    v.pending = !ok;
    if (this.open && this.cartoon?.ended && this.video === v) this.endCard();
  }

  // надписи кадра видео: отдельная орто-сцена; текстуры пересоздаются только при смене текста (раз в сцену), не каждый кадр
  hudOn() {
    if (!this.hud) {
      this.hud = new THREE.Scene();
      this.hudCam = new THREE.OrthographicCamera(0, REC_W, REC_H, 0, -1, 1);
      this.hudItems = {};
      this.bgTex = canvasTexture(4, 256, (g, w, h) => {
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, '#1b2140');
        grd.addColorStop(1, '#342648');
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
      });
    }
    this.scene.background = this.bgTex; // в видео нет прозрачности — фон как у окошка
    this.hudSet('title', `🎬 ${this.spec.title}`);
    this.hudSet('sub', this.els.cap.textContent);
  }

  hudOff() {
    if (!this.hud) return;
    this.scene.background = null;
    for (const k of Object.keys(this.hudItems)) this.hudSet(k, '');
  }

  hudSet(key, text) {
    const old = this.hudItems?.[key];
    if (old) {
      this.hud.remove(old);
      old.geometry.dispose();
      old.material.map.dispose();
      old.material.dispose();
      delete this.hudItems[key];
    }
    if (!text || !this.hud) return;
    const o =
      key === 'card'
        ? hudTexture(text, { px: 34, weight: 800, maxW: REC_W - 80, lines: 4, full: true, bg: 'rgba(20, 16, 34, 0.55)' })
        : key === 'title'
          ? hudTexture(text, { px: 18, lines: 1, maxW: REC_W - 24 })
          : hudTexture(text, { px: 24, weight: 700, lines: 3 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), new THREE.MeshBasicMaterial({ map: o.tex, transparent: true, depthTest: false, depthWrite: false }));
    if (key === 'card') mesh.position.set(REC_W / 2, REC_H / 2, 0);
    else if (key === 'title') mesh.position.set(12 + o.w / 2, REC_H - 12 - o.h / 2, 0);
    else mesh.position.set(REC_W / 2, 14 + o.h / 2, 0);
    mesh.renderOrder = key === 'card' ? 2 : 1;
    this.hud.add(mesh);
    this.hudItems[key] = mesh;
  }

  clearWorld() {
    if (!this.world) return;
    for (const c of [...this.world.children]) {
      this.world.remove(c);
      disposeTree(c);
    }
  }

  close() {
    if (!this.open) return;
    if (this.cartoon?.playing) this.hush?.(); // закрыли мультик — его голос тоже замолкает
    this.recFinish(false);
    this.open = false;
    this.root.classList.add('closing');
    this.closingUntil = performance.now() + 240;
    clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => {
      this.closingUntil = 0;
      if (this.open) return; // успели открыть заново
      this.root.hidden = true;
      this.root.classList.remove('closing');
      this.clearWorld();
      this.onClose?.();
    }, 240);
  }
}
