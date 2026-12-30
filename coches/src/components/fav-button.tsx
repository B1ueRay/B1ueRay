"use client";
import { useOptimistic, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { toggleFavorite } from "@/actions/favorites";
import { useLocale } from "@/i18n/client";
import { isLocale, localePath } from "@/i18n";
import { common } from "@/i18n/common";
export function FavButton({ id, initial, text = false }: { id: number; initial: boolean; text?: boolean }) {
  const [on, setOn] = useState(initial), [opt, setOpt] = useOptimistic(on), [, start] = useTransition(), l = useLocale(), r = useRouter(), p = usePathname(), t = common[l];
  const click = () => start(async () => {
    setOpt(!on);
    const res = await toggleFavorite(id);
    if (res.login) { const seg = p.split("/")[1]; r.push(localePath(l, `/entrar?volver=${encodeURIComponent(isLocale(seg) ? p.slice(3) || "/" : p)}`)); } else setOn(!!res.on);
  });
  return <button type="button" onClick={click} aria-pressed={opt} aria-label={text ? undefined : opt ? t.removeFav : t.addFav} className={text ? "btn btn-line" : "grid h-11 w-11 place-items-center rounded-box bg-white hover:bg-via-soft"}><Heart size={22} aria-hidden className={opt ? "fill-bad text-bad" : ""} />{text && (opt ? t.saved : t.save)}</button>;
}
