import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { BRAND } from "./brand";

let transport: Transporter | null = null;
/** Records every email; sends through SMTP_URL when configured. Never throws: a mail failure must not break a user action. */
export async function sendEmail(to: string, subject: string, text: string) {
  const url = process.env.SMTP_URL;
  const [row] = await db.insert(schema.outbox).values({ to, subject, text, status: url ? "queued" : "dev" }).returning({ id: schema.outbox.id });
  if (!url) return;
  try {
    transport ??= nodemailer.createTransport(url);
    await transport.sendMail({ from: process.env.EMAIL_FROM || `${BRAND.name} <no-reply@${new URL(BRAND.url).hostname}>`, to, subject, text });
    // Links inside carry tokens: do not keep the text once delivered
    await db.update(schema.outbox).set({ status: "sent", text: "" }).where(eq(schema.outbox.id, row.id));
  } catch (e) {
    await db.update(schema.outbox).set({ status: "failed", error: String(e).slice(0, 500) }).where(eq(schema.outbox.id, row.id));
  }
}
