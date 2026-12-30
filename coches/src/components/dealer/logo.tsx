import { media } from "@/lib/media";
export function DealerLogo({ logoKey, name, className = "h-16 w-16" }: { logoKey: string | null; name: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return logoKey ? <img src={media(logoKey)} alt="" className={`flex-none rounded border border-line bg-paper object-contain ${className}`} /> : <span aria-hidden className={`grid flex-none place-items-center rounded bg-via pt-1 text-2xl font-black text-white ${className}`}>{[...name.trim()][0]?.toUpperCase()}</span>;
}
