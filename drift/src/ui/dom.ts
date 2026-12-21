export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (k === "style") el.setAttribute("style", String(v));
    else if (k === "html") el.innerHTML = String(v);
    else if (k in el && typeof v !== "string") (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export const money = (n: number) => "$" + Math.round(n).toLocaleString("ru-RU");
export const num = (n: number) => Math.round(n).toLocaleString("ru-RU");

let toastWrap: HTMLElement | null = null;
export function toast(text: string, kind: "good" | "bad" | "info" = "info"): void {
  if (!toastWrap || !toastWrap.isConnected) {
    toastWrap = h("div", { class: "toast-wrap" });
    document.getElementById("ui")!.append(toastWrap);
  }
  const t = h("div", { class: `toast ${kind}` }, text);
  toastWrap.append(t);
  setTimeout(() => t.remove(), 3200);
}

/** Пространственная навигация геймпадом/стрелками по видимым кнопкам. */
export class PadNav {
  private focused: HTMLElement | null = null;
  private repeat = 0;
  private prev: boolean[] = [];
  enabled = true;
  onBack: (() => void) | null = null;
  onTab: ((d: number) => void) | null = null;

  private candidates(): HTMLElement[] {
    const root = document.getElementById("ui")!;
    const modal = root.querySelector(".center-modal");
    const scope = (modal ?? root) as HTMLElement;
    return Array.from(scope.querySelectorAll<HTMLElement>("button:not(:disabled), input[type=range], select, input[type=text]")).filter((e) => e.offsetParent !== null);
  }

  focus(el: HTMLElement | null): void {
    this.focused?.classList.remove("focus");
    this.focused = el;
    if (el) {
      el.classList.add("focus");
      el.scrollIntoView({ block: "nearest" });
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.focus();
    }
  }

  private move(dx: number, dy: number): void {
    const c = this.candidates();
    if (!c.length) return;
    if (!this.focused || !c.includes(this.focused)) {
      this.focus(c[0]);
      return;
    }
    const r0 = this.focused.getBoundingClientRect();
    const cx = r0.left + r0.width / 2;
    const cy = r0.top + r0.height / 2;
    let best: HTMLElement | null = null;
    let bd = Infinity;
    for (const e of c) {
      if (e === this.focused) continue;
      const r = e.getBoundingClientRect();
      const ex = r.left + r.width / 2;
      const ey = r.top + r.height / 2;
      const ddx = ex - cx;
      const ddy = ey - cy;
      const along = ddx * dx + ddy * dy;
      if (along <= 4) continue;
      const perp = Math.abs(ddx * dy - ddy * dx);
      const score = along + perp * 2.5;
      if (score < bd) { bd = score; best = e; }
    }
    if (best) this.focus(best);
  }

  poll(dt: number, pad: Gamepad | null): void {
    if (!this.enabled || !pad) return;
    const b = pad.buttons.map((x) => x.pressed);
    const edge = (i: number) => b[i] && !this.prev[i];
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    const dirX = b[15] ? 1 : b[14] ? -1 : Math.abs(ax) > 0.6 ? Math.sign(ax) : 0;
    const dirY = b[13] ? 1 : b[12] ? -1 : Math.abs(ay) > 0.6 ? Math.sign(ay) : 0;
    this.repeat -= dt;
    if ((dirX || dirY) && this.repeat <= 0) {
      const f = this.focused;
      if (f instanceof HTMLInputElement && f.type === "range" && dirX) {
        const step = Number(f.step) || 0.01;
        f.value = String(Math.min(Number(f.max), Math.max(Number(f.min), Number(f.value) + dirX * step)));
        f.dispatchEvent(new Event("input", { bubbles: true }));
        f.dispatchEvent(new Event("change", { bubbles: true }));
      } else this.move(dirX, dirY);
      this.repeat = this.repeat < -0.3 ? 0.22 : 0.12;
    }
    if (!dirX && !dirY) this.repeat = 0;
    if (edge(0) && this.focused && this.focused.isConnected) this.focused.click();
    if (edge(1)) this.onBack?.();
    if (edge(4)) this.onTab?.(-1);
    if (edge(5)) this.onTab?.(1);
    this.prev = b;
  }
}
