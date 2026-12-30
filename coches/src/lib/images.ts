import "server-only";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { deleteFile, putFile } from "./storage";
export const MAX_UPLOAD = 15 * 1024 * 1024;
/** Re-encodes to WebP in two sizes. Re-encoding drops EXIF, including GPS position. */
export async function saveImage(input: Buffer, folder = "p") {
  const img = sharp(input, { limitInputPixels: 60_000_000, failOn: "error" }).rotate();
  const meta = await img.metadata();
  if (!["jpeg", "png", "webp", "heif"].includes(meta.format || "")) throw new Error("UNSUPPORTED_IMAGE");
  const key = `${folder}/${randomBytes(12).toString("hex")}`;
  const l = await img.clone().resize({ width: 1600, height: 1200, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  const s = await img.clone().resize({ width: 560, height: 420, fit: "inside", withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();
  await Promise.all([putFile(`${key}-l.webp`, l.data, "image/webp"), putFile(`${key}-s.webp`, s, "image/webp")]);
  return { key, width: l.info.width, height: l.info.height };
}
export const removeImage = (key: string) => Promise.all([deleteFile(`${key}-l.webp`), deleteFile(`${key}-s.webp`)]);
