"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
/** Refreshes a few times while the bank's confirmation is on its way. */
export function Poll({ label }: { label: string }) {
  const r = useRouter();
  useEffect(() => { let n = 0; const t = setInterval(() => { if (++n > 20) clearInterval(t); else r.refresh(); }, 3000); return () => clearInterval(t); }, [r]);
  return <button type="button" className="btn btn-line" onClick={() => r.refresh()}>{label}</button>;
}
