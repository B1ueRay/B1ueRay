import type { Session } from "../game/session";
import type { Settings } from "../core/settings";
import { h, num } from "./dom";

export class Hud {
  readonly el: HTMLElement;
  private total = h("div", { class: "total" });
  private combo = h("div", { class: "combo" });
  private angle = h("div", { class: "angle" });
  private feed = h("div", { class: "feed" });
  private speed = h("div", { class: "speed" });
  private gear = h("div", { class: "gear" });
  private rpm = h("div", { class: "rpm" }, h("i"));
  private mini = h("div", { class: "mini" });
  private tl = h("div", { class: "tl" });
  private prompt = h("div", { class: "prompt" });
  private zone = h("div", { class: "zone" });
  private tele = h("div", { class: "tele" });
  private dmg = h("div", { class: "dmg" });
  private lastMsg = 0;

  constructor(private settings: () => Settings) {
    this.el = h("div", { class: "hud" },
      h("div", { class: "score" }, this.total, this.combo, this.angle),
      this.zone, this.feed,
      h("div", { class: "dash" }, this.gear, this.speed, this.rpm, this.mini),
      this.tl, this.prompt, this.tele, this.dmg,
    );
    for (let i = 0; i < 4; i++) this.dmg.append(h("i"));
  }

  update(s: Session): void {
    const st = s.state;
    const sc = s.score;
    const isTA = s.opts.event?.mode === "timeAttack";
    this.total.textContent = isTA ? "" : num(sc.total);
    this.combo.innerHTML = sc.combo > 0 ? `${num(sc.combo)} <span class="mult">×${sc.mult.toFixed(1)}</span> <span class="dist">${Math.round(sc.comboDist)} м</span>${sc.proxHot ? ' <span class="wall">У СТЕНЫ</span>' : ""}` : "";
    this.combo.classList.toggle("atwall", sc.proxHot);
    this.angle.textContent = st.slipDeg > 5 && st.speed > 3 ? `${Math.round(st.slipDeg)}°` : "";
    const mph = this.settings().units === "mph";
    const v = st.speed * (mph ? 2.237 : 3.6);
    this.speed.innerHTML = `${Math.round(v)}<small>${mph ? "mph" : "км/ч"}</small>`;
    this.gear.textContent = st.gear === -1 ? "R" : st.gear === 0 ? "N" : String(st.gear);
    const rf = Math.min(1, st.rpm / s.params.redline);
    (this.rpm.firstChild as HTMLElement).style.width = `${rf * 100}%`;
    this.rpm.classList.toggle("lim", st.limiter);
    const hot = s.coolant > 108;
    this.mini.innerHTML = `${Math.round(st.rpm)} об/мин · ${s.params.turboBoost > 0 ? `наддув ${(st.boost * (0.6 + s.params.turboBoost)).toFixed(1)} бар · ` : ""}<span class="${hot ? "hot" : ""}">ОЖ ${Math.round(s.coolant)}°</span> · ${s.surfaceName}`;
    const w = s.opts.weather;
    const left = s.opts.mode === "free" ? "СВОБОДНЫЙ ДРИФТ" : isTA ? `${s.time.toFixed(2)} с` : `${Math.max(0, Math.ceil(s.opts.duration - s.time))} с`;
    this.tl.innerHTML = `<div class="timer">${left}</div><div class="muted">${w.name} ×${w.scoreMul} · ${esc(s.opts.event?.name ?? "")} <span class="tag cls cls-${s.pi.cls}">${s.pi.cls}</span> ${s.pi.pi}</div>`;
    this.zone.textContent = s.zoneName ?? "";
    this.prompt.style.display = s.spotPrompt ? "block" : "none";
    if (s.spotPrompt) this.prompt.replaceChildren(`🔍 ${s.spotPrompt.name} — `, h("b", {}, "F / Y(△)"), " обыскать");
    if (s.messages.length && s.messages[s.messages.length - 1].t !== this.lastMsg) {
      this.lastMsg = s.messages[s.messages.length - 1].t;
      this.feed.replaceChildren(...s.messages.slice(-4).map((m) => h("div", { class: m.kind }, m.text)));
    }
    if (s.time - this.lastMsg > 3) this.feed.replaceChildren();
    const d = s.damage;
    const cells = [d.bumperF + d.suspFL * 0.5 + d.wheelFL * 0.5, d.bumperF + d.suspFR * 0.5 + d.wheelFR * 0.5, d.bumperR + d.suspRL * 0.5 + d.panelsL * 0.5, d.bumperR + d.suspRR * 0.5 + d.panelsR * 0.5];
    Array.from(this.dmg.children).forEach((c, i) => {
      const k = Math.min(1, cells[i]);
      (c as HTMLElement).style.background = k < 0.05 ? "#2f6b45" : k < 0.4 ? "#b8a12c" : "#c0392b";
    });
    const inp = s.input0();
    this.tele.innerHTML = `Газ ${Math.round(inp.throttle * 100)}% · Тормоз ${Math.round(inp.brake * 100)}% · Ручник ${Math.round(inp.handbrake * 100)}%<br>Руль ${Math.round(inp.steer * 100)}% · Колёса ${Math.round((s.state.delta * 180) / Math.PI)}°`;
  }
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ESC[c]);
