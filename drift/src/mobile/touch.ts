import { Input } from "../engine/input";
import type { DriveInput } from "../core/physics";
import type { Action, Settings } from "../core/settings";

/**
 * Сенсорное управление поверх обычного Input: клавиатура и геймпад тоже работают.
 * Руль — три режима:
 *  - «drag»: тянешь палец вбок от точки касания (быстрый и точный);
 *  - «wheel»: руль на экране, крутишь его пальцем как настоящий; отпустил — он сам возвращается;
 *  - «tilt»: наклон телефона (только где браузер даёт датчик движения).
 * Справа педали газа/тормоза (аналоговые: чем выше палец на кнопке, тем сильнее)
 * и ручник, на который большой палец можно «съехать» с газа, не отрывая его.
 */
export type SteerMode = "drag" | "wheel" | "tilt" | "arrows";

type Zone = "steer" | "gas" | "brake" | "hand" | "left" | "right";

interface Touch {
  zone: Zone;
  x0: number;
  y0: number;
  x: number;
  y: number;
  /** режим руля: угол пальца вокруг центра на прошлом событии (рад) */
  a?: number;
}

/** Нормализация разницы углов в −π..π (для «раскрутки» руля через 180°). */
export function wrapAngle(d: number): number {
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export class TouchInput extends Input {
  private touches = new Map<number, Touch>();
  private edgesT = new Set<Action>();
  private queued = new Set<Action>();
  steerMode: SteerMode = "drag";
  /** drag: сколько пикселей пальца = полный руль. */
  steerRange = 70;
  /** wheel: на сколько градусов повернуть экранный руль до полного лока колёс. */
  wheelLockDeg = 100;
  /** Аналоговый газ (по высоте пальца на кнопке); по умолчанию газ — 100%, как в мобильных гонках. */
  analogGas = false;
  private wheelReleasedAt = 0;
  /** tilt: наклон телефона в градусах до полного лока. */
  tiltRangeDeg = 22;
  private wheelAngle = 0; // рад, + вправо
  private tiltRaw = 0;
  private tiltZero = 0;
  private tiltSeen = 0;
  private lastGas = 0;
  private steerKnob: HTMLElement;
  private steerBase: HTMLElement;
  private wheelEl: HTMLElement;
  private pads: Record<"gas" | "brake" | "hand", HTMLElement>;
  touchUsed = false;
  steerOut = 0;

  constructor(settings: () => Settings, root: HTMLElement) {
    super(settings);
    this.steerBase = root.querySelector("#steerBase")!;
    this.steerKnob = root.querySelector("#steerKnob")!;
    this.wheelEl = root.querySelector("#wheel")!;
    this.pads = { gas: root.querySelector("#gas")!, brake: root.querySelector("#brake")!, hand: root.querySelector("#hand")! };
    this.arrows = { left: root.querySelector("#arrowL")!, right: root.querySelector("#arrowR")! };
    this.ind = { left: root.querySelector("#indL")!, right: root.querySelector("#indR")! };
    const layer = root.querySelector<HTMLElement>("#touch")!;
    layer.addEventListener("pointerdown", (e) => this.down(e), { passive: false });
    window.addEventListener("pointermove", (e) => this.move(e), { passive: false });
    window.addEventListener("pointerup", (e) => this.up(e));
    window.addEventListener("pointercancel", (e) => this.up(e));
    window.addEventListener("blur", () => this.touches.clear());
    window.addEventListener("deviceorientation", (e) => {
      if (e.beta === null && e.gamma === null) return; // браузер шлёт пустые события, если датчик закрыт
      // ландшафт: руль = крен телефона (beta), знак зависит от ориентации экрана
      const ang = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) as number;
      this.tiltRaw = ang === 90 ? (e.beta ?? 0) : ang === 270 || ang === -90 ? -(e.beta ?? 0) : (e.gamma ?? 0);
      if (!this.tiltSeen) this.tiltZero = this.tiltRaw;
      this.tiltSeen = performance.now();
    });
  }

  /** Датчик наклона реально присылает данные (а не заблокирован окном/браузером). */
  get tiltAlive(): boolean {
    return this.tiltSeen > 0 && performance.now() - this.tiltSeen < 1500;
  }

  /** Текущее положение телефона — новый «ноль» руля. */
  calibrateTilt(): void {
    this.tiltZero = this.tiltRaw;
  }

  private arrows!: { left: HTMLElement; right: HTMLElement };
  /** стрелки-индикаторы руля по бокам машины (видны в любом режиме, пока рулишь) */
  private ind!: { left: HTMLElement; right: HTMLElement };
  /** положение «руля» в режиме стрелок: кнопка тянет к упору, отпустил — возвращается */
  private arrowSteer = 0;
  /** сглаженный газ для шкалы на кнопке */
  private gasShown = 0;

  setMode(m: SteerMode): void {
    this.steerMode = m;
    this.arrowSteer = 0;
    for (const a of Object.values(this.arrows)) a.classList.toggle("hidden", m !== "arrows");
    this.wheelEl.classList.toggle("hidden", m !== "wheel");
    this.wheelAngle = 0;
  }

  /** Кнопки интерфейса (сброс, камера) — как нажатия клавиш. */
  tap(a: Action): void {
    this.queued.add(a);
  }

  private padAt(x: number, y: number): Zone | null {
    for (const z of ["hand", "brake", "gas"] as const) {
      const r = this.pads[z].getBoundingClientRect();
      const pad = 14; // запас вокруг кнопки: пальцу не нужна пиксельная точность
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return z;
    }
    return null;
  }

  private arrowAt(x: number, y: number): "left" | "right" | null {
    if (this.steerMode !== "arrows") return null;
    for (const z of ["left", "right"] as const) {
      const r = this.arrows[z].getBoundingClientRect();
      const pad = 18;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return z;
    }
    // промах мимо стрелок в левой половине — ближайшая стрелка (большим пальцем не целятся)
    if (x < window.innerWidth * 0.5) {
      const l = this.arrows.left.getBoundingClientRect();
      const r = this.arrows.right.getBoundingClientRect();
      return Math.abs(x - (l.left + l.right) / 2) <= Math.abs(x - (r.left + r.right) / 2) ? "left" : "right";
    }
    return null;
  }

  private zoneAt(x: number, y: number): Zone | null {
    const pad = this.padAt(x, y);
    if (pad) return pad;
    const arrow = this.arrowAt(x, y);
    if (arrow) return arrow;
    if (x < window.innerWidth * 0.5) return "steer";
    // пустое место справа: газ только в нижнем правом углу (промах мимо кнопок сверху — не газ в пол)
    return x > window.innerWidth * 0.72 && y > window.innerHeight * 0.3 ? "gas" : null;
  }

  private wheelCenter(): { x: number; y: number } {
    const r = this.wheelEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** Меню открыто: касания экрана крутят камеру витрины, а не рулят. */
  suspended = false;

  private down(e: PointerEvent): void {
    if (this.suspended) return;
    if ((e.target as HTMLElement).closest("button, .panel")) return;
    e.preventDefault();
    this.touchUsed = true;
    const zone = this.zoneAt(e.clientX, e.clientY);
    if (!zone) return;
    // второй палец на руле не перехватывает первый (палец в режиме наклона — перехват руля, пока держишь)
    if (zone === "steer" && [...this.touches.values()].some((t) => t.zone === "steer")) return;
    const t: Touch = { zone, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
    if (zone === "steer" && this.steerMode === "wheel") {
      const c = this.wheelCenter();
      t.a = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      this.wheelEl.classList.add("on");
    } else if (zone === "steer") {
      this.steerBase.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      this.steerBase.classList.add("on");
    }
    this.touches.set(e.pointerId, t);
  }

  private move(e: PointerEvent): void {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    e.preventDefault();
    t.x = e.clientX;
    t.y = e.clientY;
    if (t.zone === "steer" && this.steerMode === "wheel" && t.a !== undefined) {
      const c = this.wheelCenter();
      // у самого центра угол пальца скачет — там руль не крутим
      if (Math.hypot(t.x - c.x, t.y - c.y) < 18) return;
      const a = Math.atan2(t.y - c.y, t.x - c.x);
      const lock = (this.wheelLockDeg * Math.PI) / 180;
      this.wheelAngle = Math.max(-lock, Math.min(lock, this.wheelAngle + wrapAngle(a - t.a)));
      t.a = a;
    }
    // палец стрелок переезжает со стрелки на стрелку (перекладка без отрыва)
    if (t.zone === "left" || t.zone === "right") t.zone = this.arrowAt(e.clientX, e.clientY) ?? t.zone;
    // палец педалей может переезжать между газом, тормозом и ручником
    else if (t.zone !== "steer") t.zone = this.padAt(e.clientX, e.clientY) ?? t.zone;
  }

  private up(e: PointerEvent): void {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    this.touches.delete(e.pointerId);
    if (t.zone === "steer") {
      this.steerBase.classList.remove("on");
      this.wheelEl.classList.remove("on");
      this.wheelReleasedAt = performance.now();
    }
  }

  /** Аналоговая педаль: низ кнопки 35%, верх 100%. */
  private pedal(z: "gas" | "brake", y: number): number {
    const r = this.pads[z].getBoundingClientRect();
    const k = 1 - (y - r.top) / Math.max(1, r.height);
    return Math.max(0.35, Math.min(1, 0.35 + k * 0.75));
  }

  override poll(dt: number): DriveInput {
    const base = super.poll(dt);
    this.edgesT = new Set(this.queued);
    this.queued.clear();
    let steer = 0;
    let gas = 0;
    let brake = 0;
    let hand = 0;
    let steering = false;
    let wheelHeld = false;
    let arrowL = false;
    let arrowR = false;
    for (const t of this.touches.values()) {
      if (t.zone === "steer") {
        steering = true;
        if (this.steerMode === "wheel") wheelHeld = true;
        else {
          // линейно и без задержки: палец = колёса. Якорь «плывёт» за пальцем за пределом хода,
          // поэтому контрруль срабатывает сразу, даже если палец сел у края экрана
          const dx = t.x - t.x0;
          if (dx > this.steerRange) t.x0 = t.x - this.steerRange;
          else if (dx < -this.steerRange) t.x0 = t.x + this.steerRange;
          steer = Math.max(-1, Math.min(1, (t.x - t.x0) / this.steerRange));
          this.steerBase.style.transform = `translate(${t.x0}px, ${t.y0}px)`;
          this.steerKnob.style.transform = `translate(${t.x0 + steer * this.steerRange}px, ${t.y0}px)`;
        }
      } else if (t.zone === "left") arrowL = true;
      else if (t.zone === "right") arrowR = true;
      else if (t.zone === "gas") gas = Math.max(gas, this.analogGas ? this.pedal("gas", t.y) : 1);
      else if (t.zone === "brake") brake = Math.max(brake, this.pedal("brake", t.y));
      else hand = 1;
    }
    // ручник с газа: держим последний газ, как в жизни — педаль не бросают
    if (hand && !gas) gas = this.lastGas * 0.9;
    if (gas && !hand) this.lastGas = gas;
    if (!gas && !hand) this.lastGas = 0;
    if (this.steerMode === "wheel") {
      // отпущенный руль сам возвращается в ноль, как от кастора (≈0.15 с), но первые 200 мс ждёт перехвата
      if (!wheelHeld && performance.now() - this.wheelReleasedAt > 200) this.wheelAngle *= Math.exp(-dt * 14);
      const lock = (this.wheelLockDeg * Math.PI) / 180;
      steer = this.wheelAngle / lock;
      steering = wheelHeld || Math.abs(this.wheelAngle) > 0.01;
      this.wheelEl.style.setProperty("--rot", `${(this.wheelAngle * 180) / Math.PI}deg`);
    } else if (this.steerMode === "arrows") {
      // цифровые стрелки: к упору ≈0.2 с, перекладка через ноль быстрее, отпустил — назад ≈0.12 с
      const want = arrowL === arrowR ? 0 : arrowL ? -1 : 1;
      const rate = want === 0 ? 9 : Math.sign(want) !== Math.sign(this.arrowSteer) && this.arrowSteer !== 0 ? 11 : 5;
      const d = want - this.arrowSteer;
      this.arrowSteer += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
      steer = this.arrowSteer;
      steering = arrowL || arrowR || Math.abs(this.arrowSteer) > 0.01;
      this.arrows.left.classList.toggle("on", arrowL);
      this.arrows.right.classList.toggle("on", arrowR);
    } else if (this.steerMode === "tilt" && this.tiltAlive && !steering) {
      steer = Math.max(-1, Math.min(1, (this.tiltRaw - this.tiltZero) / this.tiltRangeDeg));
      steering = true;
    }
    // шкала газа: прозрачная заливка снизу вверх = сколько газа сейчас (и в аналоговом режиме видно, куда поставил палец)
    this.gasShown += (out0Throttle(base.throttle, gas) - this.gasShown) * Math.min(1, dt * 18);
    this.pads.gas.style.setProperty("--gas", this.gasShown.toFixed(3));
    for (const z of ["gas", "brake", "hand"] as const) this.pads[z].classList.toggle("on", z === "gas" ? gas > 0 : z === "brake" ? brake > 0 : hand > 0);
    const out: DriveInput = {
      steer: steering ? steer : base.steer,
      throttle: Math.max(base.throttle, gas),
      brake: Math.max(base.brake, brake),
      handbrake: Math.max(base.handbrake, hand),
      clutch: base.clutch,
    };
    this.steerOut = out.steer;
    // стрелки-индикаторы: горят в сторону поворота колёс, яркость = сколько руля
    const k = Math.min(1, Math.abs(out.steer) * 1.4);
    this.ind.left.style.opacity = out.steer < -0.04 ? String(0.25 + 0.75 * k) : "0";
    this.ind.right.style.opacity = out.steer > 0.04 ? String(0.25 + 0.75 * k) : "0";
    return out;
  }

  override pressed(a: Action): boolean {
    return super.pressed(a) || this.edgesT.has(a);
  }

  override rumble(strong: number, weak: number, ms: number): void {
    super.rumble(strong, weak, ms);
    if (this.touchUsed && strong > 0.3 && "vibrate" in navigator) navigator.vibrate?.(Math.min(80, ms));
  }
}

function out0Throttle(key: number, touch: number): number {
  return Math.max(0, Math.min(1, Math.max(key, touch)));
}
