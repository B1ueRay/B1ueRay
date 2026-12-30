"use server";
import { randomInt } from "node:crypto";
import { z } from "zod";
import type { ActionState } from "@/components/ui";
import { common } from "@/i18n/common";
import { content } from "@/i18n/content";
import { getLocale } from "@/i18n/server";
import { isDemo, operator } from "@/lib/brand";
import { sendEmail } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/lib/session";
import { CONTACT_TOPICS } from "@/content/contact";
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export async function sendContact(_: ActionState, form: FormData): Promise<ActionState> {
  const l = await getLocale(), t = content[l].contact.err, c = common[l];
  const p = z.object({
    name: z.string().trim().min(1).max(100), email: z.string().trim().toLowerCase().max(200).pipe(z.email()), topic: z.enum(CONTACT_TOPICS), message: z.string().trim().min(20).max(4000),
  }).safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  if (!p.success) return { error: c.invalid, fields: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), t[i.path[0] as "name"]])) };
  const to = operator().email;
  if (!to && !isDemo()) return { error: t.off };
  // Without a trusted proxy every visitor shares one key, so that window is wider
  const ip = await clientIp(), d = p.data;
  if (!(await rateLimit(`contact:${ip}`, ip === "direct" ? 60 : 6, 3600)) || !(await rateLimit(`contact:${d.email}`, 4, 3600))) return { error: c.tooMany };
  const ref = Array.from({ length: 8 }, () => ABC[randomInt(ABC.length)]).join(""), u = await currentUser();
  await sendEmail(to || "contact@demo.invalid", `[${ref}] ${content.es.contact.topics[d.topic]}`, [
    `Referencia: ${ref}`, `Tema: ${content.es.contact.topics[d.topic]}`, `Nombre: ${d.name}`, `Responder a: ${d.email}`, `Idioma: ${l}`, `Cuenta: ${u ? u.id : "sin sesión"}`, "", d.message,
  ].join("\n"));
  return { ok: true, data: { ref } };
}
