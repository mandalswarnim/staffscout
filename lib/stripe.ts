import Stripe from "stripe";
import { db } from "./db.ts";
import { appUrl, keepsTrial, needsCard, subscriptionsOpen } from "./billing.ts";
import { inviteSeats, PLANS, planOfPrice, priceOf, sells, TRIAL_DAYS, type Plan } from "./plans.ts";
import { hashUser } from "./privacy.ts";
import { headcount, syncSeats } from "./seats.ts";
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

/** Exactly the plan on the site: £29 (or £49 for Team), every month, in pounds, still active. */
export const isPlanPrice = (p: Pick<Stripe.Price, "active" | "currency" | "unit_amount" | "recurring">, plan: Plan = "starter") =>
  p.active && p.currency === "gbp" && p.unit_amount === PLANS[plan].price * 100 &&
  p.recurring?.interval === "month" && p.recurring.interval_count === 1 && p.recurring.usage_type === "licensed";

/** The Stripe price to sell a plan at. Never an amount the site doesn't show. */
async function sellable(plan: Plan): Promise<string> {
  const price = priceOf(plan);
  if (!sells(plan)) throw new NotForSale(`${plan} is not on sale`);
  if (!price || !isPlanPrice(await stripe().prices.retrieve(price), plan)) {
    throw new NotForSale(`the ${plan} price is not an active £${PLANS[plan].price} monthly price`);
  }
  return price;
}

/** Nobody is removed from an agency, so it has to fit a smaller plan before moving to it. */
async function mustFit(org: Org, plan: Plan): Promise<void> {
  const people = await headcount(org.id);
  if (people !== null && people > PLANS[plan].seats) throw new TooManyPeople(`${people} people, ${plan} covers ${PLANS[plan].seats}`);
}

// Subscribing keeps whatever is left of the free trial: Stripe only charges when it ends.
// (Stripe needs a trial end at least 48 hours away; closer than that, billing starts now.)
// An agency that has to add a card first starts its whole trial here, once per person and per card:
// Stripe checks the card, takes nothing, and charges when the trial ends unless they cancel.
export async function checkoutUrl(org: Org, email?: string, plan: Plan = "starter", userId?: string): Promise<string | null> {
  if (!subscriptionsOpen(org)) throw new NotForSale("New subscriptions are paused");
  const price = await sellable(plan);
  await mustFit(org, plan); // an agency that left Team with five people can't come back on Starter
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
    // Started for the other plan, or at an earlier price: close it, so only the plan just chosen can be paid.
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
  const who = !keepTrial && needsCard(org) && userId ? hashUser(userId) : null;
  const newTrial = !!who && !(await db().hadTrial(org.id, who));
  const session = await sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: org.id,
    metadata: { price },
    line_items: [{ price, quantity: 1 }],
    subscription_data: {
      metadata: { org_id: org.id, ...(newTrial ? { trial_by: who } : {}) },
      ...(keepTrial ? { trial_end: trialEnd } : newTrial ? { trial_period_days: TRIAL_DAYS } : {}),
      // If the card has been taken off by the end of the trial, it just ends: no unpaid invoice, no grace week.
      ...(keepTrial || newTrial ? { trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } } } : {}),
    },
    // Nobody gets in without a way to pay, whatever the trial or discount.
    payment_method_collection: "always",
    // Only a card can be recognised if it is used for another trial.
    ...(newTrial ? { allowed_payment_method_types: ["card" as const] } : {}),
    allow_promotion_codes: true,
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    customer_update: { address: "auto", name: "auto" },
    ...(process.env.STRIPE_AUTOMATIC_TAX === "true" ? { automatic_tax: { enabled: true } } : {}),
    success_url: `${appUrl()}/settings/billing/return?billing=success`,
    cancel_url: `${appUrl()}/settings/billing?billing=cancelled`,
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
// It must not offer plan changes: those go through changePlan, which checks them first.
// Cancelling and changing the card open at that step, and work whether or not subscriptions are open.
export type PortalStep = "cancel" | "card";
export async function portalUrl(org: Org, step?: PortalStep): Promise<string> {
  const base = {
    customer: org.stripeCustomerId!,
    return_url: BACK(),
    ...(process.env.STRIPE_PORTAL_CONFIGURATION ? { configuration: process.env.STRIPE_PORTAL_CONFIGURATION } : {}),
  };
  let flow: Stripe.BillingPortal.SessionCreateParams.FlowData | undefined;
  if (step === "card") flow = { type: "payment_method_update", after_completion: DONE() };
  if (step === "cancel" && org.stripeSubscriptionId) {
    const sub = await stripe().subscriptions.retrieve(org.stripeSubscriptionId);
    // Already cancelled: Stripe's own page is where they can undo it.
    if (currentSubscription([sub]) && !endOf(sub)) {
      flow = { type: "subscription_cancel", subscription_cancel: { subscription: sub.id }, after_completion: DONE() };
    }
  }
  return (await stripe().billingPortal.sessions.create({ ...base, ...(flow ? { flow_data: flow } : {}) })).url;
}
const BACK = () => `${appUrl()}/settings/billing`;
const DONE = () => ({ type: "redirect" as const, redirect: { return_url: `${appUrl()}/settings/billing/return?billing=updated` } });

/**
 * Moves a subscriber to the other plan. Stripe shows the amount and asks them to confirm: a dearer
 * plan starts at once, a cheaper one at the end of the period (set in STRIPE_PORTAL_SWITCH_CONFIGURATION,
 * made by `npm run stripe:portal`). Choosing the plan they are already on undoes a booked move.
 * Returns the page to send them to, or null when there was nothing to confirm.
 */
export async function changePlan(org: Org, to: Plan): Promise<string | null> {
  if (!org.stripeCustomerId || !org.stripeSubscriptionId) throw new CannotChange("no subscription");
  const sub = await stripe().subscriptions.retrieve(org.stripeSubscriptionId);
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  if (customer !== org.stripeCustomerId) throw new Error(`subscription ${sub.id} is not agency ${org.id}'s`);
  const [item, extra] = sub.items.data;
  const from = item && planOfPrice(item.price.id);
  // A failed payment or a cancellation is settled first; a price we don't know is never changed.
  if (!["active", "trialing"].includes(sub.status) || endOf(sub) || !from || extra) throw new CannotChange(`${sub.status} subscription`);
  if (from === to) {
    // Not a sale, so allowed while subscriptions are closed.
    if (sub.schedule) await stripe().subscriptionSchedules.release(idOf(sub.schedule));
    await syncSubscription(await stripe().subscriptions.retrieve(sub.id));
    return null;
  }
  if (!subscriptionsOpen(org)) throw new NotForSale("Plan changes are paused");
  const configuration = process.env.STRIPE_PORTAL_SWITCH_CONFIGURATION;
  if (!configuration) throw new NotForSale("STRIPE_PORTAL_SWITCH_CONFIGURATION is not set");
  if (sub.schedule) throw new CannotChange("a change is already booked");
  const price = await sellable(to);
  await mustFit(org, to);
  const s = await stripe().billingPortal.sessions.create({
    customer,
    configuration,
    return_url: BACK(),
    flow_data: {
      type: "subscription_update_confirm",
      subscription_update_confirm: { subscription: sub.id, items: [{ id: item.id, price, quantity: 1 }] },
      after_completion: DONE(),
    },
  });
  return s.url;
}

const idOf = (ref: string | { id: string }) => (typeof ref === "string" ? ref : ref.id);
const isoOf = (seconds: number) => new Date(seconds * 1000).toISOString();
const periodEndOf = (sub: Stripe.Subscription) =>
  sub.items?.data?.[0]?.current_period_end ?? (sub as unknown as { current_period_end?: number }).current_period_end;
/** When a cancelled subscription stops (Stripe records it either way), or null if it carries on. */
function endOf(sub: Stripe.Subscription): string | null {
  if (!currentSubscription([sub])) return null;
  const at = sub.cancel_at ?? (sub.cancel_at_period_end ? periodEndOf(sub) : null);
  return at ? isoOf(at) : null;
}
/** The price a booked change moves to, null when none is, or undefined (left as it was) if Stripe won't say. */
async function nextPriceOf(sub: Stripe.Subscription): Promise<string | null | undefined> {
  if (!sub.schedule || !currentSubscription([sub])) return null;
  try {
    const plan = await stripe().subscriptionSchedules.retrieve(idOf(sub.schedule));
    const now = plan.current_phase;
    const price = now && plan.phases.find((p) => p.start_date >= now.end_date)?.items[0]?.price;
    return price ? idOf(price) : null;
  } catch (e) {
    // Never lose a payment or a cancellation over this.
    console.error("booked plan change not read", sub.id, (e as Error).message);
    return undefined;
  }
}

export class NotReady extends Error {}
export class NotForSale extends Error {}
/** More people in the agency than the plan covers. */
export class TooManyPeople extends Error {}
/** Something else has to be settled first: a failed payment, a cancellation or a change already booked. */
export class CannotChange extends Error {}

/** A code for the card behind a subscription: the same card gives the same code in every agency. */
async function cardOf(sub: Stripe.Subscription): Promise<string | null> {
  const ref = sub.default_payment_method;
  if (!ref) return null;
  const method = typeof ref === "string" ? await stripe().paymentMethods.retrieve(ref) : ref;
  return method.card?.fingerprint ? "card_" + hashUser(method.card.fingerprint) : null;
}

/**
 * One free trial per person and per card. Checked once, when a trial that started at checkout first
 * arrives: a repeat is cancelled before anything is charged, and they can still pay for a plan.
 * If Stripe won't say which card it is, the trial goes ahead: better that than locking out a customer.
 */
async function trialAllowed(org: Org, sub: Stripe.Subscription): Promise<boolean> {
  const who = sub.metadata?.trial_by;
  if (!who || sub.status !== "trialing") return true;
  const card = await cardOf(sub).catch((e) => { console.error("trial card not checked", org.id, (e as Error).message); return null; });
  if (org.stripeSubscriptionId === sub.id && org.subStatus === "trialing") {
    // Already running, so it is never stopped. Note its card, in case Stripe couldn't say which it was before.
    if (card) await db().claimTrial(org.id, card);
    return true;
  }
  if (!(await db().claimTrial(org.id, who))) return false;
  return !card || (await db().claimTrial(org.id, card));
}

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
  if (!(await trialAllowed(org, sub))) {
    await db().setBilling(org.id, { trialRefused: true }); // first, so the page can say why even if we stop here
    // Another copy of this event may have cancelled it already: then Stripe's answer is what counts.
    sub = await stripe().subscriptions.cancel(sub.id).catch(() => stripe().subscriptions.retrieve(sub.id));
    if (currentSubscription([sub])) throw new Error(`repeat trial ${sub.id} not cancelled`); // Stripe retries
  }
  const legacy = sub as unknown as { current_period_start?: number };
  const start = sub.items?.data?.[0]?.current_period_start ?? legacy.current_period_start;
  const end = periodEndOf(sub);
  // Stripe opens a new month even when the last one was never paid. The grace week counts from the first
  // failure, so it must not start again with each one.
  const failing = (s?: string | null) => s === "past_due" || s === "unpaid";
  const stillFailing = org.stripeSubscriptionId === sub.id && failing(org.subStatus) && failing(sub.status) && org.periodStart;
  const priceId = sub.items?.data?.[0]?.price?.id;
  const nextPriceId = await nextPriceOf(sub);
  await db().setBilling(org.id, {
    customerId,
    subscriptionId: sub.id,
    status: sub.status,
    ...(priceId ? { priceId } : {}),
    periodStart: stillFailing || (start ? isoOf(start) : null),
    periodEnd: end ? isoOf(end) : null,
    endsAt: endOf(sub),
    ...(nextPriceId !== undefined ? { nextPriceId } : {}),
  });
  const seats = inviteSeats({
    subStatus: sub.status,
    priceId: priceId ?? org.priceId,
    nextPriceId: nextPriceId === undefined ? org.nextPriceId : (nextPriceId ?? undefined),
  });
  if (seats !== inviteSeats(org) || org.stripeSubscriptionId !== sub.id) {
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
      await syncSeats(org.id, inviteSeats((await db().getOrg(org.id)) ?? org));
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
