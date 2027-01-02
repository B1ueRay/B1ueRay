import { CARS, SIGNED_BUILDS, carById, driveLabel, formatPackPrice } from "../data/cars";
import { SLOTS, TUNE_SLIDERS, optionsFor, partKey, type BuildKey, type PartOption, type Tune } from "../data/parts";
import { LOCATIONS, TECH_NOTES, WEATHERS, weatherById, type WeatherId } from "../data/world";
import {
  STAGES, STAGE_NAMES, ACTS_PER_DAY, applySignedBuild, buyCar, carLocked, dailyChallenge, dealershipCars, demoSetPack, exportTune, extraPaints,
  gameDay, importTune, isDrivable, isFullyRestored, masteryLevel, masteryThreshold, packsView, partCost, partLockReason, passTime, restoreCost,
  rewardRun, scout, selectedCar, setTune, signedBuildRecipe, startInstall, startRepair, startRestore, SHOP_REP, newSave, type OwnedCar, type SaveData, type Stage,
} from "../core/game";
import { RHO_AIR, deriveParams, performanceIndex } from "../core/tuning";
import { EVENTS, CONTRACTS, bumpContracts, classAllowed, contractProgress, enterEvent, finishEvent, listings, buyListing, marketValue, partsValue, rivalResults, sellOnMarket, demand, placeFor } from "../core/events";
import { NO_DAMAGE, repairJobs, damageTotal } from "../core/damage";
import { CULTURES } from "../core/traffic";
import { ACTION_NAMES, DEFAULT_SETTINGS, bindingConflicts, blockingConflicts, type Action } from "../core/settings";
import { grade } from "../core/scoring";
import { bindLabel } from "../engine/input";
import type { App } from "../main";
import type { Session } from "../game/session";
import { h, money, num, toast } from "./dom";
import { THEMES, generateMap, parseSeed, randomSeed, seedCode, type MapTheme } from "../data/mapGen";
import {
  PLAYLISTS, CUP_WEEK_DAYS, boardTracks, boardView, cupPairs, cupPrize, nextPaidCupDay, paidCupAvailable, playCupRound, rankOf, ratingFor, resolveMatch, rolloverSeason,
  submitBoard, playlistById, glicko2, type MatchOutcome, type Track,
} from "../core/competitive";

export type ScreenId = "home" | "garage" | "tuning" | "workshop" | "scout" | "market" | "events" | "arena" | "shop" | "settings";
const TABS: [ScreenId, string][] = [
  ["home", "Главная"], ["garage", "Гараж"], ["tuning", "Тюнинг"], ["workshop", "Мастерская"], ["scout", "Вылазки"],
  ["market", "Рынок"], ["events", "События"], ["arena", "Арена"], ["shop", "Салон"], ["settings", "Настройки"],
];

export class Screens {
  current: ScreenId = "home";
  private tuneTab: "parts" | "fine" = "parts";
  private selSlot: BuildKey = "engine";
  private preview: PartOption | null = null;
  private settingsTab = "graphics";
  private runWeather: WeatherId = "clear";
  private scoutTab: "trips" | "notes" = "trips";
  private arenaTab: "cup" | "boards" | "history" = "boards";
  private boardTrack = "";
  private boardWeather: WeatherId = "clear";

  constructor(private app: App) {
    app.nav.onTab = (d) => {
      if (this.app.mode !== "menu") return;
      const i = TABS.findIndex((t) => t[0] === this.current);
      this.show(TABS[(i + d + TABS.length) % TABS.length][0]);
    };
    app.nav.onBack = () => {
      const modal = this.app.ui.querySelector(".center-modal");
      if (modal) {
        (modal.querySelector("[data-back]") as HTMLElement | null)?.click();
        return;
      }
      if (this.app.mode === "menu" && this.current !== "home") this.show("home");
    };
  }

  private get save(): SaveData {
    return this.app.save;
  }

  clear(): void {
    this.app.ui.replaceChildren();
  }

  private topbar(): HTMLElement {
    const s = this.save;
    return h("div", { class: "topbar" },
      h("div", { class: "logo" }, "SIDEWAYS", h("span", {}, "SYNDICATE")),
      h("div", { class: "tabs" },
        h("span", { class: "hint-glyph" }, "LB"),
        ...TABS.map(([id, name]) => h("button", { class: id === this.current ? "on" : "", onclick: () => this.show(id) }, name)),
        h("span", { class: "hint-glyph" }, "RB")),
      h("div", { class: "wallet" },
        h("span", { class: "c", title: "Деньги" }, money(s.cash)),
        h("span", { class: "r", title: "Репутация" }, `${num(s.rep)} REP`),
        h("span", { class: "p", title: `Игровой день: меняется каждые ${ACTS_PER_DAY} действия (заезд, событие, вылазка), а не по реальному времени` }, `День ${gameDay(s)}`)),
    );
  }

  show(id: ScreenId): void {
    this.current = id;
    this.app.garageFocus = id === "tuning" && ["tireF", "wheels", "angleKit", "suspension"].includes(this.selSlot) ? "wheel" : id === "tuning" && this.selSlot === "exhaust" ? "rear" : "full";
    this.clear();
    this.app.ui.append(this.topbar());
    const fn = {
      home: () => this.home(), garage: () => this.garageScreen(), tuning: () => this.tuning(), workshop: () => this.workshop(),
      scout: () => this.scoutScreen(), market: () => this.market(), events: () => this.events(), arena: () => this.arena(), shop: () => this.shop(), settings: () => this.settingsScreen(),
    }[id];
    fn();
    this.app.ui.append(h("div", { class: "footer-hints" },
      h("span", {}, h("span", { class: "hint-glyph" }, "A / Enter"), "выбрать"),
      h("span", {}, h("span", { class: "hint-glyph" }, "B / Esc"), "назад"),
      h("span", {}, `FPS ${this.app.fps} · ${this.app.renderer.renderSize().w}×${this.app.renderer.renderSize().h}`)));
    setTimeout(() => {
      const first = this.app.ui.querySelector<HTMLElement>(".side button.primary, .side button");
      if (first && this.app.mode === "menu") this.app.nav.focus(first);
    }, 0);
  }

  refresh(): void {
    if (this.app.mode === "menu") this.show(this.current);
  }

  tickTimers(): void {
    this.app.ui.querySelectorAll<HTMLElement>("[data-ends]").forEach((el) => {
      const ends = Number(el.dataset.ends);
      const total = Number(el.dataset.total);
      const left = Math.max(0, ends - Date.now());
      const bar = el.querySelector("i");
      if (bar) bar.style.width = `${100 - (left / total) * 100}%`;
      const lab = el.parentElement?.querySelector(".left");
      if (lab) lab.textContent = `${Math.ceil(left / 1000)} с`;
    });
  }

  // ======================= ГЛАВНАЯ =======================
  private home(): void {
    const c = selectedCar(this.save);
    const spec = carById(c.carId);
    const pi = performanceIndex(spec, c.build, c.tune, weatherById("clear"));
    const d = dailyChallenge(gameDay(this.save));
    const dw = weatherById(d.weather);
    const drivable = isDrivable(c);
    const culture = this.save.culture ?? "us";
    const panel = h("div", { class: "side left" },
      h("h2", {}, "Куда едем?"),
      h("div", { class: "muted" }, `${spec.brand} ${spec.model} · `, h("span", { class: `tag cls cls-${pi.cls}` }, pi.cls), ` ${pi.pi} · Мастерство ${masteryLevel(c.xp)}`),
      !drivable ? h("p", { class: "tag bad" }, "Машина не на ходу — восстанови мотор, трансмиссию и электрику в Мастерской") : null,
      h("h3", {}, "Город"),
      h("div", { class: "list" },
        h("button", { class: "primary item", disabled: !drivable, onclick: () => this.app.startDrive("free", this.runWeather) },
          h("div", { class: "grow" }, h("div", { class: "t" }, "Свободная езда по городу"), h("div", { class: "s" }, "Трафик, зоны для дрифта, точки поиска машин 🔍. Деньги — только за банк связок."))),
        h("button", { class: "item", disabled: !drivable, onclick: () => this.app.startDrive("run", this.runWeather) },
          h("div", { class: "grow" }, h("div", { class: "t" }, "Заезд на очки · 2:00"), h("div", { class: "s" }, "Без трафика. Полная награда $, REP и мастерство машины.")))),
      h("h3", {}, "Погода"),
      h("div", { class: "row" }, ...WEATHERS.map((w) => h("button", { class: w.id === this.runWeather ? "item sel" : "", style: "width:auto", onclick: () => { this.runWeather = w.id; this.show("home"); } }, `${w.name} ×${w.scoreMul}`))),
      h("p", { class: "muted" }, weatherById(this.runWeather).desc),
      this.mapPicker(),
      h("h3", {}, "Стиль трафика (страна)"),
      h("div", { class: "row" }, ...CULTURES.map((cu) => h("button", { class: cu.id === culture ? "sel" : "", onclick: () => { this.save.culture = cu.id; this.show("home"); } }, `${cu.name}${cu.side === "left" ? " ⇆" : ""}`))),
      h("p", { class: "muted" }, CULTURES.find((x) => x.id === culture)?.note ?? ""),
      h("h3", {}, `Задание игрового дня ${d.day} · по желанию`),
      h("div", { class: "card" }, h("div", { class: "t" }, `${dw.name}: набери ${num(d.target)} в заезде`), h("div", { class: "muted" }, `Бонус: ${money(d.cash)} ${this.save.daily.day === d.day && this.save.daily.done ? "· ✅ выполнено" : ""}`),
        h("div", { class: "muted" }, "Ничего не открывает и не сгорает в реальном времени: задание меняется вместе с игровым днём."),
        h("button", { style: "margin-top:8px", disabled: !drivable, onclick: () => { this.runWeather = d.weather; this.app.startDrive("run", d.weather); } }, "Поехать")),
    );
    this.app.ui.append(panel, this.carInfo(c));
  }

  private mapPicker(): HTMLElement {
    const ch = this.save.mapChoice;
    const set = (patch: Partial<SaveData["mapChoice"]>) => { Object.assign(ch, patch); this.app.persist(); this.show("home"); };
    const genName = ch.kind === "random" ? generateMap(ch.seed, ch.theme).name : "";
    const codeInput = h("input", { type: "text", maxlength: "12", placeholder: "код сида", value: seedCode(ch.seed), style: "width:9em" }) as HTMLInputElement;
    return h("div", {},
      h("h3", {}, "Карта"),
      h("div", { class: "row" },
        h("button", { class: ch.kind === "classic" ? "sel" : "", onclick: () => set({ kind: "classic" }) }, "Port District"),
        h("button", { class: ch.kind === "random" ? "sel" : "", onclick: () => set({ kind: "random", seed: ch.seed || randomSeed() }) }, "🎲 Случайная"),
        h("button", { class: ch.kind === "real" ? "sel" : "", disabled: !this.app.realMap, title: this.app.realMap ? this.app.realMap.name : "Нужен бейк из OpenStreetMap", onclick: () => set({ kind: "real" }) }, "Реальный город")),
      ch.kind === "random" ? h("div", { class: "card" },
        h("div", { class: "t" }, genName),
        h("div", { class: "row", style: "margin-top:6px" },
          h("button", { onclick: () => set({ seed: randomSeed() }) }, "🎲 Новый сид"),
          codeInput,
          h("button", { onclick: () => set({ seed: parseSeed(codeInput.value || "0") }) }, "Загрузить код")),
        h("div", { class: "row", style: "margin-top:6px" },
          h("button", { class: !ch.theme ? "sel" : "", onclick: () => set({ theme: undefined }) }, "Любая тема"),
          ...THEMES.map((t) => h("button", { class: ch.theme === t.id ? "sel" : "", title: t.desc, onclick: () => set({ theme: t.id as MapTheme }) }, t.name))),
        h("div", { class: "muted", style: "margin-top:6px" }, "Один код — одна и та же карта у всех. Скинь код другу и сравните очки.")) : null,
      ch.kind === "classic" ? h("p", { class: "muted" }, "Ручная карта портового района. Тут проходят события «Соревнований».") : null,
    );
  }

  // ======================= АРЕНА =======================
  private arena(): void {
    const comp = this.save.comp;
    if (rolloverSeason(comp, new Date())) toast("Новый сезон! Рейтинг частично сброшен к среднему.", "good");
    const c = selectedCar(this.save);
    const drivable = isDrivable(c);
    const pi = performanceIndex(carById(c.carId), c.build, c.tune, weatherById("clear"));
    const left = h("div", { class: "side left" },
      h("h2", {}, "Арена"),
      h("div", { class: "muted" }, `Сезон ${comp.season} · твоя машина `, h("span", { class: `tag cls cls-${pi.cls}` }, pi.cls), ` ${pi.pi} — соперники подбираются в том же классе`),
      h("p", { class: "tag gold" }, "Офлайн-прототип: соперники — боты с честным рейтингом. Онлайн-подбор, тандемы и серверы — следующий этап (docs/MULTIPLAYER.md)."),
      !drivable ? h("p", { class: "tag bad" }, "Машина не на ходу") : null,
      h("div", { class: "list" }, ...PLAYLISTS.map((pl) => {
        const r = ratingFor(comp, pl.id);
        const rk = rankOf(r.r, r.games);
        const cupLive = pl.id === "cup" && comp.cup && !comp.cup.done;
        return h("button", { class: `item ${pl.ranked ? "" : ""}`, disabled: !drivable, onclick: () => this.app.startMatch(pl.id) },
          h("div", { class: "grow" },
            h("div", { class: "t" }, pl.name, pl.ranked ? h("span", { class: "tag acc", style: "margin-left:8px" }, "рейтинг") : null),
            h("div", { class: "s" }, pl.desc),
            pl.ranked ? h("div", { class: "s" }, h("b", { style: `color:${rk.color}` }, rk.label), ` · ${r.wins}/${r.games} побед`) : null,
            cupLive ? h("div", { class: "s" }, h("b", {}, `Идёт: ${["четвертьфинал", "полуфинал", "финал"][comp.cup!.round]}`)) : null),
          h("span", { class: "tag" }, pl.short));
      })),
    );
    const tabs = h("div", { class: "row" }, ...([["boards", "Таблицы лидеров"], ["cup", "Турнир"], ["history", "История"]] as const).map(([id, n]) =>
      h("button", { class: this.arenaTab === id ? "sel" : "", onclick: () => { this.arenaTab = id; this.show("arena"); } }, n)));
    const right = h("div", { class: "side right" }, tabs);
    if (this.arenaTab === "boards") this.boardsPanel(right, performanceIndex(carById(c.carId), c.build, c.tune, weatherById(this.boardWeather)).cls, drivable);
    else if (this.arenaTab === "cup") this.cupPanel(right);
    else {
      right.append(h("h3", {}, "Последние матчи"));
      if (!comp.history.length) right.append(h("p", { class: "muted" }, "Пока пусто. Сыграй дуэль — первые 5 игр калибровочные."));
      for (const x of comp.history) right.append(h("div", { class: "stat" }, h("span", {}, playlistById(x.pl).short), h("span", { class: "grow" }, `${x.result} · ${num(x.score)}`), h("b", { style: `color:${x.delta >= 0 ? "var(--good)" : "var(--bad)"}` }, `${x.delta >= 0 ? "+" : ""}${x.delta}`)));
      if (comp.titles.length) right.append(h("h3", {}, "Титулы"), h("p", {}, comp.titles.join(" · ")));
    }
    this.app.ui.append(left, right);
  }

  private boardsPanel(el: HTMLElement, cls: import("../core/events").PiClass, drivable: boolean): void {
    const tracks = boardTracks(new Date());
    const tr: Track = tracks.find((t) => t.id === this.boardTrack) ?? tracks[0];
    this.boardTrack = tr.id;
    const key = `${tr.id}|${cls}|${this.boardWeather}`;
    const w = weatherById(this.boardWeather);
    el.append(...([
      h("h3", {}, "Трасса"),
      h("div", { class: "row" }, ...tracks.map((t) => h("button", { class: t.id === tr.id ? "sel" : "", title: t.note ?? "", onclick: () => { this.boardTrack = t.id; this.show("arena"); } }, `${t.kind === "irl" ? "🏁 " : t.kind === "classic" ? "" : "🎲 "}${t.name}`))),
      tr.note ? h("p", { class: "muted" }, tr.note) : null,
      tr.kind === "irl" ? h("p", { class: "muted" }, "Вымышленная площадка по мотивам реальной; совпадения случайны. Геометрия — OpenStreetMap (ODbL).") : null,
      tr.seed !== undefined ? h("p", { class: "muted" }, `${generateMap(tr.seed).name} — одинаковая у всех, обновляется по UTC.`) : null,
      h("div", { class: "row" }, ...(["clear", "night", "rain", "snow"] as WeatherId[]).map((id) => h("button", { class: id === this.boardWeather ? "sel" : "", onclick: () => { this.boardWeather = id; this.show("arena"); } }, weatherById(id).name))),
      h("button", { class: "primary", style: "margin:10px 0", disabled: !drivable, onclick: () => void this.app.startBoard(tr, this.boardWeather) }, tr.mode === "timeAttack" ? "Заезд на время" : "Заезд на очки · 1:30"),
      h("h3", {}, `Таблица · класс ${cls} · ${w.name}`),
    ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => x !== null));
    const rows = boardView(this.save.comp, key, tr.mode, cls, w.scoreMul);
    const myIdx = rows.findIndex((r) => r.me);
    rows.forEach((r, i) => {
      if (i >= 10 && i !== myIdx) return;
      el.append(h("div", { class: "stat", style: r.me ? "color:var(--acc);font-weight:800" : "" },
        h("span", { style: "width:2.2em" }, `${i + 1}.`), h("span", { class: "grow" }, r.me ? `Ты · ${r.car}` : r.name),
        h("b", {}, tr.mode === "timeAttack" ? `${r.value.toFixed(2)} с` : num(r.value))));
    });
    el.append(h("p", { class: "muted" }, "Сейчас в таблице ты и боты-призраки (одинаковые у всех). Глобальные таблицы с реальными игроками и проверкой реплеев появятся вместе с сервером."));
  }

  private cupPanel(el: HTMLElement): void {
    const cup = this.save.comp.cup;
    el.append(h("h3", {}, "Турнир выходного дня"));
    const day = gameDay(this.save);
    const paidNote = paidCupAvailable(this.save.comp, day)
      ? h("p", { class: "tag good" }, `Призовой турнир этой игровой недели доступен (один на ${CUP_WEEK_DAYS} игровых дней).`)
      : h("p", { class: "tag" }, `Призовой турнир этой недели уже сыгран: следующие — только на рейтинг, без $ и REP. Призовой снова с дня ${nextPaidCupDay(this.save.comp, day)}.`);
    if (!cup) {
      el.append(h("p", { class: "muted" }, "8 участников, одиночное выбывание. Каждый раунд — заезд на очки на карте турнира. Призы: 1 место $12 000 + титул, 2 — $6 000, 3–4 — $3 000, вылет в четвертьфинале — без приза."),
        paidNote, h("button", { class: "primary", onclick: () => this.app.startMatch("cup") }, "Записаться и ехать"));
      return;
    }
    if (cup.paid === false && !cup.done) el.append(h("p", { class: "tag" }, "Этот турнир — на рейтинг, без призов."));
    const rounds = ["Четвертьфинал", "Полуфинал", "Финал"];
    for (let r = 0; r < 3; r++) {
      const games = cup.history.filter((x) => x.round === r);
      el.append(h("div", { class: "muted", style: "margin-top:8px" }, rounds[r]));
      if (!games.length && r === cup.round && !cup.done) {
        for (const [a, b] of cupPairs(cup)) el.append(h("div", { class: "stat" }, h("span", { class: "grow" }, `${cup.bracket[a].name} vs ${cup.bracket[b].name}`), h("b", {}, "—")));
      }
      for (const g of games) el.append(h("div", { class: "stat", style: g.a === "Ты" || g.b === "Ты" ? "color:var(--acc)" : "" }, h("span", { class: "grow" }, `${g.a} vs ${g.b}`), h("b", {}, g.sa || g.sb ? `${num(g.sa)} : ${num(g.sb)} → ${g.winner}` : `→ ${g.winner}`)));
    }
    if (cup.done) el.append(h("p", { class: "tag gold" }, `Итог: ${cup.place === 1 ? "🏆 ЧЕМПИОН" : cup.place === 5 ? "5–8 место" : cup.place === 3 ? "3–4 место" : "2 место"}`), paidNote, h("button", { class: "primary", onclick: () => { this.save.comp.cup = null; this.app.startMatch("cup"); } }, "Новый турнир"));
    else el.append(h("button", { class: "primary", style: "margin-top:10px", onclick: () => this.app.startMatch("cup") }, `Ехать: ${rounds[cup.round]}`));
  }

  private matchResults(s: Session): void {
    const r = s.result!;
    const ctx = s.opts.match!;
    const save = this.save;
    const now = new Date();
    const lines: (HTMLElement | string | null)[] = [];
    let title = "";
    let again: (() => void) | null = null;
    const car = selectedCar(save);
    car.xp += Math.round(r.score / 90);
    passTime(save);
    // вышел через паузу раньше времени — техническое поражение без награды
    const planned = ctx.kind === "match" ? playlistById(ctx.setup.playlist).duration : ctx.kind === "cup" ? playlistById("cup").duration : 90;
    const forfeit = ctx.kind !== "board" && r.time < planned - 1;
    if (ctx.kind === "match") {
      const pl = playlistById(ctx.setup.playlist);
      const o: MatchOutcome = resolveMatch(save.comp, ctx.setup, r.score, s.pi.cls, s.opts.weather.scoreMul, now, forfeit);
      save.cash += o.cash;
      save.rep += o.rep;
      title = `${o.win ? "🏆 " : ""}${o.title} — ${pl.name}`;
      if (pl.teamSize > 1) lines.push(h("p", { style: "font-size:1.6em;font-weight:900" }, `${num(o.teamScores[0])} : ${num(o.teamScores[1])}`));
      o.table.forEach((x, i) => lines.push(h("div", { class: "stat", style: x.me ? "color:var(--acc);font-weight:800" : x.team === 0 && pl.teamSize > 1 ? "color:var(--good)" : "" },
        h("span", { style: "width:2em" }, `${i + 1}.`), h("span", { class: "grow" }, `${x.name}${pl.teamSize > 1 ? (x.team === 0 ? " · твоя команда" : " · соперники") : ""}`), h("b", {}, num(x.score)))));
      const rb = rankOf(o.before.r, o.before.games);
      const ra = rankOf(o.after.r, o.after.games);
      if (pl.ranked) lines.push(o.after.games <= 5
        ? h("p", { class: "tag" }, o.after.games < 5 ? `${ra.label} — ранг откроется после 5 матчей` : `Калибровка завершена: ${ra.label}`)
        : h("p", { class: `tag ${o.delta >= 0 ? "good" : "bad"}` }, `Рейтинг ${o.delta >= 0 ? "+" : ""}${o.delta}${rb.label !== ra.label ? ` · ${rb.label} → ${ra.label}` : ` · ${ra.label}`}`));
      if (o.cash || o.rep) lines.push(h("p", { class: "tag good" }, `+${money(o.cash)} · +${o.rep} REP`));
      again = () => this.app.startMatch(pl.id);
    } else if (ctx.kind === "cup") {
      const cup = save.comp.cup!;
      const round = ["Четвертьфинал", "Полуфинал", "Финал"][cup.round];
      const res = playCupRound(cup, forfeit ? -1 : r.score, s.pi.cls, s.opts.weather.scoreMul, playlistById("cup").duration);
      const cr = ratingFor(save.comp, "cup");
      save.comp.ratings.cup = { ...glicko2(cr, [{ r: res.oppR, rd: res.oppRd, s: res.won ? 1 : 0 }]), games: cr.games + 1, wins: cr.wins + (res.won ? 1 : 0) };
      title = `${round}: ${res.won ? "проход дальше" : forfeit ? "сдался — вылет" : "вылет"}`;
      lines.push(h("p", { style: "font-size:1.6em;font-weight:900" }, `Ты ${num(r.score)} : ${num(res.oppScore)} ${res.opp}`));
      if (cup.done) {
        const prize = cupPrize(cup, forfeit);
        save.cash += prize.cash;
        save.rep += prize.rep;
        if (prize.title && !save.comp.titles.includes(`${prize.title} S${save.comp.season}`)) save.comp.titles.push(`${prize.title} S${save.comp.season}`);
        const champ = cup.bracket[cup.alive.findIndex(Boolean)].name;
        lines.push(h("p", { class: "tag gold" }, `Турнир окончен. Чемпион: ${champ}. ${prize.paid ? `Приз: +${money(prize.cash)} · +${prize.rep} REP` : "Турнир на рейтинг — без призов"}${prize.title ? ` · титул «${prize.title}»` : ""}`));
      } else again = () => this.app.startMatch("cup");
    } else {
      const ta = ctx.track.mode === "timeAttack";
      const value = ta ? (r.finishedRoute ? Math.round(r.time * 100) / 100 : 0) : Math.round(r.score);
      title = ctx.track.name;
      if (ta && !r.finishedRoute) lines.push(h("p", { class: "tag bad" }, "Маршрут не пройден — время не засчитано"));
      else {
        const spec = carById(car.carId);
        const pb = submitBoard(save.comp, ctx.key, { name: "Ты", value, car: `${spec.brand} ${spec.model}`, date: now.toISOString() }, ctx.track.mode);
        const rows = boardView(save.comp, ctx.key, ctx.track.mode, s.pi.cls, s.opts.weather.scoreMul);
        const better = (x: number) => (ta ? x < value : x > value);
        const others = rows.filter((x) => !(x.me && x.value === value));
        const pos = 1 + others.filter((x) => better(x.value)).length;
        lines.push(h("p", { style: "font-size:2em;font-weight:900;font-style:italic" }, ta ? `${value.toFixed(2)} с` : `${num(value)} · ${grade(value)}`),
          h("p", { class: "tag acc" }, `${pos} место из ${others.length + 1}${pb ? " · 🔥 личный рекорд" : ""}`));
        // тайм-атака: чем ближе к эталону (80 с), тем больше; медленный круг не фармится
        const cash = Math.round(ta ? 400 * Math.min(1.2, Math.max(0.2, (80 / value) ** 2)) : value / 70);
        save.cash += cash;
        lines.push(h("p", { class: "tag good" }, `+${money(cash)}`));
      }
      again = () => void this.app.startBoard(ctx.track, s.opts.weather.id);
    }
    lines.push(h("p", { class: "muted" }, `Лучшая связка ${num(r.bestCombo)} · макс. угол ${r.maxAngle}° · боком ${num(r.driftDistance)} м · самая длинная ${num(r.longestChain)} м${r.wallTime > 0 ? ` · у стены ${r.wallTime} с` : ""} · удары ${r.crashes}`));
    this.arenaTab = ctx.kind === "cup" ? "cup" : ctx.kind === "board" ? "boards" : "history";
    this.app.persist();
    this.modal(h("div", {}, h("h2", {}, title), ...lines,
      h("div", { class: "row" },
        h("button", { class: "primary", "data-back": true, onclick: () => { this.app.exitToMenu(); this.show("arena"); } }, "На Арену"),
        again ? h("button", { onclick: again }, ctx.kind === "cup" ? "Следующий раунд" : "Ещё раз") : null)));
  }

  private carInfo(c: OwnedCar): HTMLElement {
    const spec = carById(c.carId);
    const p = deriveParams(spec, c.build, c.tune, weatherById("clear"));
    const lvl = masteryLevel(c.xp);
    const next = masteryThreshold(lvl + 1);
    const prev = masteryThreshold(lvl);
    return h("div", { class: "side right", style: "width:min(380px,32vw)" },
      h("h2", {}, c.label ?? `${spec.brand} ${spec.model}`),
      h("div", { class: "muted" }, `${spec.year} · ${spec.engine} · ${spec.origin} · ${driveLabel(spec)}`),
      h("p", {}, spec.lore),
      h("div", { class: "stat" }, h("span", {}, "Мощность"), h("div", { class: "bar" }, h("i", { style: `width:${Math.min(100, p.hp / 8)}%` })), h("b", {}, `${Math.round(p.hp)} л.с.`)),
      h("div", { class: "stat" }, h("span", {}, "Масса"), h("div", { class: "bar" }, h("i", { style: `width:${Math.min(100, p.mass / 20)}%` })), h("b", {}, `${Math.round(p.mass)} кг`)),
      h("div", { class: "stat" }, h("span", {}, "Угол выворота"), h("div", { class: "bar" }, h("i", { style: `width:${((p.maxLock * 180) / Math.PI / 70) * 100}%` })), h("b", {}, `${Math.round((p.maxLock * 180) / Math.PI)}°`)),
      h("div", { class: "stat" }, h("span", {}, "Аэро"), h("div", { class: "bar" }, h("i", { style: `width:${Math.min(100, (spec.aero.cd / 0.5) * 100)}%` })), h("b", {}, `Cd ${spec.aero.cd.toFixed(2)} · ${spec.aero.area.toFixed(2)} м²`)),
      h("div", { class: "stat" }, h("span", {}, "Зацеп перед/зад"), h("div", { class: "bar" }, h("i", { style: `width:${(p.muF / 1.4) * 100}%` })), h("b", {}, `${p.muF.toFixed(2)} / ${p.muR.toFixed(2)}`)),
      h("h3", {}, `Мастерство ${lvl}/10`),
      h("div", { class: "prog" }, h("i", { style: `width:${lvl >= 10 ? 100 : ((c.xp - prev) / (next - prev)) * 100}%` })),
      h("div", { class: "muted", style: "margin-top:6px" }, lvl >= 10 ? "Максимум" : `${num(c.xp - prev)} / ${num(next - prev)} — катай эту машину, чтобы открыть новые детали`),
      c.damage && damageTotal(c.damage) > 0.01 ? h("p", { class: "tag bad" }, `Повреждения ${Math.round(damageTotal(c.damage) * 100)}% — в Мастерскую`) : null,
    );
  }

  // ======================= ГАРАЖ =======================
  private garageScreen(): void {
    const s = this.save;
    const day = gameDay(s);
    const list = h("div", { class: "list" });
    for (const c of s.cars) {
      const spec = carById(c.carId);
      const pi = performanceIndex(spec, c.build, c.tune, weatherById("clear"));
      const locked = carLocked(s, c);
      const status = locked ? h("span", { class: "tag bad" }, "DLC выключен") : c.restoring ? h("span", { class: "tag gold" }, "реставрация") : !isDrivable(c) ? h("span", { class: "tag bad" }, "не на ходу") : isFullyRestored(c) ? h("span", { class: "tag good" }, "на ходу") : h("span", { class: "tag" }, "на ходу, кузов убит");
      list.append(h("button", { class: `item ${c.uid === s.selected ? "sel" : ""}`, disabled: locked, title: locked ? "Машина из DLC-пакета: включи пакет в Салоне" : "", onclick: () => { s.selected = c.uid; this.app.refreshGarageCar(); this.show("garage"); } },
        h("span", { class: `tag cls cls-${pi.cls}` }, pi.cls),
        h("div", { class: "grow" }, h("div", { class: "t" }, c.label ?? `${spec.brand} ${spec.model}`), h("div", { class: "s" }, `PI ${pi.pi} · Мастерство ${masteryLevel(c.xp)} · ${spec.availability === "premium" ? "DLC · не продаётся" : `рынок ≈ ${money(marketValue(c, day, partsValue(c)))}`}`)),
        status));
    }
    const c = selectedCar(s);
    const total = CARS.length;
    const paints = ["#e8e8e8", "#111111", "#c4361a", "#1d4fd6", "#ff3d8b", "#ffd23d", "#2e4a3a", "#5b2ad6", "#e85c0d", "#9aa0a6", ...extraPaints(s)];
    this.app.ui.append(h("div", { class: "side left" },
      h("h2", {}, "Гараж"),
      h("div", { class: "muted" }, `Коллекция: ${s.discovered.length}/${total} моделей · Восстановлено: ${s.stats.restored}`),
      h("h3", {}, "Мои машины"), list,
      h("h3", {}, "Краска"),
      h("div", { class: "row" }, ...paints.map((p) => h("button", { style: `background:${p};width:36px;height:36px;padding:0`, title: p, onclick: () => { c.color = p; this.app.refreshGarageCar(); } }))),
      h("h3", {}, "Действия"),
      h("div", { class: "row" },
        h("button", { onclick: () => this.show("tuning") }, "Тюнинг"),
        h("button", { onclick: () => this.show("workshop") }, "Мастерская"),
        h("button", { onclick: () => { const r = sellOnMarket(s, c.uid); toast(r.msg ?? "", r.ok ? "good" : "bad"); if (r.ok) { this.app.refreshGarageCar(); this.show("garage"); } } }, `Продать (спрос ×${demand(c.carId, day).toFixed(2)})`)),
    ), this.carInfo(c));
  }

  // ======================= ТЮНИНГ =======================
  private tuning(): void {
    const c = selectedCar(this.save);
    const left = h("div", { class: "side left" },
      h("h2", {}, "Тюнинг"),
      h("div", { class: "row" },
        h("button", { class: this.tuneTab === "parts" ? "sel" : "", onclick: () => { this.tuneTab = "parts"; this.show("tuning"); } }, "Детали"),
        h("button", { class: this.tuneTab === "fine" ? "sel" : "", onclick: () => { this.tuneTab = "fine"; this.show("tuning"); } }, "Тонкая настройка")),
    );
    if (c.installing) {
      const p = optionsFor(c.installing.slot).find((x) => x.value === c.installing!.value);
      left.append(h("div", { class: "card", style: "margin-top:10px" }, h("div", { class: "lbl" }, "Механик работает"), h("div", { class: "row" }, h("b", {}, p?.name ?? ""), h("span", { class: "left muted" }, "")),
        h("div", { class: "prog", "data-ends": c.installing.endsAt, "data-total": c.installing.total }, h("i", { style: "width:0%" }))));
    }
    if (this.tuneTab === "parts") {
      let group = "";
      for (const sl of SLOTS) {
        if (sl.group !== group) {
          group = sl.group;
          left.append(h("h3", {}, group));
        }
        const cur = optionsFor(sl.key).find((o) => o.value === c.build[sl.key]);
        left.append(h("button", { class: `item ${sl.key === this.selSlot ? "sel" : ""}`, onclick: () => { this.selSlot = sl.key; this.preview = null; this.show("tuning"); } },
          h("div", { class: "grow" }, h("div", { class: "t" }, sl.name), h("div", { class: "s" }, cur?.name ?? "")), h("span", { class: "muted" }, "›")));
      }
      this.app.ui.append(left, this.partPanel(c));
    } else {
      this.fineTune(left, c);
      this.app.ui.append(left, this.carInfo(c));
    }
  }

  private partPanel(c: OwnedCar): HTMLElement {
    const spec = carById(c.carId);
    const opts = optionsFor(this.selSlot);
    const sel = this.preview ?? opts.find((o) => o.value === c.build[this.selSlot]) ?? opts[0];
    const w = weatherById("clear");
    const before = deriveParams(spec, c.build, c.tune, w);
    const afterBuild = { ...c.build, [sel.slot]: sel.value };
    const after = deriveParams(spec, afterBuild, c.tune, w);
    const piB = performanceIndex(spec, c.build, c.tune, w);
    const piA = performanceIndex(spec, afterBuild, c.tune, w);
    const list = h("div", { class: "list" });
    for (const o of opts) {
      const lock = partLockReason(this.save, c, o);
      const cost = partCost(this.save, c, o);
      const installed = c.build[o.slot] === o.value;
      list.append(h("button", { class: `item ${o === sel ? "sel" : ""}`, onclick: () => { this.preview = o; this.show("tuning"); } },
        h("div", { class: "grow" }, h("div", { class: "t" }, o.name), h("div", { class: "s" }, installed ? "установлено" : cost.owned ? "куплено — бесплатно" : cost.fromInventory ? "есть в инвентаре — бесплатно" : money(o.price))),
        lock ? h("span", { class: "tag bad" }, `🔒 ${lock}`) : installed ? h("span", { class: "tag good" }, "✓") : null));
    }
    const statRow = (name: string, a: number, b: number, unit: string, max: number, dec = 0) => {
      const d = b - a;
      return h("div", { class: "stat" }, h("span", {}, name),
        h("div", { class: "bar" }, h("i", { style: `width:${Math.min(100, (Math.min(a, b) / max) * 100)}%` }), d !== 0 ? h("b", { class: d < 0 ? "neg" : "", style: `left:${(Math.min(a, b) / max) * 100}%;width:${(Math.abs(d) / max) * 100}%` }) : null),
        h("b", { class: d > 0.0001 ? "delta-up" : d < -0.0001 ? "delta-down" : "" }, `${b.toFixed(dec)}${unit}`));
    };
    const deg = (r: number) => (r * 180) / Math.PI;
    const lock = partLockReason(this.save, c, sel);
    const cost = partCost(this.save, c, sel);
    const installed = c.build[sel.slot] === sel.value;
    return h("div", { class: "side right" },
      h("h2", {}, SLOTS.find((x) => x.key === this.selSlot)?.name ?? ""),
      list,
      h("div", { class: "card", style: "margin-top:12px" },
        h("div", { class: "t", style: "font-size:1.15em;font-weight:900" }, sel.name),
        h("p", {}, h("span", { class: "lbl" }, "Что делает · "), sel.card.does),
        h("p", {}, h("span", { class: "lbl" }, "Как ощущается · "), sel.card.feels),
        h("p", {}, h("span", { class: "lbl" }, "Совет · "), sel.card.tip),
        h("div", { class: "muted" }, `Установка: ~${sel.installSec} с работы механика`)),
      h("h3", {}, "До → после"),
      statRow("Мощность, л.с.", before.hp, after.hp, "", 900),
      statRow("Масса, кг", before.mass, after.mass, "", 2000),
      statRow("Зацеп перед", before.muF, after.muF, "", 1.5, 2),
      statRow("Зацеп зад", before.muR, after.muR, "", 1.5, 2),
      statRow("Выворот, °", deg(before.maxLock), deg(after.maxLock), "°", 70),
      statRow("Сопротивление Cd·A, м²", (2 * before.drag) / RHO_AIR, (2 * after.drag) / RHO_AIR, "", 1.2, 2),
      statRow("Блок. дифа", before.diffLock, after.diffLock, "", 1, 2),
      statRow("Сцепление, Н·м", before.clutchCap, after.clutchCap, "", 2500),
      statRow("Лаг турбины, с", before.turboLag, after.turboLag, "", 1, 2),
      h("div", { class: "stat" }, h("span", {}, "Класс / PI"), h("div", {}, h("span", { class: `tag cls cls-${piB.cls}` }, piB.cls), " → ", h("span", { class: `tag cls cls-${piA.cls}` }, piA.cls)), h("b", {}, `${piB.pi}→${piA.pi}`)),
      h("button", { class: "primary", style: "margin-top:12px;width:100%", disabled: installed || !!lock || !!c.installing,
        onclick: () => {
          const r = startInstall(this.save, c, sel, Date.now());
          toast(r.ok ? r.msg ?? `Ставим «${sel.name}»…` : r.msg, r.ok ? "good" : "bad");
          this.app.audio.click();
          this.show("tuning");
        } }, installed ? "Установлено" : lock ? `Заблокировано: ${lock}` : c.installing ? "Механик занят" : cost.cash > 0 ? `Купить и установить · ${money(cost.cash)}` : "Установить"),
    );
  }

  private fineTune(left: HTMLElement, c: OwnedCar): void {
    const spec = carById(c.carId);
    const piBox = h("div", { class: "muted" });
    const updPi = () => {
      const pi = performanceIndex(spec, c.build, c.tune, weatherById("clear"));
      piBox.innerHTML = `Класс <span class="tag cls cls-${pi.cls}">${pi.cls}</span> PI ${pi.pi}`;
    };
    updPi();
    left.append(h("p", { class: "muted" }, "Изменения бесплатные и мгновенные — это гаечный ключ, а не магазин. Часть ползунков открывают койловеры, Pro-подвеска и тех-заметки, найденные на вылазках."), piBox);
    for (const sl of TUNE_SLIDERS) {
      let lockMsg: string | null = null;
      if (sl.needs === "coilover" && c.build.suspension === "stock") lockMsg = "нужны койловеры";
      if (sl.needs === "pro" && c.build.suspension !== "pro") lockMsg = "нужна Pro-подвеска";
      if (sl.needs?.startsWith("note:")) {
        const id = sl.needs.slice(5);
        if (!this.save.notesRead.includes(id)) lockMsg = this.save.notesFound.includes(id) ? "прочитай тех-заметку" : "найди тех-заметку";
      }
      const val = h("b", {}, `${c.tune[sl.key].toFixed(sl.step < 0.1 ? 2 : 0)} ${sl.unit}`);
      const input = h("input", { type: "range", min: sl.min, max: sl.max, step: sl.step, value: c.tune[sl.key], disabled: !!lockMsg });
      input.addEventListener("input", () => {
        setTune(c, { [sl.key]: Number(input.value) } as Partial<Tune>);
        val.textContent = `${Number(input.value).toFixed(sl.step < 0.1 ? 2 : 0)} ${sl.unit}`;
        updPi();
      });
      input.addEventListener("change", () => this.app.refreshGarageCar());
      left.append(h("div", { class: `slider-row ${lockMsg ? "locked" : ""}`, title: sl.hint }, h("span", {}, sl.name), input, val),
        h("div", { class: "muted", style: "font-size:0.8em;margin:-2px 0 8px" }, lockMsg ? `🔒 ${lockMsg}` : sl.hint));
    }
    const code = h("input", { type: "text", value: exportTune(c.tune), style: "width:100%" });
    left.append(h("h3", {}, "Код тюна (поделиться)"), code,
      h("div", { class: "row", style: "margin-top:8px" },
        h("button", { onclick: () => { navigator.clipboard?.writeText(code.value).catch(() => undefined); toast("Скопировано", "good"); } }, "Копировать"),
        h("button", { onclick: () => {
          const t = importTune(code.value.trim());
          if (!t) return toast("Код не распознан", "bad");
          for (const sl of TUNE_SLIDERS) t[sl.key] = Math.min(sl.max, Math.max(sl.min, t[sl.key]));
          c.tune = t;
          this.app.refreshGarageCar();
          this.show("tuning");
          toast("Тюн применён", "good");
        } }, "Применить код")));
  }

  // ======================= МАСТЕРСКАЯ =======================
  private workshop(): void {
    const c = selectedCar(this.save);
    const spec = carById(c.carId);
    const left = h("div", { class: "side left" }, h("h2", {}, "Мастерская"), h("div", { class: "muted" }, `${spec.brand} ${spec.model} — реставрация и ремонт после аварий`));
    left.append(h("h3", {}, "Реставрация"));
    for (const st of STAGES) {
      const cond = c.condition[st];
      const cost = restoreCost(c, st);
      const busy = c.restoring?.stage === st;
      left.append(h("div", { class: "card", style: "margin-bottom:8px" },
        h("div", { class: "row" }, h("b", { style: "flex:1" }, STAGE_NAMES[st as Stage]), h("span", { class: cond >= 100 ? "tag good" : "tag bad" }, `${cond}%`)),
        h("div", { class: "prog", style: "margin:8px 0" }, h("i", { style: `width:${cond}%` })),
        busy ? h("div", {}, h("span", { class: "left muted" }, ""), h("div", { class: "prog", "data-ends": c.restoring!.endsAt, "data-total": cost.sec * 1000 }, h("i"))) :
          cond < 100 ? h("button", { disabled: !!c.restoring, onclick: () => { const r = startRestore(this.save, c, st, Date.now()); toast(r.ok ? `Работы начаты: ${STAGE_NAMES[st as Stage]}` : r.msg, r.ok ? "good" : "bad"); this.show("workshop"); } }, `Восстановить · ${money(cost.cash)} · ${cost.sec} с`) : null));
    }
    const right = h("div", { class: "side right" }, h("h2", {}, "Ремонт после ДТП"));
    const dmg = c.damage ?? { ...NO_DAMAGE };
    const jobs = repairJobs(dmg, spec.tier);
    if (c.repairing) right.append(h("div", { class: "card" }, h("div", { class: "lbl" }, "В работе"), h("b", {}, c.repairing.name), h("span", { class: "left muted" }, ""), h("div", { class: "prog", "data-ends": c.repairing.endsAt, "data-total": c.repairing.total }, h("i"))));
    if (!jobs.length) right.append(h("p", { class: "muted" }, "Целая. Береги её — в городе стены не прощают."));
    for (const j of jobs) {
      right.append(h("button", { class: "item", disabled: !!c.repairing, onclick: () => { const r = startRepair(this.save, c, j, Date.now()); toast(r.ok ? `Чиним: ${j.name}` : r.msg, r.ok ? "good" : "bad"); this.show("workshop"); } },
        h("div", { class: "grow" }, h("div", { class: "t" }, j.name), h("div", { class: "s" }, j.key === "alignment" ? `Тянет в сторону: перед ${dmg.toeShiftF.toFixed(1)}°, зад ${dmg.toeShiftR.toFixed(1)}°` : `Повреждение ${Math.round((dmg[j.key as keyof typeof dmg] as number) * 100)}%`)),
        h("span", { class: "tag" }, `${money(j.cost)} · ${j.sec} с`)));
    }
    right.append(h("p", { class: "muted", style: "margin-top:12px" }, "Как в жизни: погнутый рычаг меняет схождение — машину тянет. Замена рычага возвращает геометрию лишь частично, остальное — на сход-развале. Пробитый радиатор = перегрев и падение мощности."));
    this.app.ui.append(left, right);
  }

  // ======================= ВЫЛАЗКИ =======================
  private scoutScreen(): void {
    const s = this.save;
    const left = h("div", { class: "side left" }, h("h2", {}, "Вылазки"),
      h("div", { class: "row" },
        h("button", { class: this.scoutTab === "trips" ? "sel" : "", onclick: () => { this.scoutTab = "trips"; this.show("scout"); } }, "Места"),
        h("button", { class: this.scoutTab === "notes" ? "sel" : "", onclick: () => { this.scoutTab = "notes"; this.show("scout"); } }, `Тех-заметки (${s.notesFound.length}/${TECH_NOTES.length})`)));
    if (this.scoutTab === "trips") {
      left.append(h("p", { class: "muted" }, "Можно отправиться отсюда — или доехать до точки 🔍 в свободной езде и обыскать её лично (F / Y)."));
      for (const l of LOCATIONS) {
        const locked = s.rep < l.repRequired;
        left.append(h("button", { class: "item", disabled: locked, onclick: () => this.doScout(l.id) },
          h("div", { class: "grow" }, h("div", { class: "t" }, l.name), h("div", { class: "s" }, l.desc)),
          h("span", { class: locked ? "tag bad" : "tag" }, locked ? `🔒 ${l.repRequired} REP` : `⛽ ${money(l.fuelCost)}`)));
      }
      const rumors = Object.entries(s.rumors).filter(([, v]) => v > 0);
      if (rumors.length) left.append(h("h3", {}, "Слухи"), ...rumors.map(([id, step]) => h("div", { class: "card", style: "margin-bottom:6px" }, h("b", {}, `Цепочка: ${id.replace("r_", "")} — шаг ${step}`))));
    } else {
      for (const n of TECH_NOTES) {
        const found = s.notesFound.includes(n.id);
        const read = s.notesRead.includes(n.id);
        left.append(h("button", { class: "item", disabled: !found, onclick: () => this.readNote(n.id) },
          h("div", { class: "grow" }, h("div", { class: "t" }, found ? n.title : "???"), h("div", { class: "s" }, found ? `Открывает: ${n.unlocks}` : "Ищи на вылазках")),
          read ? h("span", { class: "tag good" }, "прочитано") : found ? h("span", { class: "tag gold" }, "новая") : h("span", { class: "tag" }, "🔒")));
      }
    }
    this.app.ui.append(left);
  }

  private readNote(id: string): void {
    const n = TECH_NOTES.find((x) => x.id === id)!;
    if (!this.save.notesRead.includes(id)) this.save.notesRead.push(id);
    this.modal(h("div", {}, h("h2", {}, n.title), h("p", { style: "line-height:1.6;font-size:1.05em" }, n.text), h("p", { class: "tag good" }, `Открыта настройка: ${n.unlocks}`),
      h("button", { "data-back": true, class: "primary", onclick: () => this.closeModal(() => this.show("scout")) }, "Понял")));
  }

  doScout(locId: string, fromDrive = false): void {
    const lines = ["Светишь фонариком…", "Дёргаешь ворота…", "Разговариваешь с охранником…", "Заглядываешь под брезент…"];
    const txt = h("p", { class: "muted" }, lines[0]);
    this.modal(h("div", {}, h("h2", {}, "Ищем…"), txt));
    let i = 0;
    const iv = setInterval(() => (txt.textContent = lines[++i % lines.length]), 700);
    setTimeout(() => {
      clearInterval(iv);
      const r = scout(this.save, locId);
      this.app.persist();
      const back = () => this.closeModal(() => { if (fromDrive) this.app.resume(); else this.show("scout"); });
      if ("error" in r) {
        this.modal(h("div", {}, h("h2", {}, "Не вышло"), h("p", {}, r.error), h("button", { "data-back": true, onclick: back }, "Ок")));
        return;
      }
      this.modal(h("div", {}, h("h2", {}, r.title), h("p", { style: "line-height:1.6" }, r.text),
        h("div", { class: "row" },
          r.kind === "car" ? h("button", { class: "primary", onclick: () => { this.save.selected = r.carUid!; this.app.refreshGarageCar(); this.closeModal(() => { if (fromDrive) this.app.exitToMenu(); this.show("workshop"); }); } }, "В мастерскую") : null,
          r.kind === "note" ? h("button", { class: "primary", onclick: () => this.readNote(r.noteId!) }, "Прочитать") : null,
          h("button", { "data-back": true, onclick: back }, fromDrive ? "Ехать дальше" : "Ок"))));
    }, 2600);
  }

  scoutFromDrive(locId: string): void {
    this.app.ui.querySelector(".center-modal")?.remove();
    this.doScout(locId, true);
  }

  // ======================= РЫНОК =======================
  private market(): void {
    const s = this.save;
    const day = gameDay(s);
    const left = h("div", { class: "side left" }, h("h2", {}, `Барахолка · игровой день ${day}`),
      h("p", { class: "muted" }, `Объявления и спрос меняются с игровым днём (каждые ${ACTS_PER_DAY} действия: заезд, событие, вылазка), а не по реальному календарю — пропуск реальных дней ничего не отнимает. Купи хлам дёшево → восстанови → продай, когда спрос на модель высокий.`),
      h("p", { class: "muted" }, "Перепродажа в день покупки — с дисконтом перекупщика; машину из салона дороже нового экземпляра не продать."));
    for (const l of listings(day, s.rep)) {
      const spec = carById(l.carId);
      left.append(h("div", { class: "card", style: "margin-bottom:8px" },
        h("div", { class: "row" }, h("b", { style: "flex:1" }, `${spec.brand} ${spec.model} (${spec.year})`), h("span", { class: "tag" }, `состояние ${l.cond}%`), h("span", { class: "tag gold" }, `спрос ×${demand(l.carId, day).toFixed(2)}`)),
        h("div", { class: "muted" }, `${l.seller}: ${l.note}`),
        h("button", { style: "margin-top:8px", onclick: () => { const r = buyListing(s, l); toast(r.ok ? r.msg ?? "" : r.msg, r.ok ? "good" : "bad"); this.show("market"); } }, `Купить · ${money(l.price)}`)));
    }
    const right = h("div", { class: "side right" }, h("h2", {}, "Продать"));
    for (const c of s.cars) {
      const spec = carById(c.carId);
      if (spec.availability === "premium") continue;
      const v = marketValue(c, day, partsValue(c));
      right.append(h("button", { class: "item", onclick: () => { const r = sellOnMarket(s, c.uid); toast(r.msg ?? "", r.ok ? "good" : "bad"); this.app.refreshGarageCar(); this.show("market"); } },
        h("div", { class: "grow" }, h("div", { class: "t" }, `${spec.brand} ${spec.model}`), h("div", { class: "s" }, `Состояние ${Math.round(STAGES.reduce((a, st) => a + c.condition[st], 0) / 5)}% · спрос ×${demand(c.carId, day).toFixed(2)}${c.boughtDay === day ? " · куплена сегодня" : ""}`)),
        h("span", { class: "tag good" }, money(v))));
    }
    this.app.ui.append(left, right);
  }

  // ======================= СОРЕВНОВАНИЯ =======================
  private events(): void {
    const s = this.save;
    const now = new Date();
    const c = selectedCar(s);
    const spec = carById(c.carId);
    const left = h("div", { class: "side left" }, h("h2", {}, "Соревнования"), h("p", { class: "muted" }, "Лимит класса заставляет думать: иногда, чтобы победить, надо СНЯТЬ лишнюю мощность и вложиться в подвеску."));
    for (const ev of EVENTS) {
      const pi = performanceIndex(spec, c.build, c.tune, weatherById(ev.weather));
      const allowed = classAllowed(pi.cls, ev.maxClass);
      const locked = s.rep < ev.repRequired;
      const best = s.best[`event:${ev.id}`];
      const rivals = rivalResults(ev, now);
      left.append(h("div", { class: "card", style: "margin-bottom:10px" },
        h("div", { class: "row" }, h("b", { style: "flex:1;font-size:1.1em" }, ev.name), h("span", { class: `tag cls cls-${ev.maxClass}` }, `≤${ev.maxClass}`), h("span", { class: "tag" }, weatherById(ev.weather).name), h("span", { class: "tag" }, ev.mode === "timeAttack" ? "тайм-аттак" : ev.mode === "gymkhana" ? "джимхана" : "дрифт")),
        h("div", { class: "muted" }, `${ev.series ?? ""} · ${ev.desc}`),
        h("div", { class: "muted", style: "margin-top:6px" }, `Соперники: ${rivals.map((r) => `${r.name} (${r.city}) — ${ev.mode === "timeAttack" ? r.result.toFixed(2) + " с" : num(r.result)}`).join(" · ")}`),
        h("div", { class: "muted" }, `Призы: ${ev.prizes.map(money).join(" / ")} · взнос ${money(ev.entry)}${best !== undefined ? ` · твой лучший: ${ev.mode === "timeAttack" ? best.toFixed(2) + " с" : num(best)}` : ""}`),
        h("button", { class: "primary", style: "margin-top:8px", disabled: locked || !allowed || !isDrivable(c), onclick: () => {
          const r = enterEvent(s, ev, pi.cls);
          if (!r.ok) return toast(r.msg, "bad");
          this.app.startDrive("event", ev.weather, ev);
        } }, locked ? `🔒 ${ev.repRequired} REP` : !allowed ? `Твой класс ${pi.cls} — не допуск` : "Участвовать")));
    }
    const right = h("div", { class: "side right" }, h("h2", {}, "Контракты спонсоров"));
    const done = (s as SaveData & { contractsDone?: string[] }).contractsDone ?? [];
    for (const ct of CONTRACTS) {
      const pr = contractProgress(s, ct);
      right.append(h("div", { class: "card", style: "margin-bottom:8px" }, h("div", { class: "row" }, h("b", { style: "flex:1" }, ct.sponsor), done.includes(ct.id) ? h("span", { class: "tag good" }, "выполнен") : h("span", { class: "tag gold" }, money(ct.reward))),
        h("div", {}, ct.text), h("div", { class: "prog", style: "margin-top:6px" }, h("i", { style: `width:${Math.min(100, (pr / ct.target) * 100)}%` })), h("div", { class: "muted" }, `${num(Math.min(pr, ct.target))} / ${num(ct.target)}`)));
    }
    this.app.ui.append(left, right);
  }

  // ======================= САЛОН / DLC =======================
  private shop(): void {
    const s = this.save;
    const left = h("div", { class: "side left" }, h("h2", {}, "Автосалон"), h("p", { class: "muted" }, "Новые машины за игровые $. Редкие — только находками и слухами. Машины из DLC-пакетов продаются здесь же, за $ и с тем же порогом REP."));
    for (const c of dealershipCars(s)) {
      const need = SHOP_REP[c.tier];
      const dlc = c.availability === "premium";
      left.append(h("button", { class: "item", disabled: s.rep < need, onclick: () => { const r = buyCar(s, c.id); toast(r.ok ? r.msg ?? "" : r.msg, r.ok ? "good" : "bad"); this.app.refreshGarageCar(); this.show("shop"); } },
        h("div", { class: "grow" }, h("div", { class: "t" }, `${c.brand} ${c.model}`, dlc ? h("span", { class: "tag acc", style: "margin-left:8px" }, "DLC") : null),
          h("div", { class: "s" }, `${c.year} · ${c.engine} · ${c.powerHp} л.с. · ${c.massKg} кг · ${c.drive} · Cd ${c.aero.cd.toFixed(2)}${dlc && c.peer ? ` · аналог: ${carById(c.peer).model}` : ""}`)),
        h("span", { class: s.rep < need ? "tag bad" : "tag good" }, s.rep < need ? `🔒 ${need} REP` : money(c.price))));
    }

    const right = h("div", { class: "side right" }, h("h2", {}, "DLC и поддержка"),
      h("p", { class: "muted" }, "Игра премиум: внутриигровой валюты нет. Дополнения — обычные Steam DLC с фиксированной ценой. Машины из DLC — сайдгрейды: тот же PI-класс, бесплатный аналог в каждом классе, никаких бонусов к $, REP и мастерству."),
      h("p", { class: "tag gold" }, "Демо: в Steam это покупка DLC, здесь — переключатель. Платежей в прототипе нет."));
    for (const p of packsView(s)) {
      const toggle = h("button", { class: p.owned ? "sel" : "", role: "switch", "aria-checked": String(p.owned), onclick: () => {
        const r = demoSetPack(s, p.id, !p.owned);
        toast(r.ok ? r.msg ?? "" : r.msg, "info");
        this.app.refreshGarageCar();
        this.app.persist();
        this.show("shop");
      } }, p.owned ? "ДЕМО: есть ✓ (выключить)" : "ДЕМО: отметить как купленный");
      right.append(h("div", { class: "card", style: "margin-bottom:10px" },
        h("div", { class: "row" }, h("b", { style: "flex:1;font-size:1.05em" }, p.name), h("span", { class: "tag" }, p.kind === "cars" ? "машины" : "косметика"), p.owned ? h("span", { class: "tag good" }, "есть") : null),
        h("div", { class: "muted" }, `${p.nameRu} · в Steam: ${p.release}`),
        h("div", { class: "t", style: "margin:6px 0" }, `Цена в Steam: ${formatPackPrice(p.price)}`),
        h("ul", { class: "muted", style: "margin:4px 0 8px 1.1em;padding:0" }, ...p.contents.map((x) => h("li", {}, x))),
        toggle));
    }

    right.append(h("h3", {}, "Подписанные сборки · бесплатно"),
      h("p", { class: "muted" }, "Сетапы пилотов Синдиката. Применяются бесплатно к твоей машине той же модели; детали из рецепта покупаешь за $ в Тюнинге, мастерство качаешь сам."));
    const cur = selectedCar(s);
    for (const sb of SIGNED_BUILDS) {
      const base = carById(sb.baseId);
      const mine = cur.carId === sb.baseId;
      const recipe = mine ? signedBuildRecipe(s, cur) : null;
      right.append(h("button", { class: "item", disabled: !mine, title: mine ? "" : `Выбери в гараже ${base.brand} ${base.model}`, onclick: () => {
        const r = applySignedBuild(s, cur, sb.id);
        toast(r.ok ? r.msg ?? "" : r.msg, r.ok ? "good" : "bad");
        this.app.refreshGarageCar();
        this.app.persist();
        this.show("shop");
      } },
        h("div", { class: "grow" }, h("div", { class: "t" }, sb.title), h("div", { class: "s" }, mine && recipe
          ? `от ${sb.author} · деталей по рецепту: ${recipe.parts.length}, ≈ ${money(recipe.cash)}`
          : `от ${sb.author} · для ${base.brand} ${base.model}`)),
        h("span", { class: "tag" }, mine ? "применить сетап" : "другая модель")));
    }
    this.app.ui.append(left, right);
  }

  // ======================= НАСТРОЙКИ =======================
  private settingsScreen(): void {
    const st = this.app.save.settings;
    const apply = () => { this.app.applySettings(); this.app.persist(); };
    const sel = <K extends keyof typeof st>(key: K, label: string, opts: [string, string][]) => {
      const el = h("select", {});
      for (const [v, n] of opts) el.append(h("option", { value: v, selected: String(st[key]) === v }, n));
      el.addEventListener("change", () => {
        const raw = el.value;
        (st as unknown as Record<string, unknown>)[key] = raw === "true" ? true : raw === "false" ? false : isNaN(Number(raw)) || key === "resolution" ? raw : Number(raw);
        apply();
      });
      return h("div", { class: "slider-row" }, h("span", {}, label), el, h("span"));
    };
    const range = <K extends keyof typeof st>(key: K, label: string, min: number, max: number, step: number) => {
      const val = h("b", {}, String(st[key]));
      const el = h("input", { type: "range", min, max, step, value: st[key] as number });
      el.addEventListener("input", () => { (st as unknown as Record<string, number>)[key] = Number(el.value); val.textContent = el.value; });
      el.addEventListener("change", apply);
      return h("div", { class: "slider-row" }, h("span", {}, label), el, val);
    };
    const yes: [string, string][] = [["true", "Вкл"], ["false", "Выкл"]];
    const tabs = [["graphics", "Графика"], ["controls", "Управление"], ["gameplay", "Геймплей"], ["audio", "Звук и доступность"]];
    const left = h("div", { class: "side left", style: "width:min(640px,60vw)" }, h("h2", {}, "Настройки"),
      h("div", { class: "row" }, ...tabs.map(([id, n]) => h("button", { class: this.settingsTab === id ? "sel" : "", onclick: () => { this.settingsTab = id; this.show("settings"); } }, n))));
    if (this.settingsTab === "graphics") {
      left.append(
        sel("quality", "Качество", [["low", "Низкое"], ["medium", "Среднее"], ["high", "Высокое"], ["ultra", "Ультра"]]),
        sel("resolution", "Разрешение рендера", [["native", "Родное экрана"], ["1080", "1080p (Full HD)"], ["1440", "1440p (2K)"], ["2160", "2160p (4K UHD)"]]),
        sel("shadows", "Тени", yes), sel("bloom", "Свечение (bloom)", yes),
        range("particles", "Дым / частицы", 0.2, 1.5, 0.1), range("fov", "Поле зрения", 50, 90, 1), range("uiScale", "Масштаб интерфейса", 0.8, 1.6, 0.05),
        h("p", { class: "muted" }, `Сейчас рендер: ${this.app.renderer.renderSize().w}×${this.app.renderer.renderSize().h}. 4K-режим рендерит в 3840×2160 независимо от размера окна (суперсэмплинг на мониторах меньше).`));
    } else if (this.settingsTab === "controls") {
      const glyph = this.app.input.glyphs();
      left.append(h("p", { class: "muted" }, `Устройство: ${this.app.input.padName || "геймпад не найден (нажми любую кнопку)"} · Рули Logitech/Thrustmaster/Fanatec определяются как геймпад — назначь ось руля и педали ниже.`),
        sel("glyphs", "Иконки кнопок", [["auto", "Авто"], ["xbox", "Xbox"], ["ps", "PlayStation"]]),
        range("deadzone", "Мёртвая зона", 0, 0.3, 0.01), range("steerSens", "Чувствительность руля", 0.5, 2, 0.05), range("steerLinearity", "Нелинейность руля", 0.6, 2.5, 0.05), sel("vibration", "Вибрация", yes));
      const table = h("div", {});
      for (const a of Object.keys(ACTION_NAMES) as Action[]) {
        const keys = st.bindings.keys[a].map((k) => bindLabel(k, "kb")).join(", ");
        const pads = st.bindings.pad[a].map((b) => bindLabel(b, glyph === "kb" ? "xbox" : glyph)).join(", ");
        table.append(h("div", { class: "slider-row", style: "grid-template-columns:150px 1fr 1fr" }, h("span", {}, ACTION_NAMES[a]),
          h("button", { onclick: (e: Event) => this.rebind(a, "key", e.currentTarget as HTMLElement) }, keys || "—"),
          h("button", { onclick: (e: Event) => this.rebind(a, "pad", e.currentTarget as HTMLElement) }, pads || "—")));
      }
      left.append(h("h3", {}, "Назначение (клавиатура · геймпад/руль)"), table,
        h("button", { style: "margin-top:10px", onclick: () => { st.bindings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS.bindings)); apply(); this.show("settings"); } }, "Сбросить управление"));
    } else if (this.settingsTab === "gameplay") {
      left.append(sel("autoGearbox", "Коробка", [["true", "Автомат"], ["false", "Механика (E/Q, RB/LB, сцепление C/X)"]]),
        range("countersteer", "Помощь контрруля", 0, 1, 0.05), range("stability", "Стабилизация", 0, 1, 0.05),
        sel("units", "Единицы", [["kmh", "км/ч"], ["mph", "mph"]]),
        h("p", { class: "muted" }, "Хардкор: помощь контрруля 0, стабилизация 0, механика. Ровно как в жизни — и ровно так же больно."),
        h("h3", {}, "Прогресс"),
        h("button", { onclick: () => { if (confirm("Стереть весь прогресс?")) { this.app.save = newSave(); this.app.persist(); this.app.refreshGarageCar(); this.show("home"); } } }, "Начать заново"));
    } else {
      left.append(range("masterVol", "Общая громкость", 0, 1, 0.05), range("engineVol", "Мотор", 0, 1, 0.05), sel("colorblind", "Режим для дальтоников", yes),
        h("p", { class: "muted" }, "Язык: русский. Английский и другие языки — по плану локализации (EU/US — английский, немецкий, французский, испанский, польский)."));
    }
    this.app.ui.append(left);
  }

  private rebind(a: Action, kind: "key" | "pad", btn: HTMLElement): void {
    btn.textContent = kind === "key" ? "Нажми клавишу… (Esc — отмена)" : "Нажми кнопку / поверни ось… (Esc — отмена)";
    this.app.input.capture((b) => {
      const st = this.app.save.settings;
      if (b.cancel) return this.show("settings");
      const bind = kind === "key" ? (b.key ? { key: b.key } : null) : b.pad ? { pad: b.pad } : null;
      if (!bind) return this.show("settings"); // клавиатура в колонке геймпада и наоборот — ничего не меняем
      const label = bind.key ? bindLabel(bind.key, "kb") : bindLabel(bind.pad!, this.app.input.glyphs() === "kb" ? "xbox" : this.app.input.glyphs());
      const blocking = blockingConflicts(st.bindings, a, bind);
      // тост — после перерисовки экрана, иначе show() его снесёт
      if (blocking.length) {
        this.show("settings");
        toast(`«${label}» уже на «${blocking.map((x) => ACTION_NAMES[x]).join("», «")}» — сначала переназначь там. Две функции вождения на одной клавише не ставим.`, "bad");
        return;
      }
      const other = bindingConflicts(st.bindings, a, bind);
      if (bind.key) st.bindings.keys[a] = [bind.key];
      if (bind.pad) st.bindings.pad[a] = [bind.pad];
      this.app.persist();
      this.show("settings");
      if (other.length) toast(`Внимание: «${label}» также на «${other.map((x) => ACTION_NAMES[x]).join("», «")}».`);
    });
  }

  // ======================= МОДАЛКИ =======================
  private modal(content: HTMLElement): void {
    this.app.ui.querySelector(".center-modal")?.remove();
    const m = h("div", { class: "center-modal" }, h("div", { class: "modal" }, content));
    this.app.ui.append(m);
    setTimeout(() => {
      const b = m.querySelector<HTMLElement>("button.primary, button");
      if (b) this.app.nav.focus(b);
    }, 0);
  }

  private closeModal(then?: () => void): void {
    this.app.ui.querySelector(".center-modal")?.remove();
    then?.();
  }

  pauseMenu(): void {
    this.modal(h("div", {}, h("h2", {}, "Пауза"),
      h("div", { class: "list" },
        h("button", { "data-back": true, class: "primary", onclick: () => this.app.resume() }, "Продолжить"),
        h("button", { onclick: () => { this.app.session?.resetCar(); this.app.resume(); } }, "Вернуть машину на дорогу"),
        h("button", { onclick: () => { this.app.ui.querySelector(".center-modal")?.remove(); this.app.endDrive(); } }, "Закончить заезд"))));
  }

  results(s: Session): void {
    if (s.opts.match) return this.matchResults(s);
    const r = s.result!;
    const now = new Date();
    const save = this.save;
    const ev = s.opts.event;
    const lines: (HTMLElement | string)[] = [];
    let title = "Заезд окончен";
    if (ev) {
      const metric = ev.mode === "timeAttack" ? (r.finishedRoute ? r.time : 9999) : r.score;
      const res = finishEvent(save, ev, metric, now);
      if (passTime(save)) lines.push(h("p", { class: "muted" }, `Новый игровой день ${gameDay(save)}: на барахолке свежие объявления и спрос.`));
      title = res.place <= 3 ? `${["🥇", "🥈", "🥉"][res.place - 1]} ${res.place} место — ${ev.name}` : `${res.place} место — ${ev.name}`;
      lines.push(h("p", {}, ev.mode === "timeAttack" ? (r.finishedRoute ? `Время: ${r.time.toFixed(2)} с` : "Маршрут не пройден") : `Очки: ${num(r.score)}`),
        h("p", { class: "tag good" }, `Приз ${money(res.cash)} · +${res.rep} REP`),
        h("p", { class: "muted" }, rivalResults(ev, now).map((x) => `${x.name}: ${ev.mode === "timeAttack" ? x.result.toFixed(2) + " с" : num(x.result)}`).join(" · ")));
      void placeFor;
    } else if (s.opts.mode !== "free" || r.score > 0) {
      const rw = rewardRun(save, r.score, s.opts.weather.id, s.opts.mode === "run");
      lines.push(h("p", { style: "font-size:2.2em;font-weight:900;font-style:italic;margin:4px 0" }, `${num(r.score)} · ${grade(r.score)}`),
        h("p", {}, `+${money(rw.cash)} · +${rw.rep} REP · +${rw.xp} мастерства`));
      if (rw.levelUp) lines.push(h("p", { class: "tag acc" }, `Мастерство машины → ${rw.levelUp}! Открыты новые детали.`));
      if (rw.dailyReward) lines.push(h("p", { class: "tag gold" }, `Задание игрового дня выполнено: +${money(rw.dailyReward.cash)}`));
      if (rw.newDay) lines.push(h("p", { class: "muted" }, `Новый игровой день ${gameDay(save)}: на барахолке свежие объявления и спрос.`));
    }
    const cmsgs = bumpContracts(save, { driftDistance: r.driftDistance, bestCombo: r.bestCombo, weather: s.opts.weather.id, clips: r.clips, crashes: r.crashes, duration: r.duration, maxAngle: r.maxAngle });
    cmsgs.forEach((m) => lines.push(h("p", { class: "tag good" }, m)));
    lines.push(h("p", { class: "muted" }, `Лучшая связка ${num(r.bestCombo)} · макс. угол ${r.maxAngle}° · боком ${num(r.driftDistance)} м · самая длинная ${num(r.longestChain)} м${r.wallTime > 0 ? ` · у стены ${r.wallTime} с` : ""} · клиппинг ${r.clips} · удары ${r.crashes}`));
    if (damageTotal(s.damage) > 0.01) lines.push(h("p", { class: "tag bad" }, `Повреждения ${Math.round(damageTotal(s.damage) * 100)}% — загляни в Мастерскую`));
    this.app.persist();
    this.modal(h("div", {}, h("h2", {}, title), ...lines,
      h("div", { class: "row" },
        h("button", { class: "primary", "data-back": true, onclick: () => this.app.exitToMenu() }, "В гараж"),
        !ev ? h("button", { onclick: () => this.app.startDrive(s.opts.mode, s.opts.weather.id) }, "Ещё раз") : null)));
  }
}

export { partKey };
