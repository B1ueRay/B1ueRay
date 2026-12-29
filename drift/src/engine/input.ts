import type { Action, Bindings, PadBind, Settings } from "../core/settings";
import type { DriveInput } from "../core/physics";

export type GlyphSet = "xbox" | "ps" | "kb";

/** Итог ожидания ребайнда: клавиша, кнопка/ось геймпада или отмена (Esc). */
export interface CaptureResult { key?: string; pad?: PadBind; cancel?: boolean }

const EDGE_ACTIONS: Action[] = ["shiftUp", "shiftDown", "reset", "camera", "pause", "interact"];

export class Input {
  private keys = new Set<string>();
  private prevEdge = new Map<Action, boolean>();
  private edges = new Set<Action>();
  /** клавиши, нажатые с прошлого опроса: короткое нажатие между кадрами не теряется (на слабом железе кадр > нажатия) */
  private tapped = new Set<string>();
  private steerSmooth = 0;
  lastDevice: GlyphSet = "kb";
  padName = "";
  private captureCb: ((b: CaptureResult) => void) | null = null;
  private captureBaseline: number[] | null = null;

  constructor(private settings: () => Settings) {
    window.addEventListener("keydown", (e) => {
      if (this.captureCb) {
        e.preventDefault();
        if (e.repeat) return;
        const cb = this.captureCb;
        this.captureCb = null;
        // Esc во время назначения — отмена, а не «назначить Escape»
        cb(e.code === "Escape" ? { cancel: true } : { key: e.code });
        return;
      }
      this.keys.add(e.code);
      if (!e.repeat) this.tapped.add(e.code);
      this.lastDevice = "kb";
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code) && (e.target as HTMLElement)?.tagName !== "INPUT") e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
  }

  /** Ожидание нажатия для ребайнда (клавиша, кнопка или ось). */
  capture(cb: (b: CaptureResult) => void): void {
    this.captureCb = cb;
    const gp = this.pad();
    this.captureBaseline = gp ? gp.axes.slice() : null;
  }
  cancelCapture(): void {
    this.captureCb = null;
  }
  get capturing(): boolean {
    return this.captureCb !== null;
  }

  pad(): Gamepad | null {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  glyphs(): GlyphSet {
    const s = this.settings().glyphs;
    if (s !== "auto") return s;
    if (this.lastDevice === "kb") return "kb";
    return /054c|playstation|dualsense|dualshock|wireless controller/i.test(this.padName) ? "ps" : "xbox";
  }

  private padValue(gp: Gamepad, b: PadBind, dz: number): number {
    if (b.t === "btn") {
      const btn = gp.buttons[b.i];
      return btn ? Math.max(btn.value, btn.pressed ? 1 : 0) : 0;
    }
    let v = gp.axes[b.i] ?? 0;
    if (b.full) v = (v * b.dir + 1) / 2; // педаль −1..1 → 0..1
    else v = Math.max(0, v * b.dir);
    return v < dz ? 0 : (v - dz) / (1 - dz);
  }

  private value(a: Action, gp: Gamepad | null, binds: Bindings, dz: number): number {
    let v = 0;
    for (const k of binds.keys[a]) if (this.keys.has(k)) v = 1;
    if (gp) for (const b of binds.pad[a]) v = Math.max(v, this.padValue(gp, b, dz));
    return Math.min(1, v);
  }

  poll(dt: number): DriveInput {
    const st = this.settings();
    const gp = this.pad();
    if (gp) {
      this.padName = gp.id;
      if (gp.buttons.some((b) => b.pressed) || gp.axes.some((x) => Math.abs(x) > 0.5)) this.lastDevice = "xbox";
    }
    // захват оси/кнопки для ребайнда
    if (this.captureCb && gp) {
      const bi = gp.buttons.findIndex((b) => b.pressed);
      if (bi >= 0) {
        const cb = this.captureCb;
        this.captureCb = null;
        cb({ pad: { t: "btn", i: bi } });
      } else if (this.captureBaseline) {
        for (let i = 0; i < gp.axes.length; i++) {
          const d = gp.axes[i] - (this.captureBaseline[i] ?? 0);
          if (Math.abs(d) > 0.6) {
            const cb = this.captureCb;
            this.captureCb = null;
            const fromRest = this.captureBaseline[i] ?? 0;
            const full = Math.abs(fromRest) > 0.8; // педаль руля в покое стоит на −1/+1
            cb({ pad: { t: "axis", i, dir: d > 0 ? 1 : -1, full } });
            break;
          }
        }
      }
    }
    const b = st.bindings;
    const dz = st.deadzone;
    this.edges.clear();
    for (const a of EDGE_ACTIONS) {
      const down = this.value(a, gp, b, 0.5) > 0.5;
      const tap = b.keys[a].some((k) => this.tapped.has(k));
      if ((down && !this.prevEdge.get(a)) || (tap && !down)) this.edges.add(a);
      this.prevEdge.set(a, down);
    }
    this.tapped.clear();
    const right = this.value("steerRight", gp, b, dz);
    const left = this.value("steerLeft", gp, b, dz);
    let raw = right - left;
    const analog = !!gp && (raw !== Math.round(raw) || this.lastDevice !== "kb");
    raw = Math.sign(raw) * Math.pow(Math.abs(raw), st.steerLinearity) * st.steerSens;
    raw = Math.max(-1, Math.min(1, raw));
    if (analog && this.lastDevice !== "kb") this.steerSmooth = raw;
    else {
      const rate = raw === 0 ? 7 : Math.sign(raw) !== Math.sign(this.steerSmooth) ? 9 : 4.5;
      const d = raw - this.steerSmooth;
      this.steerSmooth += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    }
    return {
      steer: this.steerSmooth,
      throttle: this.value("throttle", gp, b, dz),
      brake: this.value("brake", gp, b, dz),
      handbrake: this.value("handbrake", gp, b, dz),
      clutch: this.value("clutch", gp, b, dz),
    };
  }

  pressed(a: Action): boolean {
    return this.edges.has(a);
  }

  rumble(strong: number, weak: number, ms: number): void {
    if (!this.settings().vibration) return;
    const gp = this.pad() as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null;
    gp?.vibrationActuator?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => undefined);
  }
}

const KEY_NAMES: Record<string, string> = {
  ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Space: "Space", Escape: "Esc", Enter: "Enter",
  NumpadEnter: "Num Enter", Backspace: "Backspace", Tab: "Tab", CapsLock: "Caps Lock", Backquote: "`", Minus: "-", Equal: "=",
  BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
  ContextMenu: "Menu", PageUp: "Page Up", PageDown: "Page Down",
};

/** Код клавиши (KeyboardEvent.code) → подпись: «A», «1», «←», «L Shift», «R Ctrl», «Space», «Num 5». */
export function keyLabel(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1];
  m = /^Digit(\d)$/.exec(code);
  if (m) return m[1];
  m = /^Numpad(.+)$/.exec(code);
  if (m) return `Num ${({ Add: "+", Subtract: "-", Multiply: "*", Divide: "/", Decimal: "." } as Record<string, string>)[m[1]] ?? m[1]}`;
  m = /^(Shift|Control|Alt|Meta)(Left|Right)$/.exec(code);
  if (m) return `${m[2] === "Left" ? "L" : "R"} ${({ Shift: "Shift", Control: "Ctrl", Alt: "Alt", Meta: "Win" } as Record<string, string>)[m[1]]}`;
  return code;
}

export function bindLabel(b: PadBind | string, glyph: GlyphSet): string {
  if (typeof b === "string") return keyLabel(b);
  if (b.t === "axis") return `Ось ${b.i}${b.dir > 0 ? "+" : "−"}${b.full ? " (педаль)" : ""}`;
  const xbox = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "LS", "RS", "D↑", "D↓", "D←", "D→", "Guide"];
  const ps = ["✕", "○", "□", "△", "L1", "R1", "L2", "R2", "Share", "Options", "L3", "R3", "D↑", "D↓", "D←", "D→", "PS"];
  const set = glyph === "ps" ? ps : xbox;
  return set[b.i] ?? `Кнопка ${b.i}`;
}
