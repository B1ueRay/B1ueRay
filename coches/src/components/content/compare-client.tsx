"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";
import { useCompare } from "@/components/compare";
import { content } from "@/i18n/content";
import { useLocale } from "@/i18n/client";
/** Without ids in the address, open the cars saved in this browser. */
export function OpenSaved() {
  const { ids } = useCompare(), r = useRouter(), path = usePathname(), key = ids.join(",");
  useEffect(() => { if (key) r.replace(`${path}?ids=${key}`); }, [key, r, path]);
  return null;
}
export function RemoveButton({ id, rest, name }: { id: number; rest: number[]; name: string }) {
  const { ids, toggle } = useCompare(), r = useRouter(), path = usePathname(), t = content[useLocale()].compare;
  return <button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-via hover:underline" aria-label={`${t.remove}: ${name}`} onClick={() => { if (ids.includes(id)) toggle(id); r.push(`${path}?ids=${rest.join(",")}`, { scroll: false }); }}><X size={16} aria-hidden />{t.remove}</button>;
}
