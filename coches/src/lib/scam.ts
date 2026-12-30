import { BRAND } from "./brand";
import { normalize } from "./slug";
/**
 * Signs of the usual fraud: pay in advance, send a courier, leave the site, hand over a code.
 * Used only to show a warning to the person who receives the message. Nothing is blocked or stored.
 */
export type Risk = "payment" | "courier" | "code" | "link";
// Patterns run on normalised text: lower case, no accents (so "й" is "и" and "ё" is "е")
const P: Record<Exclude<Risk, "link">, RegExp[]> = {
  payment: [
    /\bbizum\b/, /\b[a-z]{2}\d{2}(?:[ -]?[a-z0-9]{4}){3,7}/, /\b(western union|moneygram|paypal|revolut|bitcoin|usdt|cripto\w*|crypto\w*|paysafecard|tarjetas? regalo|gift cards?)\b/,
    /\btransferencia (bancaria|inmediata|internacional)|\b(haz|hazme|hacer|hago|haga|hacerme|hacerte|envi\w+|mand\w+|pag\w+ (por|con|mediante)) (una |la )?transferencia\b(?! (?:del? (?:coche|vehiculo|moto|titular|nombre)|en (?:la )?(?:dgt|gestoria|trafico)|a mi nombre|a tu nombre))/,
    /\b(pag\w+|envi\w+|mand\w+|dej\w+|dame|ingres\w+|adelant\w+|abon\w+) (me |una |un |la |el |algo de |alguna )*(senal|anticipo|deposito(?! (?:lleno|de ))|reserva|adelanto|fianza)\b/, /\bpag\w+ por adelantado|\bpago anticipado/,
    /\b(bank|wire|money|instant) transfer\b|\b(send|pay|leave|wire)\b[^.!?\n]{0,25}\b(deposit|in advance|upfront|the money|reservation fee)\b|\badvance payment\b/,
    /предоплат|задат(о?к)|аванс|биткоин|криптовалют|(банковск\S* |денежн\S* )перевод|перевед\S* (мне |на |деньги|сумму|аванс)|перевести (деньги|на )|на карту|вестерн юнион/,
  ],
  courier: [
    /\b(transportista|mensajer(o|ia)|empresa de (transporte|envios)|agencia de transporte|courier|shipping (company|agent)|seur|dhl|fedex|mrw|nacex|escrow)\b/, /\b(estoy|vivo|trabajo) (en el extranjero|fuera de espana|en un barco|en una plataforma)|\b(i am|i'm|im) (abroad|overseas|offshore)\b/,
    /курьер|служб\S* доставк|транспортн\S* компани|я за границе|нахожусь за границ/,
  ],
  code: [
    /\bcodigo (de |que |del )?(verificacion|confirmacion|seguridad|sms|te (ha |va a )?lleg\w+|recib\w+|te envi\w+)|\bcodigo por sms\b|\bpin de la tarjeta\b|\bcvv\b/,
    /\b(verification|confirmation|security|sms|one.time) code\b|\bcode (you (got|received|get)|i sent|we sent)\b|\bcard pin\b/, /код[а-я]* (подтвержден|проверк|из смс|из sms|безопасност|котор)|смс.?код|пин.?код/,
  ],
};
const OUT = /\b(whats ?app|wasap|wassap|telegram|signal app)\b|\bwa\.me\b|\bt\.me\b|ватсап|вотсап|вацап|телеграм/;
// Bare short endings (.es, .me, .co) count only with a path: people forget the space after a full stop
const URLS = /(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:(?:com|net|org|info|online|site|shop|xyz|click|link|store)(?![a-z0-9@-])(?:\/[^\s]*)?|[a-z]{2,6}\/[^\s]+)/g;
const own = new URL(BRAND.url).host.replace(/^www\./, "");
const isOwn = (u: string) => { try { return new URL(/^https?:/.test(u) ? u : `https://${u}`).host.replace(/^www\./, "") === own; } catch { return false; } };

export function scamRisks(text: string): Risk[] {
  const s = normalize(text), out: Risk[] = [];
  for (const k of ["payment", "courier", "code"] as const) if (P[k].some((r) => r.test(s))) out.push(k);
  if (OUT.test(s) || (s.match(URLS) ?? []).some((u) => !isOwn(u))) out.push("link");
  return out;
}
