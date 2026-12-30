import { BRAND } from "@/lib/brand";
/** Mark: a wheel that is also a road disappearing to the horizon. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden><circle cx="16" cy="16" r="16" fill="#0a4a9e" /><circle cx="16" cy="16" r="12.4" fill="none" stroke="#fff" strokeWidth="1.8" /><path d="M13.6 11h4.8L23 25.8A12.4 12.4 0 0 1 9 25.8z" fill="#fff" /><path d="M16 13v2.4M16 18v3.2M16 24v3.4" stroke="#0a4a9e" strokeWidth="1.7" /></svg>
      <span className="pt-1 text-[1.45rem] font-black leading-none tracking-tight">{BRAND.name}</span>
    </span>
  );
}
