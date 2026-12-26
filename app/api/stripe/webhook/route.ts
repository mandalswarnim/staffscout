import type Stripe from "stripe";
import { db } from "@/lib/db.ts";
import { invoiceSubscriptionId, stripe, syncSubscription } from "@/lib/stripe.ts";
export const dynamic = "force-dynamic";

// Stripe is the source of truth for billing; this keeps orgs.sub_status in step with it.
// Events: checkout.session.completed, customer.subscription.created, customer.subscription.updated,
// customer.subscription.deleted, subscription_schedule.created, subscription_schedule.updated,
// subscription_schedule.released, subscription_schedule.canceled, invoice.paid, invoice.payment_failed. Every handler re-reads the
// subscription from Stripe and stores that, so events may arrive late, twice or out of order.
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const sig = req.headers.get("stripe-signature");
  if (!secret || !sig) return Response.json({ ok: false }, { status: 400 });
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await req.text(), sig, secret);
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const store = db();
  if (!(await store.firstTime(`stripe:${event.id}`))) return Response.json({ ok: true, duplicate: true });
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object;
        if (s.mode === "subscription" && s.subscription) {
          const id = typeof s.subscription === "string" ? s.subscription : s.subscription.id;
          await syncSubscription(await stripe().subscriptions.retrieve(id));
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        // Re-read so events arriving out of order still leave the latest state.
        await syncSubscription(await stripe().subscriptions.retrieve(event.data.object.id));
        break;
      case "subscription_schedule.created":
      case "subscription_schedule.updated":
      case "subscription_schedule.released":
      case "subscription_schedule.canceled": {
        // A move to a cheaper plan was booked, or undone.
        const s = event.data.object;
        const ref = s.subscription ?? s.released_subscription;
        if (ref) await syncSubscription(await stripe().subscriptions.retrieve(typeof ref === "string" ? ref : ref.id));
        break;
      }
      case "invoice.paid":
      case "invoice.payment_failed": {
        // Renewals and failed payments: refresh the subscription so status and period end are current.
        // Stripe's own emails ask the customer to update their card (Billing > Revenue recovery).
        const id = invoiceSubscriptionId(event.data.object);
        if (id) await syncSubscription(await stripe().subscriptions.retrieve(id));
        if (event.type === "invoice.payment_failed") console.warn("stripe: payment failed for customer", event.data.object.customer);
        break;
      }
    }
  } catch (e) {
    // Let Stripe retry: forget the event so the retry is handled.
    await store.forget(`stripe:${event.id}`);
    console.error("stripe webhook failed", event.type, (e as Error).message);
    return Response.json({ ok: false }, { status: 500 });
  }
  return Response.json({ ok: true });
}
