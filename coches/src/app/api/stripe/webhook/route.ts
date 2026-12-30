import type Stripe from "stripe";
import { handleStripeEvent, stripe } from "@/lib/payments";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET, sig = req.headers.get("stripe-signature");
  if (!secret || !process.env.STRIPE_SECRET_KEY) return new Response("Not found", { status: 404 });
  let event: Stripe.Event;
  try { event = await stripe().webhooks.constructEventAsync(await req.text(), sig ?? "", secret); } catch { return new Response("Bad signature", { status: 400 }); }
  try { return Response.json({ received: true, result: await handleStripeEvent(event) }); }
  catch (e) { console.error("stripe event failed", event.id, e); return new Response("Error", { status: 500 }); } // Stripe retries
}
