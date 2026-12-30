import "server-only";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { BRAND } from "@/lib/brand";
import { saveImage } from "@/lib/images";
import { currentUser } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { getFile } from "@/lib/storage";

export const fail = (code: string, status: number) => Response.json({ error: code }, { status });
/** Browsers always send Origin on POST, PATCH and DELETE: refuse anything from another site. */
export function sameOrigin(req: Request) {
  // The phone app sends no Origin and no cookies. A page on another site cannot add this header without a CORS permission we never give.
  if (/^bearer /i.test(req.headers.get("authorization") ?? "") && !req.headers.get("cookie")) return true;
  const o = req.headers.get("origin");
  if (!o || !URL.canParse(o)) return false;
  return new URL(o).host === req.headers.get("host") || new URL(o).origin === new URL(BRAND.url).origin;
}
export const toId = (s: string) => (/^\d{1,9}$/.test(s) && Number(s) > 0 ? Number(s) : null);
export async function enter(req: Request, rawId: string, key: string, max: number): Promise<Response | { userId: string; id: number }> {
  if (!sameOrigin(req)) return fail("origin", 403);
  const u = await currentUser();
  if (!u) return fail("login", 401);
  const id = toId(rawId);
  if (!id) return fail("notFound", 404);
  if (!(await rateLimit(`${key}:${u.id}`, max, 3600))) return fail("tooMany", 429);
  return { userId: u.id, id };
}
/** Reads one file from a multipart body, refusing by declared size before buffering. */
export async function readUpload(req: Request, max: number): Promise<Buffer | "tooBig" | "none"> {
  const len = Number(req.headers.get("content-length"));
  if (!len) return "none";
  if (len > max + 20_000) return "tooBig";
  const f = (await req.formData().catch(() => null))?.get("file");
  if (!(f instanceof File) || !f.size) return "none";
  return f.size > max ? "tooBig" : Buffer.from(await f.arrayBuffer());
}
export type Area = { x: number; y: number; w: number; h: number };
/** Pixelates a region (fractions 0-1) to about six blocks across and blurs it, so the text cannot be rebuilt. */
export async function hideArea(key: string, a: Area) {
  const src = await getFile(`${key}-l.webp`);
  if (!src) throw new Error("PHOTO_MISSING");
  const { width: W, height: H } = await sharp(src).metadata();
  const left = Math.min(W - 1, Math.floor(a.x * W)), top = Math.min(H - 1, Math.floor(a.y * H));
  const width = Math.max(1, Math.min(W - left, Math.ceil(a.w * W))), height = Math.max(1, Math.min(H - top, Math.ceil(a.h * H)));
  const cols = Math.min(6, width), rows = Math.max(1, Math.min(6, Math.round((cols * height) / width)));
  const tiny = await sharp(src).extract({ left, top, width, height }).resize(cols, rows, { fit: "fill" }).png().toBuffer();
  const patch = await sharp(tiny).resize(width, height, { fit: "fill", kernel: "nearest" }).blur(Math.max(1, width / 24)).png().toBuffer();
  return saveImage(await sharp(src).composite([{ input: patch, left, top }]).png().toBuffer());
}
export const newKey = (folder: string, ext: string) => `${folder}/${randomBytes(16).toString("hex")}.${ext}`;
