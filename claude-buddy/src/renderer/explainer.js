// Объяснялка: окошко с маленькой 3D-сценкой и подписями по шагам. Сцену описывает Claude
// (show_explainer, проверка — explainer-spec.mjs), здесь только рисуем. Своя WebGL-сцена и свой цикл кадров,
// который крутится только пока окошко открыто.
import * as THREE from '../../node_modules/three/build/three.module.js';

const PALETTE = ['#ff8a5b', '#4fb3ff', '#7ad36b', '#ffd04d', '#c58bff', '#ff6f91', '#46d5c3'];
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const TEXT_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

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
      <div class="ex-head"><div class="ex-title"></div><button type="button" class="ex-close" aria-label="Закрыть">✕</button></div>
      <div class="ex-stage"><canvas></canvas></div>
      <div class="ex-cap" aria-live="polite"></div>
      <div class="ex-nav"><button type="button" class="ex-prev" aria-label="Назад">‹</button><div class="ex-dots"></div><button type="button" class="ex-next" aria-label="Дальше">›</button></div>`;
    const q = (s) => root.querySelector(s);
    this.els = { title: q('.ex-title'), stage: q('.ex-stage'), canvas: q('canvas'), cap: q('.ex-cap'), dots: q('.ex-dots'), prev: q('.ex-prev'), next: q('.ex-next') };
    q('.ex-close').addEventListener('click', () => this.close());
    this.els.prev.addEventListener('click', () => this.go(this.step - 1, true));
    this.els.next.addEventListener('click', () => this.go(this.step + 1 >= this.spec.steps.length ? 0 : this.step + 1, true));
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
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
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
    this.manual = false;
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
    if (snap) {
      this.center.copy(this.centerTo);
      this.dist = this.distTo;
    }
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.els.stage;
    if (!w || !h) return;
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fit(false);
  }

  frame(now) {
    this.raf = 0;
    if (!this.open && !this.closingUntil) return;
    // всё показано и никто не крутит — хватит 30 кадров (окно оверлея не тормозится браузером в фоне)
    if (this.manual && !this.drag && now - this.last < 1000 / 30 - 4) {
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
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame((t) => this.frame(t));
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

  clearWorld() {
    if (!this.world) return;
    for (const c of [...this.world.children]) {
      this.world.remove(c);
      disposeTree(c);
    }
  }

  close() {
    if (!this.open) return;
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
