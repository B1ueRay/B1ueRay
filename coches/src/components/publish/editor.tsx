"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, CircleAlert, WandSparkles } from "lucide-react";
import { marketFor, saveListing, submitListing } from "@/actions/listings";
import { Field } from "@/components/ui";
import { BADGES, BODIES, CATALOG, COLORS, COLOR_HEX, DRIVETRAINS, EQUIPMENT, FUELS, TRANSMISSIONS, type Category } from "@/data/catalog";
import { PROVINCES, provinceName } from "@/data/provinces";
import type { Listing, Photo } from "@/db/schema";
import { INTL, localePath } from "@/i18n";
import { Link, useLocale } from "@/i18n/client";
import { common } from "@/i18n/common";
import { label, labels } from "@/i18n/labels";
import { publish } from "@/i18n/publish";
import { estimateBadge } from "@/lib/badge";
import { eur } from "@/lib/format";
import { FIELDS, maxYear, normaliseVehicle, OTHER, parsePatch, validateListing, type FieldName } from "@/lib/listing-rules";
import { dealOf, suspiciouslyCheap } from "@/lib/pricing";
import { composeDescription } from "./compose";
import { Photos } from "./photos";
import { ReportUpload } from "./report-upload";

type V = Record<FieldName, string | boolean | string[]>;
const STEPS = ["vehicle", "state", "photos", "text", "price", "contact"] as const;
type Step = (typeof STEPS)[number];
const STEP_OF: Partial<Record<FieldName | "photos", Step>> = { serviceBook: "state", accidentFree: "state", needsRepair: "state", imported: "state", warrantyMonths: "state", equipment: "state", owners: "state", itvUntil: "state", photos: "photos", description: "text", price: "price", negotiable: "price", exchange: "price", vatDeductible: "price", province: "contact", city: "contact", phone: "contact", showPhone: "contact", vin: "contact", plate: "contact" };
const stepOf = (f: string): Step => STEP_OF[f as FieldName] ?? "vehicle";
const toForm = (l: Listing): V => Object.fromEntries(FIELDS.map((f) => { const v = l[f]; return [f, typeof v === "boolean" || Array.isArray(v) ? v : v == null || (f === "km" && v === -1) || ((f === "year" || f === "price") && v === 0) ? "" : String(v)]; })) as V;

export function Editor({ listing, photos: p0, dealer, status }: { listing: Listing; photos: Photo[]; dealer: boolean; status: string }) {
  const l = useLocale(), t = publish[l], c = common[l], d = labels[l], r = useRouter(), auto = status === "draft" || status === "rejected";
  const [v, setV] = useState(() => toForm(listing)), [photos, setPhotos] = useState(p0), [errs, setErrs] = useState<Record<string, string>>({}), [checked, setChecked] = useState(!auto);
  const [step, setStep] = useState<Step>("vehicle"), [save, setSave] = useState<"idle" | "dirty" | "saving" | "saved" | "failed">("idle"), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, start] = useTransition();
  const [market, setMarket] = useState<Awaited<ReturnType<typeof marketFor>>>(null), ownBadge = useRef(!!listing.badge && listing.badge !== estimateBadge(listing.fuel, listing.year, listing.rangeKm, listing.category));
  const dirty = useRef(new Set<FieldName>()), values = useRef(v), timer = useRef<ReturnType<typeof setTimeout>>(undefined), queue = useRef<Promise<void>>(Promise.resolve()), head = useRef<HTMLHeadingElement>(null);

  /* ---- Saving: changed fields only, one request at a time ---- */
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      if (!dirty.current.size) return;
      const keys = [...dirty.current], patch = Object.fromEntries(keys.map((k) => [k, values.current[k]]));
      dirty.current.clear(); setSave("saving");
      const x = await saveListing(listing.id, patch).catch(() => null);
      if (x?.ok) { setErrs((e) => ({ ...Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k as FieldName))), ...x.fields })); setSave(dirty.current.size ? "dirty" : "saved"); }
      else { keys.forEach((k) => dirty.current.add(k)); setSave("failed"); if (x?.error) setMsg({ ok: false, text: x.error }); }
    });
    return queue.current;
  }, [listing.id]);
  const set = (patch: Partial<V>) => {
    const next = { ...values.current, ...patch };
    if (("fuel" in patch || "year" in patch || "rangeKm" in patch) && !ownBadge.current && next.fuel && Number(next.year) > 1900) { next.badge = estimateBadge(String(next.fuel), Number(next.year), Number(next.rangeKm) || null, String(next.category)); }
    for (const k of FIELDS) if (next[k] !== values.current[k]) dirty.current.add(k);
    setErrs((e) => (Object.keys(patch).some((k) => k in e) ? Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))) : e));
    values.current = next; setV(next); setMsg(null); setSave("dirty");
    if (auto) { clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 900); }
  };
  useEffect(() => {
    const hide = () => { if (auto && document.hidden) void flush(); };
    const leave = (e: BeforeUnloadEvent) => { if (dirty.current.size) e.preventDefault(); };
    document.addEventListener("visibilitychange", hide); window.addEventListener("beforeunload", leave);
    return () => { if (auto) void flush(); document.removeEventListener("visibilitychange", hide); window.removeEventListener("beforeunload", leave); };
  }, [auto, flush]);

  /* ---- Steps live in the hash so reload and the back button work ---- */
  useEffect(() => { const read = () => { const h = location.hash.slice(1); setStep((STEPS as readonly string[]).includes(h) ? (h as Step) : "vehicle"); }; read(); window.addEventListener("popstate", read); return () => window.removeEventListener("popstate", read); }, []);
  const goTo = (s: Step, push = true) => { if (s !== step && push) history.pushState(null, "", `#${s}`); setStep(s); setMsg(null); if (auto) void flush(); requestAnimationFrame(() => { head.current?.focus({ preventScroll: true }); head.current?.scrollIntoView({ block: "start" }); }); };

  /* ---- What the server would say, computed on the parsed form ---- */
  const parsed = useMemo(() => { const p = parsePatch(v); return { car: normaliseVehicle({ ...listing, ...p.patch }), bad: p.errors }; }, [v, listing]);
  const missing = useMemo(() => ({ ...validateListing(parsed.car, photos.length, dealer), ...parsed.bad }), [parsed, photos.length, dealer]);
  const stepErrors = (s: Step) => Object.keys(missing).filter((f) => stepOf(f) === s);
  const err = (f: FieldName | "photos") => errs[f] ?? (missing[f] && (checked || (parsed.bad[f as FieldName] && save !== "dirty")) ? t.err[missing[f]!] : undefined);
  const car = parsed.car;
  useEffect(() => {
    if (!car.make || !car.model || car.model === OTHER || !car.year || car.km < 0) { setMarket(null); return; }
    let on = true;
    const h = setTimeout(() => { marketFor({ category: car.category as Category, make: car.make, model: car.model, year: car.year, km: car.km, fuel: car.fuel || undefined, excludeId: listing.id }).then((m) => on && setMarket(m)).catch(() => {}); }, 700);
    return () => { on = false; clearTimeout(h); };
  }, [car.category, car.make, car.model, car.year, car.km, car.fuel, listing.id]);

  const firstBad = (fields: Record<string, unknown>) => { const s = STEPS.find((x) => Object.keys(fields).some((f) => stepOf(f) === x)); if (s) goTo(s); };
  const publishAd = () => start(async () => {
    setChecked(true); setErrs({});
    if (Object.keys(missing).length) { firstBad(missing); setMsg({ ok: false, text: t.fail.invalid }); return; }
    await flush();
    if (dirty.current.size) { setMsg({ ok: false, text: t.saveFailed }); return; }
    const x = await submitListing(listing.id);
    if (x?.ok) { r.push(localePath(l, "/cuenta?enviado=1")); return; }
    if (x?.fields) { setErrs(x.fields); firstBad(x.fields); }
    setMsg({ ok: false, text: x?.error || c.error });
  });
  const saveLive = () => start(async () => {
    setErrs({});
    if (Object.keys(missing).length) { firstBad(missing); setMsg({ ok: false, text: t.fail.invalid }); return; }
    const keys = [...dirty.current], x = await saveListing(listing.id, Object.fromEntries(keys.map((k) => [k, values.current[k]])));
    if (!x?.ok) { if (x?.fields) { setErrs(x.fields); firstBad(x.fields); } setMsg({ ok: false, text: x?.error || c.error }); return; }
    dirty.current.clear(); setSave("saved");
    setMsg({ ok: true, text: x.data?.status === "pending" && status !== "pending" ? t.savedReview : x.data?.status === "draft" ? t.savedBack : t.savedLive });
    r.refresh();
  });

  /* ---- Field helpers ---- */
  const S = (f: FieldName) => v[f] as string;
  const opt = <span className="font-normal text-mute"> ({t.optional})</span>;
  const aria = (f: FieldName, hint?: unknown) => ({ id: f, "aria-invalid": !!err(f), "aria-describedby": [hint && `${f}-hint`, err(f) && `${f}-err`].filter(Boolean).join(" ") || undefined, className: "input" });
  const input = (f: FieldName, name: string, o: { hint?: string; optional?: boolean; num?: boolean; props?: React.ComponentProps<"input">; className?: string } = {}) => (
    <Field id={f} label={<>{name}{o.optional && opt}</>} hint={o.hint} error={err(f)} className={o.className}><input {...aria(f, o.hint)} value={S(f)} onChange={(e) => set({ [f]: e.target.value })} inputMode={o.num ? "numeric" : undefined} autoComplete="off" {...o.props} /></Field>);
  const select = (f: FieldName, name: string, options: readonly (readonly [string, string])[], o: { hint?: string; optional?: boolean; onPick?: (x: string) => Partial<V>; disabled?: boolean } = {}) => (
    <Field id={f} label={<>{name}{o.optional && opt}</>} hint={o.hint} error={err(f)}><select {...aria(f, o.hint)} value={S(f)} disabled={o.disabled} onChange={(e) => set({ [f]: e.target.value, ...o.onPick?.(e.target.value) })}><option value="">{o.optional ? "" : t.choose}</option>{options.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>);
  const check = (f: FieldName, name: string, hint?: string) => <label className="check"><input type="checkbox" checked={v[f] as boolean} onChange={(e) => set({ [f]: e.target.checked })} /><span>{name}{hint && <span className="hint block">{hint}</span>}</span></label>;
  const of = (g: Record<string, string>, keys: readonly string[]) => keys.map((k) => [k, label(g, k)] as const);

  const cat = S("category") as Category, makes = CATALOG[cat] ?? [], models = makes.find((m) => m.slug === v.make)?.models ?? [], moto = cat === "motos", ev = v.fuel === "electrico", fresh = v.condition !== "used";
  const months = Array.from({ length: 12 }, (_, i) => [String(i + 1), new Intl.DateTimeFormat(INTL[l], { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2020, i, 1)))] as const);
  const years = Array.from({ length: maxYear() - 1949 }, (_, i) => String(maxYear() - i));
  if (S("year") && !years.includes(S("year"))) years.push(S("year"));
  const grid = "grid items-start gap-4 sm:grid-cols-2", emissions = (
    <div className={grid}>
      {!ev && input("consumption", t.consumption, { optional: v.condition !== "new", props: { inputMode: "decimal" } })}{ev && input("consumption", t.consumptionEv, { optional: v.condition !== "new", props: { inputMode: "decimal" } })}
      {input("co2", t.co2, { optional: v.condition !== "new", num: true })}{(ev || v.fuel === "phev") && input("rangeKm", t.range, { optional: !(ev && v.condition === "new"), num: true })}
    </div>);
  const equip = v.equipment as string[], price = car.price, deal = market && price ? dealOf(price, market.price) : null, i = STEPS.indexOf(step);

  const body: Record<Step, React.ReactNode> = {
    vehicle: <>
      <div className={grid}>
        {select("category", t.category, of(d.category, Object.keys(CATALOG)), { onPick: () => ({ make: "", model: "", modelName: "", body: "" }) })}
        {select("make", t.make, makes.map((m) => [m.slug, m.name] as const), { onPick: () => ({ model: "", modelName: "" }) })}
        {select("model", t.model, [...models.map((m) => [m.slug, m.name] as const), ...(v.make ? [[OTHER, t.other] as const] : [])], { disabled: !v.make, onPick: (x) => ({ modelName: models.find((m) => m.slug === x)?.name ?? "" }) })}
        {v.model === OTHER && input("modelName", t.modelName, { props: { maxLength: 60 } })}
        {input("version", t.version, { optional: true, hint: t.versionHint, props: { maxLength: 80 } })}
        {dealer && <Field id="condition" label={t.condition} error={err("condition")}><select {...aria("condition")} value={S("condition")} onChange={(e) => set({ condition: e.target.value })}>{of(d.condition, ["used", "km0", "new"]).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>}
        {select("year", t.year, years.map((y) => [y, y] as const))}{select("month", t.month, months, { optional: true })}
        {input("km", t.km, { num: true })}{select("fuel", t.fuel, of(d.fuel, FUELS))}{select("transmission", t.transmission, of(d.transmission, TRANSMISSIONS))}{select("body", t.body, of(d.body, BODIES[cat] ?? []))}
        {select("badge", t.badge, of(d.badge, BADGES), { hint: t.badgeHint, optional: true, onPick: (x) => { ownBadge.current = !!x; return {}; } })}
        {input("powerCv", t.power, { num: true, optional: true })}
      </div>
      {fresh && <div className="grid gap-3"><p className="note">{v.condition === "new" ? t.newNote : t.km0Note}</p>{emissions}</div>}
      <fieldset><legend className="mb-1 text-[.925rem] font-bold">{t.color}{opt}</legend><div className="flex flex-wrap gap-2">{COLORS.map((k) => <label key={k} className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded border-2 border-line bg-paper px-2.5 has-checked:border-via has-checked:bg-via-soft has-focus-visible:outline-3 has-focus-visible:outline-obra"><input type="radio" name="color" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" checked={v.color === k} onChange={() => set({ color: k })} /><span className="h-5 w-5 rounded-full border border-mute" style={{ background: COLOR_HEX[k] }} aria-hidden /><span className="pt-0.5">{label(d.color, k)}</span></label>)}</div></fieldset>
      <details open={["drivetrain", "displacement", "doors", "seats", "co2", "consumption", "rangeKm"].some((f) => err(f as FieldName)) || undefined}><summary className="min-h-11 py-2 font-bold text-via">{t.more}</summary><div className="grid gap-4 pt-2">
        <div className={grid}>{!moto && select("drivetrain", t.drivetrain, of(d.drivetrain, DRIVETRAINS), { optional: true })}{!ev && input("displacement", t.displacement, { num: true, optional: true })}{!moto && input("doors", t.doors, { num: true, optional: true })}{input("seats", t.seats, { num: true, optional: true })}</div>{!fresh && emissions}
      </div></details>
    </>,
    state: <>
      <fieldset className="grid gap-2"><legend className="mb-1 text-lg font-extrabold">{t.history}</legend>{check("serviceBook", t.serviceBook)}{check("accidentFree", t.accidentFree, t.accidentHint)}{check("needsRepair", t.needsRepair)}{check("imported", t.imported)}</fieldset>
      <div className={grid}>{input("owners", t.owners, { num: true, optional: true })}{input("itvUntil", t.itv, { optional: true, props: { type: "date" } })}{dealer && input("warrantyMonths", t.warranty, { num: true, optional: fresh, hint: v.condition === "new" ? t.warrantyNew : t.warrantyHint })}</div>
      {!dealer && <p className="note">{t.hidden}</p>}
      <fieldset className="grid gap-4"><legend className="mb-1 text-lg font-extrabold">{t.equipment}</legend>{Object.entries(EQUIPMENT).map(([g, keys]) => <div key={g} role="group" aria-label={label(d.equipGroup, g)}><p className="mb-1 font-bold text-mute" aria-hidden>{label(d.equipGroup, g)}</p><div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">{keys.map((k) => <label key={k} className="check min-h-10 items-center"><input type="checkbox" checked={equip.includes(k)} onChange={(e) => set({ equipment: e.target.checked ? [...equip, k] : equip.filter((x) => x !== k) })} /><span className="pt-0.5">{label(d.equip, k)}</span></label>)}</div></div>)}</fieldset>
    </>,
    photos: <>
      <Photos id={listing.id} photos={photos} onChange={setPhotos} onStatus={(s) => { if (s !== listing.status && !auto) { setMsg({ ok: true, text: s === "pending" ? t.savedReview : t.savedBack }); void (s === "draft" ? flush() : Promise.resolve()).then(() => r.refresh()); } }} />
      {err("photos") && <p className="err" role="alert">{err("photos")}</p>}
      <ReportUpload id={listing.id} status={listing.reportStatus} />
    </>,
    text: <>
      <button type="button" className="btn btn-line justify-self-start" onClick={() => { if (!S("description").trim() || confirm(t.replaceText)) set({ description: composeDescription(l, car, car.province ? provinceName(car.province) : "") }); }}><WandSparkles size={19} aria-hidden />{t.write}</button>
      <Field id="description" label={t.description} hint={<>{t.descHint} <span className="block">{t.chars(S("description").length)}</span></>} error={err("description")}><textarea {...aria("description", true)} rows={12} maxLength={5000} value={S("description")} onChange={(e) => set({ description: e.target.value })} /></Field>
    </>,
    price: <>
      <div className="panel !bg-field">
        <p className="font-bold">{t.market}</p>
        {market ? <><p className="text-3xl font-black">{eur(l, market.price)}</p><p className="mt-1">{t.marketRange(eur(l, market.low), eur(l, market.high), market.sample)}</p><div className="mt-2 flex flex-wrap items-center gap-x-4">{price !== market.price && <button type="button" className="btn btn-line" onClick={() => set({ price: String(market.price) })}>{t.useMarket}</button>}<Link href="/como-calculamos-el-precio" target="_blank" className="py-2 underline">{t.howPrice}</Link></div></>
          : <p className="mt-1">{car.make && car.model && car.year && car.km >= 0 && car.fuel ? t.marketNone : t.marketWait}</p>}
      </div>
      <div className={grid}>{input("price", t.price, { num: true, hint: dealer ? t.priceVat : t.priceHint, props: { className: "input text-xl font-bold" } })}
        <div className="grid content-start gap-2 sm:pt-7" aria-live="polite">{deal && <p>{t.dealWith} <span className={`tag ${deal === "high" ? "tag-bad" : deal === "fair" ? "tag-via" : "tag-ok"}`}>{label(d.deal, deal)}</span></p>}{market && price > 0 && suspiciouslyCheap(price, market.price) && <p className="note note-obra">{t.cheap}</p>}</div></div>
      <div className="grid gap-2">{check("negotiable", t.negotiable)}{check("exchange", t.exchange)}{dealer && check("vatDeductible", t.vat)}</div>
    </>,
    contact: <>
      <div className={grid}>{select("province", t.province, PROVINCES.map((p) => [p[0], p[1]] as const))}{input("city", t.city, { hint: t.cityHint, props: { maxLength: 60, autoComplete: "address-level2" } })}</div>
      <div className="grid gap-3">{input("phone", t.phone, { optional: !v.showPhone, className: "sm:max-w-xs", props: { type: "tel", autoComplete: "tel" } })}{check("showPhone", t.showPhone, t.phoneHint)}</div>
      <fieldset className="grid gap-3 rounded-box border border-line p-4"><legend className="px-1 text-lg font-extrabold">{t.privateTitle}</legend><p>{t.privateText}</p><div className={grid}>{input("vin", t.vin, { optional: true, hint: t.vinHint, props: { maxLength: 20, autoCapitalize: "characters", spellCheck: false } })}{input("plate", t.plate, { optional: true, props: { maxLength: 12, autoCapitalize: "characters", spellCheck: false } })}</div></fieldset>
    </>,
  };
  const saveText = save === "saving" ? t.saving : save === "failed" ? t.saveFailed : save === "dirty" ? (auto ? t.saving : t.unsaved) : save === "saved" && auto ? t.savedDraft : "";
  const todo = STEPS.filter((s) => stepErrors(s).length);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-8">
      <nav aria-label={t.stepOf(i + 1, STEPS.length)} className="lg:sticky lg:top-4">
        <ol className="grid grid-cols-6 gap-1 lg:grid-cols-1">{STEPS.map((s, k) => { const ok = !stepErrors(s).length, on = s === step; return (
          <li key={s}><button type="button" onClick={() => goTo(s)} aria-current={on ? "step" : undefined} aria-label={`${k + 1}. ${t.steps[s]}, ${ok ? t.done : t.todo}`} className={`flex min-h-11 w-full items-center justify-center gap-3 rounded border-2 px-1 font-bold lg:justify-start lg:px-3 ${on ? "border-via bg-via text-white" : "border-line bg-paper hover:border-via"}`}>
            <span className={`grid h-6 w-6 flex-none place-items-center rounded-full pt-0.5 text-sm ${on ? "bg-white text-via" : ok ? "bg-ok-soft text-ok" : "bg-field"}`}>{ok ? <Check size={16} strokeWidth={3} aria-hidden className="-mt-0.5" /> : k + 1}</span><span className="hidden pt-0.5 text-left lg:inline">{t.steps[s]}</span></button></li>); })}</ol>
      </nav>
      <form className="panel grid min-w-0 gap-6" onSubmit={(e) => e.preventDefault()} onBlur={() => { if (auto && dirty.current.size) void flush(); }} noValidate>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4"><div><p className="text-sm text-mute lg:hidden">{t.stepOf(i + 1, STEPS.length)}</p><h2 ref={head} tabIndex={-1} className="scroll-mt-4 outline-none">{t.steps[step]}</h2></div><p role="status" className={`min-h-5 text-sm ${save === "failed" ? "font-bold text-bad" : "text-mute"}`}>{saveText}</p></div>
        {body[step]}
        <div className="grid gap-4 border-t border-line pt-5">
          {step === "contact" && auto && todo.length > 0 && <div className="note note-obra"><p className="flex items-center gap-2 font-bold"><CircleAlert size={18} aria-hidden />{t.fix}</p><ul className="mt-1 flex flex-wrap gap-x-4">{todo.map((s) => <li key={s}><button type="button" className="min-h-9 underline" onClick={() => { setChecked(true); goTo(s); }}>{t.steps[s]}</button></li>)}</ul></div>}
          {msg && <p className={`note ${msg.ok ? "note-ok" : "note-bad"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
          <div className="flex flex-wrap items-center gap-3">
            {i > 0 && <button type="button" className="btn btn-line" onClick={() => goTo(STEPS[i - 1])}><ArrowLeft size={19} aria-hidden />{c.back}</button>}
            {i < STEPS.length - 1 && <button type="button" className={`btn ${auto ? "btn-main" : "btn-line"}`} onClick={() => goTo(STEPS[i + 1])}>{c.next}</button>}
            {!auto && <button type="button" className="btn btn-main" disabled={busy || save !== "dirty"} onClick={saveLive}>{t.saveChanges}</button>}
            {auto && i === STEPS.length - 1 && <button type="button" className="btn btn-obra" disabled={busy} onClick={publishAd}>{t.submit}</button>}
          </div>
          {auto && i === STEPS.length - 1 && <p className="hint">{t.submitHint}</p>}
        </div>
      </form>
    </div>
  );
}
