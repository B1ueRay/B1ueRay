import type { ReactNode } from "react";
/** Shared frame of tool and help pages. */
export function ToolPage({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return <div className="wrap py-8 print:w-full print:py-0"><div className="no-print mb-6 max-w-[70ch]"><h1>{title}</h1>{intro && <p className="mt-2 text-lg text-mute">{intro}</p>}</div>{children}</div>;
}
export const first = (v: string | string[] | undefined, re: RegExp) => { const s = Array.isArray(v) ? v[0] : v; return s && re.test(s) ? s : undefined; };
export type SP = Promise<Record<string, string | string[] | undefined>>;
