"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui";
import { chat } from "@/i18n/chat";
import { common } from "@/i18n/common";
import { getLocale } from "@/i18n/server";
import * as core from "@/lib/chat-core";
import { rateLimit } from "@/lib/rate-limit";
import { currentUser } from "@/lib/session";

const idOk = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0 && (n as number) < 2 ** 31;
const MAX = 2000;
async function begin(id: unknown, key: string, max: number, seconds: number) {
  const [u, l] = await Promise.all([currentUser(), getLocale()]), t = chat[l].fail, c = common[l];
  const stop = !u ? c.loginNeeded : !idOk(id) ? t.notFound : !(await rateLimit(`${key}:${u.id}`, max, seconds)) ? c.tooMany : null;
  return { userId: u?.id ?? "", stop, t };
}
type Sent = NonNullable<ActionState> & { message?: core.ChatMessage };
const wrap = (r: core.ChatResult, t: (typeof chat)["es"]["fail"]): Sent => (r.ok ? { ok: true, data: { id: r.id }, message: r.message } : { error: t[r.code] });

/** First contact from an ad (or one more message in the same conversation). Returns the conversation id. */
export async function startConversation(listingId: number, body: string, offerAmount?: number): Promise<ActionState> {
  const { userId, stop, t } = await begin(listingId, "chat-new", 20, 3600);
  if (stop) return { error: stop };
  if (typeof body !== "string" || body.length > MAX) return { error: t.long };
  const r = await core.startConversation(userId, listingId, body, offerAmount || undefined);
  if (r.ok) revalidatePath("/cuenta/mensajes");
  return wrap(r, t);
}
export async function sendMessage(conversationId: number, body: string): Promise<Sent> {
  const { userId, stop, t } = await begin(conversationId, "chat-msg", 30, 60);
  if (stop) return { error: stop };
  if (typeof body !== "string" || body.length > MAX) return { error: t.long };
  return wrap(await core.sendMessage(userId, conversationId, { body }), t);
}
export async function makeOffer(conversationId: number, amount: number): Promise<Sent> {
  const { userId, stop, t } = await begin(conversationId, "chat-offer", 20, 3600);
  return stop ? { error: stop } : wrap(await core.sendMessage(userId, conversationId, { offer: amount }), t);
}
export async function respondOffer(messageId: number, accept: boolean): Promise<Sent> {
  const { userId, stop, t } = await begin(messageId, "chat-msg", 30, 60);
  return stop ? { error: stop } : wrap(await core.answerOffer(userId, messageId, accept === true), t);
}
export async function blockConversation(conversationId: number, on: boolean): Promise<ActionState> {
  const { userId, stop, t } = await begin(conversationId, "chat-msg", 30, 60);
  if (stop) return { error: stop };
  const r = await core.setBlock(userId, conversationId, on === true);
  if (r.ok) revalidatePath(`/cuenta/mensajes/${conversationId}`);
  return wrap(r, t);
}
