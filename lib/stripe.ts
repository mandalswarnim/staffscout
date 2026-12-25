import Stripe from "stripe";
import { db } from "./db.ts";
import { appUrl, keepsTrial, subscriptionsOpen } from "./billing.ts";
import { PLANS, seatsOf } from "./plans.ts";
import { syncSeats } from "./seats.ts";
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

/** Exactly the plan on the site: £29, every month, in pounds, still active. */
export const isPlanPrice = (p: Pick<Stripe.Price, "active" | "currency" | "unit_amount" | "recurring">) =>
  p.active && p.currency === "gbp" && p.unit_amount === PLANS.starter.price * 100 &&
  p.recurring?.interval === "month" && p.recurring.interval_count === 1 && p.recurring.usage_type === "licensed";

// Subscribing keeps whatever is left of the free trial: Stripe only charges when it ends.
// (Stripe needs a trial end at least 48 hours away; closer than that, billing starts now.)
export async function checkoutUrl(org: Org, email?: string): Promise<string | null> {
  if (!subscriptionsOpen()) throw new NotForSale("New subscriptions are paused");
  // Never the earlier £49 price (STRIPE_PRICE_ID), and never an amount the site doesn't show.
  const price = process.env.STRIPE_PRICE_STARTER!;
  if (!isPlanPrice(await stripe().prices.retrieve(price))) {
    throw new NotForSale(`STRIPE_PRICE_STARTER is not an active £${PLANS.starter.price} monthly price`);
  }
  const customer = await customerFor(org, email);
  const sessions = stripe().checkout.sessions;
  // Stripe lists newest first. Snapshot the predecessor before checking subscriptions:
  // a concurrent checkout can then only complete or share the same creation key.
  let previous: Stripe.Checkout.Session | undefined;
  for await (const item of sessions.list({ customer, limit: 20 })) {
    if (item.mode === "subscription" && item.client_reference_id === org.id) {
      previous = item;
      break;
    }
  }
  if (await alreadySubscribed({ ...org, stripeCustomerId: customer })) return null;
  if (previous?.status === "open" && previous.metadata?.price !== price) {
    // Started at another price: close it, so nobody pays an amount the site no longer shows.
    previous = await sessions.expire(previous.id);
  }
  if (previous?.status === "open") {
    if (!previous.url || previous.expires_at <= Date.now() / 1000) throw new NotReady("Checkout expiry pending");
    return previous.url;
  }
  if (previous && previous.status !== "expired") {
    // A completed checkout may precede subscription list visibility. Only replace
    // it once Stripe confirms its subscription has ended.
    const ref = previous.subscription;
    if (previous.status !== "complete" || !ref) throw new NotReady("Checkout settlement pending");
    const sub = await stripe().subscriptions.retrieve(typeof ref === "string" ? ref : ref.id);
    if (currentSubscription([sub])) {
      await syncSubscription(sub);
      return null;
    }
  }
  const trialEnd = Math.floor(Date.parse(org.trialEndsAt) / 1000);
  const keepTrial = keepsTrial(org);
  const session = await sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: org.id,
    metadata: { price },
    line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: { org_id: org.id }, ...(keepTrial ? { trial_end: trialEnd } : {}) },
    allow_promotion_codes: true,
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    customer_update: { address: "auto", name: "auto" },
    ...(process.env.STRIPE_AUTOMATIC_TAX === "true" ? { automatic_tax: { enabled: true } } : {}),
    success_url: `${appUrl()}/settings?billing=success`,
    cancel_url: `${appUrl()}/settings?billing=cancelled`,
  }, { idempotencyKey: `checkout-${org.id}-${previous?.id ?? "first"}` });
  if (!session.url || session.status !== "open" || session.expires_at <= Date.now() / 1000) {
    throw new NotReady("Checkout unavailable");
  }
  return session.url;
}

// Statuses of a subscription the agency already has, so a second Checkout would charge it twice.
const CURRENT = ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"];
export const currentSubscription = (subs: Pick<Stripe.Subscription, "status">[]) => subs.find((s) => CURRENT.includes(s.status));

/**
 * Whether the agency already has a subscription in Stripe (from another tab, or a webhook that
 * hasn't arrived yet). If so it is copied onto the agency, and the caller sends them to the portal.
 */
export async function alreadySubscribed(org: Org): Promise<boolean> {
  if (!org.stripeCustomerId) return false;
  const subs = await stripe().subscriptions.list({ customer: org.stripeCustomerId, status: "all", limit: 20 });
  const sub = currentSubscription(subs.data) as Stripe.Subscription | undefined;
  if (sub) await syncSubscription(sub);
  return !!sub;
}

// STRIPE_PORTAL_CONFIGURATION is the portal configuration (bpc_...) allowing card updates, invoice
// history, billing details and cancel-at-period-end. Without it the account's default is used.
export async function portalUrl(org: Org): Promise<string> {
  const s = await stripe().billingPortal.sessions.create({
    customer: org.stripeCustomerId!,
    return_url: `${appUrl()}/settings`,
    ...(process.env.STRIPE_PORTAL_CONFIGURATION ? { configuration: process.env.STRIPE_PORTAL_CONFIGURATION } : {}),
  });
  return s.url;
}

export class NotReady extends Error {}
export class NotForSale extends Error {}

// Copies a subscription's state onto its agency. Always pass a subscription just retrieved from
// Stripe, never an event payload, so a late or duplicate event cannot write stale state.
// Throws when the agency can't be found or the subscription belongs to another customer, so the
// webhook returns an error and Stripe retries. Recent Stripe API versions keep the period end on
// the subscription item, older ones on the subscription.
export async function syncSubscription(sub: Stripe.Subscription): Promise<void> {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const org = sub.metadata?.org_id ? await db().getOrg(sub.metadata.org_id) : await db().orgByCustomer(customerId);
  if (!org) throw new NotReady(`no agency for customer ${customerId}`);
  if (org.stripeCustomerId && org.stripeCustomerId !== customerId) {
    throw new Error(`subscription ${sub.id} is for ${customerId}, but agency ${org.id} has ${org.stripeCustomerId}`);
  }
  // A late event about a subscription they have since replaced must not undo the current one.
  if (org.stripeSubscriptionId && org.stripeSubscriptionId !== sub.id && !currentSubscription([sub])) return;
  const legacy = sub as unknown as { current_period_start?: number; current_period_end?: number };
  const start = sub.items?.data?.[0]?.current_period_start ?? legacy.current_period_start;
  const end = sub.items?.data?.[0]?.current_period_end ?? legacy.current_period_end;
  const priceId = sub.items?.data?.[0]?.price?.id;
  await db().setBilling(org.id, {
    customerId,
    subscriptionId: sub.id,
    status: sub.status,
    ...(priceId ? { priceId } : {}),
    periodStart: start ? new Date(start * 1000).toISOString() : null,
    periodEnd: end ? new Date(end * 1000).toISOString() : null,
  });
  const seats = seatsOf({ subStatus: sub.status, priceId: priceId ?? org.priceId });
  if (seats !== seatsOf(org) || org.stripeSubscriptionId !== sub.id) {
    // Billing is already saved, so a Clerk hiccup must not fail it; the nightly check tries again.
    await syncSeats(org.id, seats).catch((e) => console.error("seats not updated", org.id, (e as Error).message));
  }
}

/** Nightly: every subscribed agency against Stripe, in case a webhook was lost. */
export async function reconcile(budgetMs = 30_000): Promise<{ checked: number; failed: number }> {
  const until = Date.now() + budgetMs;
  let checked = 0;
  let failed = 0;
  if (!process.env.STRIPE_SECRET_KEY) return { checked, failed };
  for (const org of await db().subscribedOrgs()) {
    if (Date.now() > until) break;
    try {
      if (org.stripeSubscriptionId) await syncSubscription(await stripe().subscriptions.retrieve(org.stripeSubscriptionId));
      else if (!(await alreadySubscribed(org))) continue; // opened checkout and never paid
      await syncSeats(org.id, seatsOf((await db().getOrg(org.id)) ?? org));
      checked++;
    } catch (e) {
      failed++;
      console.error("billing check failed", org.id, (e as Error).message);
    }
  }
  return { checked, failed };
}

// The subscription an invoice belongs to (newer API versions keep it under parent).
export function invoiceSubscriptionId(inv: Stripe.Invoice): string | null {
  const viaParent = inv.parent?.subscription_details?.subscription;
  const legacy = (inv as unknown as { subscription?: string | { id: string } | null }).subscription;
  const ref = viaParent ?? legacy;
  return ref ? (typeof ref === "string" ? ref : ref.id) : null;
}
