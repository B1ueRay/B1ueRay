"use client";
import { useState } from "react";
import { Link, useLocale } from "@/i18n/client";
import { pay } from "@/i18n/pay";
import { startCheckout } from "@/actions/payments";
import { ActionForm, CheckField } from "./form";

export type PayOption = { id: string; name: string; text: string; price: string; priceNote: string; days: number };
/** The last screen before paying: final price, what starts when, and a button that says what it costs. */
export function PayForm({ options, listingId, campaignId, consumer, selected, disabled }: { options: PayOption[]; listingId?: number; campaignId?: number; consumer: boolean; selected?: string; disabled?: boolean }) {
  const t = pay[useLocale()], [id, setId] = useState(options.some((o) => o.id === selected) ? selected! : options[0].id), cur = options.find((o) => o.id === id)!;
  if (disabled) return <p className="note note-bad">{t.err.disabled}</p>;
  return (
    <ActionForm action={startCheckout} submit={t.pay(cur.price)} tone="btn-obra" className="grid gap-5">
      {listingId && <input type="hidden" name="listing" value={listingId} />}
      {campaignId && <input type="hidden" name="campaign" value={campaignId} />}
      <fieldset className="grid gap-3"><legend className="sr-only">{t.option}</legend>
        {options.map((o) => (
          <label key={o.id} className={`grid cursor-pointer grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-box border-2 bg-paper p-4 sm:grid-cols-[auto_1fr_auto] ${o.id === id ? "border-ink" : "border-line hover:border-mute"}`}>
            <input type="radio" name="product" value={o.id} checked={o.id === id} onChange={() => setId(o.id)} className="mt-0.5 h-5 w-5 accent-[var(--color-via)]" />
            <span><strong className="text-lg">{o.name}</strong> <span className="text-mute">({t.days(o.days)})</span><span className="block">{o.text}</span></span>
            <span className="col-start-2 sm:col-start-3 sm:text-right"><strong className="text-xl">{o.price}</strong><span className="hint block">{o.priceNote}</span></span>
          </label>
        ))}
      </fieldset>
      <p>{t.noRenew}</p>
      {consumer ? <CheckField key={id} name="consent" label={t.consent(t.days(cur.days))} /> : <p className="hint">{t.business}</p>}
      <p className="hint">{t.agree} <Link className="underline" href={consumer ? "/legal/condiciones" : "/legal/condiciones-profesionales"}>{consumer ? t.terms : t.termsPro}</Link>.</p>
    </ActionForm>
  );
}
