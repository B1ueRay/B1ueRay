import { CITIES, CLASSES, COUNTRIES, SUPPLIERS, FX } from "./data.js";
import { search, riskAssess, cancellationFee, bookingCode, trustScore, supplierEconomics, rentalDays } from "./engine.js";
import { RISKS, VERDICT, UNIT_ECONOMICS, KPIS, CHECKLIST, STOP_CRITERIA } from "./risks.js";

{
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
  };
  const pad = (n) => String(n).padStart(2, "0");
  const localInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fmtDate = (s) => new Date(s).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  let currency = store.get("ww.cur", "EUR");
  const money = (eur) => {
    const v = eur * (FX[currency] || 1);
    return new Intl.NumberFormat("ru-RU", { style: "currency", currency, maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v);
  };

  // ---------- form setup ----------
  const cityOpts = CITIES.map((c) => `<option value="${c.id}">${esc(c.name)}, ${esc(COUNTRIES[c.country].name)}</option>`).join("");
  $("pickupCity").innerHTML = cityOpts;
  $("dropoffCity").innerHTML = cityOpts;
  $("pickupCity").value = "MUC";
  $("dropoffCity").value = "PRG";
  const start = new Date(); start.setDate(start.getDate() + 30); start.setHours(10, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 7);
  $("pickup").value = localInput(start);
  $("dropoff").value = localInput(end);
  $("cur").innerHTML = Object.keys(FX).map((c) => `<option>${c}</option>`).join("");
  $("cur").value = currency;

  const extraCountries = ["AT", "CZ", "PL", "HU", "SI", "HR", "IT", "FR", "CH", "UK", "BA", "ME", "RS", "AL", "UA", "MD", "TR"];
  let chosen = new Set(["AT"]);
  const drawChips = () => {
    $("countryChips").innerHTML = extraCountries.map((c) => `<button type="button" class="chip${chosen.has(c) ? " on" : ""}" data-c="${c}" aria-pressed="${chosen.has(c)}">${esc(COUNTRIES[c].name)}</button>`).join("");
  };
  drawChips();
  $("countryChips").addEventListener("click", (e) => {
    const c = e.target.closest("[data-c]")?.dataset.c;
    if (!c) return;
    chosen.has(c) ? chosen.delete(c) : chosen.add(c);
    drawChips(); run();
  });

  $("classBoxes").innerHTML = Object.entries(CLASSES).map(([k, c]) => `<label class="c"><input type="checkbox" id="cl-${k}" value="${k}"> ${esc(c.label)}</label>`).join("");

  const query = () => ({
    pickupCity: $("pickupCity").value,
    dropoffCity: $("dropoffCity").value,
    pickup: $("pickup").value,
    dropoff: $("dropoff").value,
    driverAge: Number($("driverAge").value) || 30,
    cardType: $("cardType").value,
    airport: $("airport").checked,
    countries: [...chosen],
    coverage: $("covFull").checked ? "full" : "basic",
    classes: Object.keys(CLASSES).filter((k) => $("cl-" + k).checked),
    sort: $("sort").value,
  });

  // ---------- car drawing ----------
  const carSvg = (cls) => {
    const tall = ["suv", "van"].includes(cls), body = { premium: "#10223a", ev: "#e9eef3", van: "#4fb3e8", suv: "#ff7a1a" }[cls] || "#c9d6e2";
    const roof = tall ? "M18 22 L28 8 H74 L86 22Z" : "M22 22 L34 10 H64 L78 22Z";
    return `<svg viewBox="0 0 100 56" aria-hidden="true"><ellipse cx="50" cy="50" rx="44" ry="4" fill="#0b17261f"/><path d="${roof}" fill="${body}" stroke="#10223a" stroke-width="1.5"/><path d="M30 20 L37 12 H48 V20Z M52 12 H62 L71 20 H52Z" fill="#bfe6fa"/><rect x="6" y="21" width="88" height="20" rx="8" fill="${body}" stroke="#10223a" stroke-width="1.5"/><rect x="84" y="26" width="8" height="4" rx="2" fill="#ffd27a"/><circle cx="26" cy="42" r="8" fill="#10223a"/><circle cx="26" cy="42" r="3.5" fill="#c9d6e2"/><circle cx="74" cy="42" r="8" fill="#10223a"/><circle cx="74" cy="42" r="3.5" fill="#c9d6e2"/></svg>`;
  };

  // ---------- search ----------
  let last = { results: [], excluded: [] };
  function run() {
    const q = query();
    if (!rentalDays(q.pickup, q.dropoff)) {
      $("results").innerHTML = `<p class="verdict decline">Дата возврата должна быть позже даты выдачи.</p>`;
      $("exclBox").hidden = true;
      return;
    }
    last = search(q);
    const days = rentalDays(q.pickup, q.dropoff);
    const pc = CITIES.find((c) => c.id === q.pickupCity), dc = CITIES.find((c) => c.id === q.dropoffCity);
    $("resTitle").textContent = `${last.results.length} предложений: ${pc.name} → ${dc.name}`;
    $("resMeta").textContent = `${days} сут. · ${q.countries.length ? "выезд: " + q.countries.map((c) => COUNTRIES[c].name).join(", ") : "без выезда за границу"}`;
    $("results").innerHTML = last.results.length ? last.results.map(offerHtml).join("") : `<p class="verdict review">Под ваш маршрут ничего не нашлось. Посмотрите ниже, почему: обычно мешает выезд в страну, которую прокатчики не страхуют, или дебетовая карта.</p>`;
    $("exclBox").hidden = !last.excluded.length;
    $("exclSum").textContent = `Скрыто ${last.excluded.length} предложений — показать причины`;
    $("exclRows").innerHTML = last.excluded.map((x) => `<tr><td>${esc(x.supplier)}</td><td>${esc(x.cls)}</td><td>${esc(x.reason)}</td></tr>`).join("");
    store.set("ww.q", { ...q, countries: q.countries });
  }

  const offerHtml = (o, i) => `
    <article class="offer">
      <div class="car">${carSvg(o.cls)}<div>
        <h3>${esc(o.car.label)} · <span class="mute" style="font-weight:500">${esc(o.car.model)}</span></h3>
        <div class="mute">${esc(o.supplier)} · ${o.rating}★ (${o.reviews.toLocaleString("ru-RU")} отзывов после аренды)</div>
        <div class="trust" title="Индекс надёжности">Надёжность ${o.trust}<i><span style="width:${o.trust}%"></span></i></div>
        <div class="chips" style="margin-top:6px">${[o.car.gear, `${o.car.seats} мест`, o.car.fuel, o.fuel === "full-to-full" ? "полный—полный" : "предоплата топлива", o.kmPerDay ? `${o.kmPerDay} км/сут` : "без лимита км", `бесплатная отмена за ${o.freeCancelHours} ч`].map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>
      </div></div>
      <div class="price">
        <small>Итого за ${o.days} сут., все обязательные сборы включены</small>
        <b>${money(o.total)}</b>
        <small>сейчас ${money(o.payNow)} · на стойке ${money(o.payAtDesk)}</small>
        <small>депозит ${money(o.deposit)} · франшиза ${money(o.excess)}${o.excessCovered ? ", возместит страховщик-партнёр" : ""}</small>
        <button class="pri" data-i="${i}" style="margin-top:6px">Детали и бронь</button>
      </div>
      ${o.warnings.length ? `<ul class="warn">${o.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
    </article>`;

  $("results").addEventListener("click", (e) => {
    const i = e.target.closest("[data-i]")?.dataset.i;
    if (i != null) openBooking(last.results[+i]);
  });
  $("sf").addEventListener("input", run);
  $("sf").addEventListener("submit", (e) => { e.preventDefault(); run(); });
  for (const id of ["sort", "covBasic", "covFull"]) $(id).addEventListener("change", run);
  $("classBoxes").addEventListener("change", run);
  $("cur").addEventListener("change", () => { currency = $("cur").value; store.set("ww.cur", currency); run(); renderBookings(); renderPartners(); });

  // ---------- booking dialog ----------
  const LINE_LABELS = { base: "Аренда", discount: "Скидка за длительность", youngFee: "Молодой водитель", airportFee: "Сбор аэропорта", crossBorderFee: "Выезд за границу", oneWayFee: "Возврат в другом городе", fuelCharge: "Предоплата топлива", coverage: "Защита от франшизы" };
  let current = null;
  function openBooking(o) {
    current = o;
    const q = query();
    const lines = Object.entries(o.lines).filter(([, v]) => v).map(([k, v]) => `<div><span>${LINE_LABELS[k]}</span><span>${k === "discount" ? "−" : ""}${money(v)}</span></div>`).join("");
    const lc = Object.entries(COUNTRIES).filter(([, c]) => c.zone !== "sanctioned").map(([k, c]) => `<option value="${k}">${esc(c.name)}</option>`).join("") + `<option value="US">США</option><option value="GE">Грузия</option><option value="KZ">Казахстан</option>`;
    $("dlgIn").innerHTML = `
      <div class="sum"><h2 style="margin:0">${esc(o.car.label)} · ${esc(o.supplier)}</h2><button type="button" id="dlgX" aria-label="Закрыть">✕</button></div>
      <p class="mute" style="margin:0">${fmtDate(q.pickup)} → ${fmtDate(q.dropoff)} · договор аренды заключается с ${esc(o.supplier)}, Wheelway — посредник.</p>
      <div class="lines">${lines}<div class="tot"><span>Итого</span><span>${money(o.total)}</span></div>
        <div><span>Платите сейчас</span><span>${money(o.payNow)}</span></div>
        <div><span>Платите на стойке</span><span>${money(o.payAtDesk)}</span></div>
        <div><span>Блокировка депозита на кредитной карте</span><span>${money(o.deposit)}</span></div></div>
      <p class="note" style="margin:0">${o.paymentModel === "prepaid" ? `Онлайн оплачивается вся аренда. Прокатчик получит деньги через ${o.payoutAfterPickupDays} дня после выдачи машины.` : "Онлайн оплачиваются комиссия площадки и защита от франшизы, остальное — прокатчику на стойке."} Права на 14-дневный отказ при аренде авто на даты нет (Директива 2011/83/ЕС, ст. 16). Бесплатная отмена у этого прокатчика — до ${o.freeCancelHours} ч до выдачи, позже — стоимость суток.</p>
      <form id="bf" class="grid2">
        <label>Имя водителя<input id="bName" required autocomplete="name" value="Alex Demo"></label>
        <label>Email<input id="bEmail" type="email" required value="alex@example.com"></label>
        <label>Страна выдачи прав<select id="bLic">${lc}</select></label>
        <label>Страна банка карты<select id="bCardC">${lc}</select></label>
        <label class="c" style="flex-direction:row;display:flex;align-items:center;gap:8px;color:var(--ink)"><input type="checkbox" id="bIdp"> Есть международное удостоверение (IDP)</label>
        <button class="pri" type="submit">Забронировать (демо, без оплаты)</button>
      </form>
      <div id="bOut"></div>`;
    $("bLic").value = "DE"; $("bCardC").value = "DE";
    $("dlgX").onclick = () => $("dlg").close();
    $("bf").onsubmit = (e) => { e.preventDefault(); confirmBooking(); };
    $("dlg").showModal();
  }

  function confirmBooking() {
    const q = query(), o = current;
    const books = store.get("ww.bookings", []);
    const hourAgo = Date.now() - 3600e3;
    const recent = books.filter((b) => b.createdAt > hourAgo).length;
    const driver = { name: $("bName").value, email: $("bEmail").value, licenceCountry: $("bLic").value, cardCountry: $("bCardC").value, idp: $("bIdp").checked };
    const risk = riskAssess(o, q, driver, new Date(), recent);
    const msg = { approve: "Бронь подтверждена после 3-D Secure.", review: "Бронь на проверке: 3-D Secure, плюс верификация прав и селфи (KYC) и ручное одобрение.", decline: "Бронь отклонена антифродом. Деньги не списаны." }[risk.decision];
    let code = "";
    if (risk.decision !== "decline") {
      code = bookingCode(Date.now() + books.length);
      books.unshift({ code, createdAt: Date.now(), status: risk.decision === "approve" ? "confirmed" : "review", q, o, driver: { name: driver.name } });
      store.set("ww.bookings", books.slice(0, 30));
      renderBookings();
    }
    $("bOut").innerHTML = `<div class="verdict ${risk.decision}"><b>${msg}</b>${code ? ` Код: ${code}.` : ""}<br>Риск-скор: ${risk.score} (порог проверки 30, отказа 60).
      ${risk.reasons.length ? `<ul>${risk.reasons.map((r) => `<li>+${r.pts} — ${esc(r.why)}</li>`).join("")}</ul>` : "<br>Сигналов риска нет."}</div>`;
  }

  // ---------- bookings ----------
  function renderBookings() {
    const books = store.get("ww.bookings", []);
    $("bookList").innerHTML = books.length ? books.map((b, i) => {
      const fee = cancellationFee(b.o, b.q.pickup, new Date());
      return `<article class="offer"><div><h3>${esc(b.code)} · ${esc(b.o.car.label)} · ${esc(b.o.supplier)}</h3>
        <div class="mute">${fmtDate(b.q.pickup)} → ${fmtDate(b.q.dropoff)} · ${esc(b.driver.name)} · ${b.status === "confirmed" ? "подтверждена" : b.status === "review" ? "на проверке" : "отменена"}</div></div>
        <div class="price"><b>${money(b.o.total)}</b>${b.status !== "cancelled" ? `<small>отмена сейчас: ${fee ? "удержим " + money(fee) : "бесплатно"}</small><button data-cancel="${i}">Отменить</button>` : ""}</div></article>`;
    }).join("") : `<p class="mute">Пока пусто. Найдите машину во вкладке «Поиск».</p>`;
  }
  $("bookList").addEventListener("click", (e) => {
    const i = e.target.closest("[data-cancel]")?.dataset.cancel;
    if (i == null) return;
    const books = store.get("ww.bookings", []);
    books[+i].status = "cancelled";
    store.set("ww.bookings", books);
    renderBookings();
  });

  // ---------- partners ----------
  function renderPartners() {
    const p = { bookingsPerMonth: +$("pb").value, avgDays: +$("pd").value, dayRate: +$("pr").value, commission: +$("pc").value / 100 };
    $("pbV").textContent = p.bookingsPerMonth; $("pdV").textContent = p.avgDays; $("prV").textContent = money(p.dayRate); $("pcV").textContent = $("pc").value + "%";
    const e = supplierEconomics(p);
    $("pK").innerHTML = [["Оборот через площадку в месяц", money(e.gmv)], ["Комиссия площадке", money(e.fee)], ["Вам после комиссии", money(e.net)], ["Средний чек брони", money(e.avgBooking)]].map(([l, v]) => `<div class="kpi"><span class="mute">${l}</span><b>${v}</b></div>`).join("");
    $("supRows").innerHTML = [...SUPPLIERS].sort((a, b) => trustScore(b) - trustScore(a)).map((s) => `<tr><td>${esc(s.name)}</td><td>${{ network: "сеть", regional: "регион", local: "локальный" }[s.tier]}</td><td><b>${trustScore(s)}</b></td><td>${s.rating} (${s.reviews})</td><td>${(s.fulfilment * 100).toFixed(1)}%</td><td>${s.complaints}</td><td>${s.debitOk ? "да" : "нет"}</td><td>${Math.round(s.commission * 100)}%</td></tr>`).join("");
  }
  for (const id of ["pb", "pd", "pr", "pc"]) $(id).addEventListener("input", renderPartners);
  $("onboard").innerHTML = [
    ["Проверка компании (KYB)", "Реестр, бенефициары, санкционный скрининг, страховой полис парка, налоговые данные для DAC7."],
    ["Полная цена в фиде", "Все обязательные сборы и депозит передаются заранее. Сбор, всплывший на стойке, — штраф и понижение в выдаче."],
    ["SLA выдачи", "Машина класса не ниже забронированного. Не выдали — компенсацию клиенту оплачиваете вы, удерживаем из выплат."],
    ["Выплаты", "Через 2 дня после выдачи, через платёжного провайдера. Для новых партнёров резерв 10% на 30 дней."],
    ["Подключение", "API (OTA XML/REST), ваша система управления прокатом или ручной кабинет для маленьких парков."],
    ["Без навязывания", "Продажа страховки на стойке под давлением — жалоба, штраф, деактивация после трёх случаев."],
  ].map(([t, d]) => `<div class="kpi"><h3>${t}</h3><p class="mute" style="margin:6px 0 0">${d}</p></div>`).join("");

  // ---------- risks ----------
  const lvl = (r) => { const s = r.p * r.i; return s >= 15 ? ["h", "высокий"] : s >= 8 ? ["m", "средний"] : ["l", "низкий"]; };
  let riskFilter = "all";
  function renderRisks() {
    const cats = [...new Set(RISKS.map((r) => r.cat))];
    const cell = (p, i) => RISKS.filter((r) => r.p === p && r.i === i).length;
    const color = (p, i) => { const s = p * i; return s >= 15 ? "#ff7a1a" : s >= 8 ? "#ffc58f" : "#cfe9c9"; };
    let heat = `<div class="ax"></div>${[1, 2, 3, 4, 5].map((i) => `<div class="ax">${i}</div>`).join("")}`;
    for (let p = 5; p >= 1; p--) heat += `<div class="ax">${p}</div>` + [1, 2, 3, 4, 5].map((i) => `<div style="background:${color(p, i)}">${cell(p, i) || ""}</div>`).join("");
    const rows = RISKS.filter((r) => riskFilter === "all" || r.cat === riskFilter).sort((a, b) => b.p * b.i - a.p * a.i);
    const maxCost = Math.max(...UNIT_ECONOMICS.map((u) => Math.abs(u.y3)));
    $("riskRoot").innerHTML = `
      <h2>${esc(VERDICT.title)}</h2>
      <p style="max-width:70ch">${esc(VERDICT.text)}</p>
      <div class="kpis">${KPIS.map((k) => `<div class="kpi"><span class="mute">${esc(k.label)}</span><b>${esc(k.value)}</b><span class="note">${esc(k.note)}</span></div>`).join("")}</div>
      <div class="grid2" style="align-items:start;gap:28px">
        <div><h3 style="margin-bottom:8px">Карта рисков: вероятность × влияние</h3><div class="heat">${heat}</div><p class="note">По вертикали вероятность, по горизонтали влияние. В клетке — число рисков.</p></div>
        <div><h3 style="margin-bottom:8px">EBITDA на 3-й год (100 тыс. аренд)</h3>${UNIT_ECONOMICS.map((u) => `<div style="margin:10px 0"><div class="sum" style="margin:0"><span>${esc(u.name)}</span><b style="color:${u.y3 < 0 ? "var(--bad)" : "var(--ok)"}">${u.y3 > 0 ? "+" : ""}${u.y3} млн €</b></div><div class="bar"><span style="width:${(Math.abs(u.y3) / maxCost) * 100}%;background:${u.y3 < 0 ? "var(--bad)" : "var(--ok)"}"></span></div><span class="note">${esc(u.note)}</span></div>`).join("")}</div>
      </div>
      <h3 style="margin:28px 0 8px">Реестр рисков (${RISKS.length})</h3>
      <div class="chips" style="margin-bottom:10px">${["all", ...cats].map((c) => `<button type="button" class="chip${c === riskFilter ? " on" : ""}" data-rf="${esc(c)}">${c === "all" ? "Все" : esc(c)}</button>`).join("")}</div>
      <div class="scroll"><table class="stack"><thead><tr><th>ID</th><th>Риск</th><th>Уровень</th><th>В×Вл</th><th>Что делаем</th></tr></thead><tbody>
      ${rows.map((r) => { const [k, t] = lvl(r); return `<tr><td>${esc(r.id)}</td><td><b>${esc(r.title)}</b><br><span class="note">${esc(r.cat)}${r.unverified ? " · не проверено до конца" : ""}</span></td><td><span class="lvl ${k}">${t}</span></td><td>${r.p}×${r.i}</td><td>${esc(r.fix)}</td></tr>`; }).join("")}
      </tbody></table></div>
      <h3 style="margin:28px 0 8px">Стоп-тест через 6–9 месяцев: закрываемся, если не выполнено хоть одно</h3>
      <ul>${STOP_CRITERIA.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
      <h3 style="margin:28px 0 8px">Обязательно до запуска</h3>
      <ul>${CHECKLIST.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
      <p class="note">Оценки собраны командами агентов (право, рынок и финансы, операции и антифрод) и перепроверены ИИ-аналитикой. Это не юридическая консультация.</p>`;
  }
  $("riskRoot").addEventListener("click", (e) => {
    const c = e.target.closest("[data-rf]")?.dataset.rf;
    if (c) { riskFilter = c; renderRisks(); }
  });

  // ---------- routing ----------
  const views = ["search", "bookings", "partners", "risks"];
  function route() {
    const v = views.includes(location.hash.slice(1)) ? location.hash.slice(1) : "search";
    for (const x of views) $("v-" + x).classList.toggle("on", x === v);
    $("hero").hidden = v !== "search";
    document.querySelectorAll("nav a.tab").forEach((a) => { if (a.getAttribute("href") === "#" + v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  }
  addEventListener("hashchange", route);

  addEventListener("claude:export", (e) => e.detail.setRows("#results", last.results.map((o) => ({ Прокатчик: o.supplier, Класс: o.car.label, Модель: o.car.model, "Итого, €": o.total, "Сейчас, €": o.payNow, "Депозит, €": o.deposit, Надёжность: o.trust, Предупреждения: o.warnings.join("; ") }))));

  route(); run(); renderBookings(); renderPartners(); renderRisks();
}
