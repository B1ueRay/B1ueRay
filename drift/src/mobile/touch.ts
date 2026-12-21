import { Input } from "../engine/input";
import type { DriveInput } from "../core/physics";
import type { Action, Settings } from "../core/settings";

/**
 * Сенсорное управление поверх обычного Input: клавиатура и геймпад тоже работают.
 * Левая половина экрана — руль (тянешь палец вбок от точки касания),
 * справа — педали газа/тормоза (аналоговые: чем выше палец на кнопке, тем сильнее)
 * и ручник, на который большой палец можно «съехать» с газа, не отрывая его.
 */
export type SteerMode = "drag" | "tilt";

type Zone = "steer" | "gas" | "brake" | "hand";

interface Touch {
  zone: Zone;
  x0: number;
  y0: number;
  x: number;
  y: number;
}

export class TouchInput extends Input {
  private touches = new Map<number, Touch>();
  private edgesT = new Set<Action>();
  private queued = new Set<Action>();
  private tiltSteer = 0;
  steerMode: SteerMode = "drag";
  /** Сколько пикселей пальца = полный руль. */
  steerRange = 110;
  private lastGas = 0;
  private steerKnob: HTMLElement;
  private steerBase: HTMLElement;
  private pads: Record<"gas" | "brake" | "hand", HTMLElement>;
  touchUsed = false;
  steerOut = 0;

  constructor(settings: () => Settings, root: HTMLElement) {
    super(settings);
    this.steerBase = root.querySelector("#steerBase")!;
    this.steerKnob = root.querySelector("#steerKnob")!;
    this.pads = { gas: root.querySelector("#gas")!, brake: root.querySelector("#brake")!, hand: root.querySelector("#hand")! };
    const layer = root.querySelector<HTMLElement>("#touch")!;
    layer.addEventListener("pointerdown", (e) => this.down(e), { passive: false });
    window.addEventListener("pointermove", (e) => this.move(e), { passive: false });
    window.addEventListener("pointerup", (e) => this.up(e));
    window.addEventListener("pointercancel", (e) => this.up(e));
    window.addEventListener("blur", () => this.touches.clear());
    window.addEventListener("deviceorientation", (e) => {
      // ландшафт: руль = крен телефона (beta), знак зависит от ориентации экрана
      const ang = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) as number;
      const roll = ang === 90 ? (e.beta ?? 0) : ang === 270 || ang === -90 ? -(e.beta ?? 0) : (e.gamma ?? 0);
      this.tiltSteer = Math.max(-1, Math.min(1, roll / 28));
    });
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

  private zoneAt(x: number, y: number): Zone {
    return this.padAt(x, y) ?? (x < window.innerWidth * 0.5 ? "steer" : "gas");
  }

  private down(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest("button, .panel")) return;
    e.preventDefault();
    this.touchUsed = true;
    const zone = this.zoneAt(e.clientX, e.clientY);
    // второй палец на руле не перехватывает первый
    if (zone === "steer" && [...this.touches.values()].some((t) => t.zone === "steer")) return;
    this.touches.set(e.pointerId, { zone, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    if (zone === "steer") {
      this.steerBase.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      this.steerBase.classList.add("on");
    }
  }

  private move(e: PointerEvent): void {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    e.preventDefault();
    t.x = e.clientX;
    t.y = e.clientY;
    // палец педалей может переезжать между газом, тормозом и ручником
    if (t.zone !== "steer") t.zone = this.padAt(e.clientX, e.clientY) ?? t.zone;
  }

  private up(e: PointerEvent): void {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    this.touches.delete(e.pointerId);
    if (t.zone === "steer") this.steerBase.classList.remove("on");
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
    for (const t of this.touches.values()) {
      if (t.zone === "steer") {
        steering = true;
        steer = Math.max(-1, Math.min(1, (t.x - t.x0) / this.steerRange));
        const kx = steer * this.steerRange;
        this.steerKnob.style.transform = `translate(${t.x0 + kx}px, ${t.y0}px)`;
      } else if (t.zone === "gas") gas = Math.max(gas, this.pedal("gas", t.y));
      else if (t.zone === "brake") brake = Math.max(brake, this.pedal("brake", t.y));
      else hand = 1;
    }
    // ручник с газа: держим последний газ, как в жизни — педаль не бросают
    if (hand && !gas) gas = this.lastGas * 0.9;
    if (gas && !hand) this.lastGas = gas;
    if (!gas && !hand) this.lastGas = 0;
    if (this.steerMode === "tilt") {
      steer = this.tiltSteer;
      steering = true;
    }
    // небольшая нелинейность: точность в центре, полный лок на краю
    steer = Math.sign(steer) * Math.pow(Math.abs(steer), 1.25);
    for (const z of ["gas", "brake", "hand"] as const) this.pads[z].classList.toggle("on", z === "gas" ? gas > 0 : z === "brake" ? brake > 0 : hand > 0);
    const out: DriveInput = {
      steer: steering ? steer : base.steer,
      throttle: Math.max(base.throttle, gas),
      brake: Math.max(base.brake, brake),
      handbrake: Math.max(base.handbrake, hand),
      clutch: base.clutch,
    };
    this.steerOut = out.steer;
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
