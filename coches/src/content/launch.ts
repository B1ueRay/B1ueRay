import { operator } from "@/lib/brand";
/** Operator data the law requires on the site (LSSI art. 10). Empty means the site must not open to the public. */
const REQUIRED = { name: "OPERATOR_NAME", nif: "OPERATOR_NIF", address: "OPERATOR_ADDRESS", email: "OPERATOR_EMAIL" } as const;
const ADVISED = { registry: "OPERATOR_REGISTRY", phone: "OPERATOR_PHONE" } as const;
const missing = (m: Record<string, string>) => { const o = operator() as Record<string, string>; return Object.entries(m).filter(([k]) => !o[k]?.trim()).map(([, env]) => env); };
/** Env variables that still block a public launch. Empty array = ready. */
export const launchBlockers = (): string[] => missing(REQUIRED);
/** Registry entry (companies must state it, sole traders have none) and phone. */
export const launchWarnings = (): string[] => missing(ADVISED);
