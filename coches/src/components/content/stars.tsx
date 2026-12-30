import { Star } from "lucide-react";
export function Stars({ value, text }: { value: number; text: string }) {
  return <span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-flex">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={18} className={value >= n - 0.25 ? "fill-ink text-ink" : value >= n - 0.75 ? "fill-ink/40 text-ink" : "text-[#8b97a5]"} />)}</span><span className="font-bold">{text}</span></span>;
}
