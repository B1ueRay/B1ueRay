"use client";
import { useState } from "react";
import { Printer } from "lucide-react";
import { useLocale } from "@/i18n/client";
import { tools } from "@/i18n/tools";
import { Field } from "@/components/ui";
import { Choice, NumberInput, SelectInput, TextInput } from "./fields";
import { contractText, EMPTY, type ContractData, type Person } from "./contract-text";
export function ContractForm() {
  const l = useLocale(), t = tools[l].contract, [d, set] = useState<ContractData>(EMPTY), sale = d.kind === "sale";
  const on = <K extends keyof ContractData>(k: K) => (v: string) => set((s) => ({ ...s, [k]: v as ContractData[K] }));
  const who = (k: "buyer" | "seller", f: keyof Person) => (v: string) => set((s) => ({ ...s, [k]: { ...s[k], [f]: v } }));
  const c = contractText(d);
  const person = (k: "buyer" | "seller", title: string) => (
    <fieldset className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2"><legend className="pr-3 text-lg font-extrabold">{title}</legend>
      <TextInput id={`${k}-name`} label={t.name} value={d[k].name} onChange={who(k, "name")} /><TextInput id={`${k}-nif`} label={t.nif} max={15} value={d[k].nif} onChange={who(k, "nif")} />
      <TextInput id={`${k}-address`} label={t.address} value={d[k].address} onChange={who(k, "address")} /><TextInput id={`${k}-phone`} type="tel" max={20} label={t.phone} value={d[k].phone} onChange={who(k, "phone")} />
    </fieldset>
  );
  return (
    <div className="grid items-start gap-8 lg:grid-cols-2 print:block">
      <form className="no-print panel grid min-w-0 gap-6" onSubmit={(e) => { e.preventDefault(); window.print(); }} autoComplete="off">
        <p className="note note-ok">{t.private}</p>
        <Choice legend={t.kind} name="kind" value={d.kind} onChange={on("kind")} options={[["sale", t.sale], ["deposit", t.deposit]]} />
        {person("seller", t.seller)}{person("buyer", t.buyer)}
        <fieldset className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2"><legend className="pr-3 text-lg font-extrabold">{t.vehicle}</legend>
          <TextInput id="make" label={t.make} value={d.make} onChange={on("make")} className="sm:col-span-2" /><TextInput id="plate" max={12} label={t.plate} value={d.plate} onChange={on("plate")} /><TextInput id="vin" max={20} label={t.vin} value={d.vin} onChange={on("vin")} />
          <TextInput id="firstReg" type="date" label={t.firstReg} value={d.firstReg} onChange={on("firstReg")} /><NumberInput id="km" label={t.km} value={d.km} onChange={on("km")} /><TextInput id="itv" type="date" label={t.itv} value={d.itv} onChange={on("itv")} />
          <Field id="defects" label={t.defects} hint={t.defectsHint} className="sm:col-span-2"><textarea id="defects" rows={4} maxLength={2000} className="input" value={d.defects} onChange={(e) => on("defects")(e.target.value)} aria-describedby="defects-hint" /></Field>
          <SelectInput id="charges" label={t.charges} value={d.charges} onChange={on("charges")} options={[["free", t.noCharges], ["with", t.withCharges]]} />
          {d.charges === "with" && <TextInput id="chargesText" max={400} label={t.chargesText} value={d.chargesText} onChange={on("chargesText")} />}
        </fieldset>
        <fieldset className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2"><legend className="pr-3 text-lg font-extrabold">{t.deal}</legend>
          <NumberInput id="price" label={t.price} value={d.price} onChange={on("price")} />
          {!sale && <NumberInput id="amount" label={t.amount} value={d.amount} onChange={on("amount")} />}
          <SelectInput id="payment" label={t.payment} hint={d.payment === "cash" ? t.cashHint : undefined} value={d.payment} onChange={on("payment")} options={[["transfer", t.pays.transfer], ["cheque", t.pays.cheque], ["cash", t.pays.cash]]} />
          {sale ? <><TextInput id="delivery" type="datetime-local" label={t.delivery} hint={t.deliveryHint} value={d.delivery} onChange={on("delivery")} /><NumberInput id="keys" label={t.keys} value={d.keys} onChange={on("keys")} /></>
            : <><TextInput id="deadline" type="date" label={t.deadline} value={d.deadline} onChange={on("deadline")} /><SelectInput id="arras" label={t.arras} value={d.arras} onChange={on("arras")} options={[["penal", t.penal], ["refund", t.refund]]} className="sm:col-span-2" /></>}
          <TextInput id="place" label={t.place} max={80} value={d.place} onChange={on("place")} /><TextInput id="date" type="date" label={t.date} value={d.date} onChange={on("date")} />
        </fieldset>
        <div className="flex flex-wrap gap-3"><button className="btn btn-main"><Printer size={20} aria-hidden />{t.print}</button><button type="button" className="btn btn-line" onClick={() => set(EMPTY)}>{t.clear}</button></div>
        <p className="hint">{t.legal}</p>
      </form>
      <section aria-label={t.preview} className="min-w-0 print:block">
        <h2 className="no-print mb-3">{t.preview}</h2>
        <article lang="es" className="[overflow-wrap:anywhere] border border-line bg-white p-6 text-[.95rem] leading-relaxed sm:p-8 print:border-0 print:p-0 print:text-[10.5pt]">
          <h2 className="text-xl">{c.title}</h2><p className="mt-3">{c.intro}</p>
          {c.parties.map(([k, v]) => <p key={k} className="mt-3"><strong>{k}:</strong> {v}.</p>)}
          <h3 className="mt-5">Vehículo</h3>
          <table className="table mt-1"><tbody>{c.vehicle.map(([k, v]) => <tr key={k}><th scope="row" className="w-2/5">{k}</th><td>{v}</td></tr>)}</tbody></table>
          <p className="mt-4">{c.lead}</p>
          <ol className="mt-4 grid gap-3">{c.clauses.map(([k, v], i) => <li key={k} className="break-inside-avoid whitespace-pre-line"><strong>{i + 1}. {k}.</strong> {v}</li>)}</ol>
          <div className="break-inside-avoid"><p className="mt-5">{c.end}</p><div className="mt-6 grid grid-cols-2 gap-8"><p className="border-b border-ink pb-20">La parte vendedora</p><p className="border-b border-ink pb-20">La parte compradora</p></div></div>
        </article>
      </section>
    </div>
  );
}
