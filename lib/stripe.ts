import Stripe from "stripe";
import { db } from "./db.ts";
import { appUrl } from "./billing.ts";
import type { Org } from "./types.ts";

let client: Stripe | undefined;
export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set.");
  return (client ??= new Stripe(key));
}

// One Stripe customer per agency, tagged with the Clerk organization id.
async function customerFor(org: Org, email?: string): Promise<string> {
  if (org.stripeCustomerId) return org.stripeCustomerId;
  const c = await stripe().customers.create(
    { name: org.name || undefined, email, metadata: { org_id: org.id } },
    { idempotencyKey: `customer-${org.id}` },
  );
  await db().setBilling(org.id, { customerId: c.id });
  return c.id;
}

// Subscribing keeps whatever is left of the free trial: Stripe only charges when it ends.
// (Stripe needs a trial end at least 48 hours away; closer than that, billing starts now.)
export async function checkoutUrl(org: Org, email?: string): Promise<string> {
  const price = process.env.STRIPE_PRICE_ID;
  if (!price) throw new Error("STRIPE_PRICE_ID is not set.");
  const trialEnd = Math.floor(Date.parse(org.trialEndsAt) / 1000);
  const keepTrial = trialEnd - Date.now() / 1000 > 48 * 3600;
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer: await customerFor(org, email),
    client_reference_id: org.id,
    line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: { org_id: org.id }, ...(keepTrial ? { trial_end: trialEnd } : {}) },
    allow_promotion_codes: true,
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    customer_update: { address: "auto", name: "auto" },
    ...(process.env.STRIPE_AUTOMATIC_TAX === "true" ? { automatic_tax: { enabled: true } } : {}),
    success_url: `${appUrl()}/settings?billing=success`,
    cancel_url: `${appUrl()}/settings?billing=cancelled`,
  });
  return session.url!;
}

export async function portalUrl(org: Org): Promise<string> {
  const s = await stripe().billingPortal.sessions.create({
    customer: org.stripeCustomerId!,
    return_url: `${appUrl()}/settings`,
  });
  return s.url;
}

// Copies a subscription's state onto its agency. Recent Stripe API versions keep the period end on
// the subscription item, older ones on the subscription.
export async function syncSubscription(sub: Stripe.Subscription): Promise<void> {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const orgId = sub.metadata?.org_id || (await db().orgByCustomer(customerId))?.id;
  if (!orgId) return console.warn("stripe: no agency for customer", customerId);
  const end = sub.items?.data?.[0]?.current_period_end ?? (sub as unknown as { current_period_end?: number }).current_period_end;
  await db().setBilling(orgId, {
    customerId,
    subscriptionId: sub.id,
    status: sub.status,
    periodEnd: end ? new Date(end * 1000).toISOString() : null,
  });
}
