import { Platform } from "react-native";
import type { Locale } from "@/i18n";
/** The server. A release build without it shows a clear screen instead of failing on every request. */
export const API = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "") || (Platform.OS === "web" && typeof location !== "undefined" ? location.origin : __DEV__ ? (Platform.OS === "android" ? "http://10.0.2.2:3000" : "http://localhost:3000") : "");
export const media = (key: string, size: "s" | "l" = "s") => `${API}/media/${key}-${size}.webp`;
export class ApiError extends Error { constructor(public code: string, public status: number) { super(code); } }

const state: { token: string | null; locale: Locale; expired: () => void } = { token: null, locale: "es", expired: () => {} };
export const configure = (p: Partial<typeof state>) => Object.assign(state, p);
const headers = () => ({ accept: "application/json", "x-locale": state.locale, ...(state.token ? { authorization: `Bearer ${state.token}` } : {}) });

async function call(path: string, init: RequestInit = {}) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20_000);
  const sent = state.token;
  try {
    // No cookies: the token in the header is the only session
    const r = await fetch(API + path, { ...init, credentials: "omit", signal: stop.signal, headers: { ...headers(), ...init.headers } });
    const body = await r.json().catch(() => null);
    if (r.status === 401 && sent && sent === state.token && path.startsWith("/api/v1/")) state.expired();
    if (!r.ok) throw new ApiError(String(body?.code ?? body?.error ?? "http"), r.status);
    return { body, r };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("network", 0);
  } finally { clearTimeout(timer); }
}
export const get = async <T>(path: string): Promise<T> => (await call(`/api/v1/${path}`)).body as T;
export type Reply = { ok?: boolean; error?: string; fields?: Record<string, string>; data?: Record<string, string | number | boolean> };
const json = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
export const act = async <T = Reply>(name: string, body: object = {}): Promise<T> => (await call(`/api/v1/${name}`, json(body))).body as T;
export const send = async <T>(path: string, method: string, body?: object): Promise<T> => (await call(path, { ...json(body ?? {}), method })).body as T;
/** better-auth endpoints. The session token comes back in a header. */
export async function authCall(path: string, body: object) { const { body: b, r } = await call(`/api/auth/${path}`, json(body)); return { token: r.headers.get("set-auth-token"), body: b as Record<string, unknown> | null }; }

/** XHR because it streams the file from disk and reports progress. */
export function upload<T>(path: string, uri: string, blob: Blob | undefined, onProgress: (p: number) => void, file = { name: "photo.jpg", type: "image/jpeg" }): Promise<T> {
  return new Promise((ok, bad) => {
    const x = new XMLHttpRequest(), f = new FormData();
    if (blob) f.append("file", blob, file.name); else f.append("file", { uri, ...file } as unknown as Blob);
    x.open("POST", API + path); x.timeout = 120_000;
    for (const [k, v] of Object.entries(headers())) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { let b: unknown = null; try { b = JSON.parse(x.responseText); } catch { /* not JSON: handled as an error below */ } if (x.status < 300 && b) ok(b as T); else bad(new ApiError(String((b as { error?: string } | null)?.error ?? "http"), x.status)); };
    x.onerror = x.ontimeout = () => bad(new ApiError("network", 0));
    x.send(f);
  });
}

/* ---- Shapes of /api/v1 (src/lib/api-dto.ts on the server) ---- */
export type Card = { id: number; title: string; path: string; category: string; make: string; model: string; price: number; deal: string | null; year: number; km: number; fuel: string; transmission: string; powerCv: number | null; badge: string | null; province: string; body: string; photo: string | null; dealer: { name: string; verified: boolean } | null; sponsored: boolean; live: boolean; status: string };
export type Full = Card & {
  modelName: string; version: string; condition: string; month: number | null; drivetrain: string | null; displacement: number | null; doors: number | null; seats: number | null; color: string | null; co2: number | null; consumption: number | null; rangeKm: number | null; itvUntil: string | null; owners: number | null;
  equipment: string[]; description: string; serviceBook: boolean; accidentFree: boolean; needsRepair: boolean; imported: boolean; negotiable: boolean; exchange: boolean; vatDeductible: boolean; warrantyMonths: number | null; reportDate: string | null; city: string; hasPhone: boolean; marketPrice: number | null; marketSample: number | null; publishedAt: string | null; isDemo: boolean; photos: { key: string; width: number; height: number }[];
};
export type Ad = { id: number; title: string; body: string; cta: string; image: string | null; advertiser: string; payer: string; province: string | null; make: string | null } | null;
export type Home = { provinces: { p: string; n: number }[]; total: number; latest: Card[]; featured: Card[]; ad: Ad; demo: boolean };
export type Results = { items: Card[]; total: number; pages: number; ad: Ad };
export type Detail = {
  listing: Full; mine: boolean; history: { price: number; at: string }[]; related: Card[]; ad: Ad; reviews: { id: number; rating: number; body: string; reply: string | null; at: string }[];
  seller: { name: string; since: string; reviews: number; rating: number; pro: boolean; verified: boolean; trader: { legalName: string; nif: string; registry: string | null; address: string; email: string; phone: string; hours: string | null; description: string | null } | null };
};
export type Me = { name: string; email: string; phone: string | null; province: string | null; locale: Locale; emailMessages: boolean; emailAlerts: boolean; marketingOptIn: boolean; dealer: { name: string; status: string } | null; unread: number; notices: number; favorites: number[]; termsVersion: string };
export type Mine = { used: number; limit: number; items: (Card & { reason: string | null; views: number; phoneViews: number; chats: number; expiresAt: string | null; canRenew: boolean })[] };
export type Msg = { id: number; mine: boolean; kind: string; body: string; amount: number | null; status: string | null; at: string; risks: ("payment" | "courier" | "code" | "link")[] };
export type Thread = { messages: Msg[]; offers: { id: number; status: string }[]; listing: Card | null; buyer: boolean; name: string; blocked: "me" | "other" | null; canReview: boolean; review: { id: number; rating: number; body: string; reply: string | null } | null };
