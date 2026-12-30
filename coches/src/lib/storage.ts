import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";

/** Local disk by default; any S3-compatible bucket when S3_* is set. Keys look like "p/ab12…-l.webp". */
const KEY = /^[a-z]+\/[A-Za-z0-9_-]+\.(webp|pdf)$/;
const root = () => path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR || ".data/files");
const s3 = () => process.env.S3_BUCKET_URL
  ? { url: process.env.S3_BUCKET_URL.replace(/\/$/, ""), c: new AwsClient({ accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!, region: process.env.S3_REGION || "auto", service: "s3" }) } : null;
const check = (k: string) => { if (!KEY.test(k)) throw new Error("Bad storage key"); return k; };

export async function putFile(key: string, body: Buffer, type: string) {
  check(key);
  const s = s3();
  if (s) {
    const r = await s.c.fetch(`${s.url}/${key}`, { method: "PUT", body: new Uint8Array(body), headers: { "content-type": type } });
    if (!r.ok) throw new Error(`Storage PUT failed: ${r.status}`);
    return;
  }
  const f = path.join(/*turbopackIgnore: true*/ root(), key);
  await mkdir(/*turbopackIgnore: true*/ path.dirname(f), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ f, body);
}
export async function getFile(key: string): Promise<Buffer | null> {
  if (!KEY.test(key)) return null;
  const s = s3();
  if (s) { const r = await s.c.fetch(`${s.url}/${key}`); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; }
  return readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ root(), key)).catch(() => null);
}
export async function deleteFile(key: string) {
  check(key);
  const s = s3();
  if (s) { await s.c.fetch(`${s.url}/${key}`, { method: "DELETE" }); return; }
  await rm(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ root(), key), { force: true });
}
