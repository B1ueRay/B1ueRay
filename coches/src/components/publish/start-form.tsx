"use client";
import { useActionState } from "react";
import { Motorbike, Car, Caravan, Truck } from "lucide-react";
import { startListing } from "@/actions/listings";
import { CATEGORIES } from "@/data/catalog";
import { useLocale } from "@/i18n/client";
import { labels } from "@/i18n/labels";
import { publish } from "@/i18n/publish";
const icons = { coches: Car, motos: Motorbike, furgonetas: Truck, autocaravanas: Caravan };
export function StartForm() {
  const l = useLocale(), t = publish[l], [s, go, p] = useActionState(startListing, null);
  return (
    <form action={go} className="grid gap-3"><h2>{t.pick}</h2>
      <div className="grid grid-cols-2 gap-3">{CATEGORIES.map((c) => { const I = icons[c]; return <button key={c} name="category" value={c} disabled={p} className="grid min-h-32 place-items-center content-center gap-2 rounded-box border-2 border-line bg-paper p-3 text-lg font-extrabold hover:border-via hover:bg-via-soft disabled:opacity-60 sm:min-h-40"><I size={44} strokeWidth={1.6} aria-hidden className="text-via" />{labels[l].category[c]}</button>; })}</div>
      {s?.error && <p className="err" role="alert">{s.error}</p>}
    </form>
  );
}
