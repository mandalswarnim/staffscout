import type { Org } from "./types.ts";

// Who may use StaffScout right now. One rule, used by every page and route that shows or does anything.
// It always takes a card: no setting, date or free trial of ours opens it, only a subscription in Stripe
// (which is "trialing" during the free trial). The public demo never comes through here.
export type Access =
  | { ok: true; state: "active" }
  | { ok: true; state: "grace"; daysLeft: number }
  | { ok: false; state: "blocked"; needsCard?: true };

export const GRACE_DAYS = 7;
const DAY = 86_400_000;

export function access(org: Org, now = Date.now()): Access {
  const status = org.subStatus;
  if (status === "active" || status === "trialing") return { ok: true, state: "active" };
  // A failed renewal keeps working for a week while Stripe retries the card. The week counts from
  // the start of the period that failed to renew: by then Stripe has already moved the period end a
  // month ahead. (Rows synced before period_start existed fall back to the period end.)
  const since = org.periodStart ?? org.periodEnd;
  if ((status === "past_due" || status === "unpaid") && since) {
    const until = Date.parse(since) + GRACE_DAYS * DAY;
    if (until > now) return { ok: true, state: "grace", daysLeft: Math.ceil((until - now) / DAY) };
  }
  return { ok: false, state: "blocked", ...(needsCard(org, now) ? { needsCard: true } : {}) };
}

/** Whether the agency has a subscription (paid, or carded and trialling in Stripe, or in its grace week). */
export const paying = (org: Pick<Org, "subStatus">) => ["active", "trialing", "past_due", "unpaid"].includes(org.subStatus ?? "");

/** Has free days to come, but hasn't added the card they need: a new agency, or one whose trial began without a card. */
export const needsCard = (org: Pick<Org, "cardFirst" | "subStatus" | "trialEndsAt">, now = Date.now()) =>
  !org.subStatus && (!!org.cardFirst || Date.parse(org.trialEndsAt) > now);

/** Subscribing now charges only when the trial ends. Stripe needs at least 48 hours' notice for that. */
export const keepsTrial = (org: Pick<Org, "trialEndsAt">, now = Date.now()) => Date.parse(org.trialEndsAt) - now > 48 * 3600_000 + 60_000;

/**
 * New subscriptions and plan changes need SUBSCRIPTIONS_OPEN=true and the £29 price. Existing subscriptions
 * carry on. While it is closed nobody new gets in: access() needs a card either way. BILLING_TEST_ORGS (org_... ids) opens it early for our own agencies only.
 */
export const subscriptionsOpen = (org?: { id?: string }) =>
  !!process.env.STRIPE_PRICE_STARTER &&
  (process.env.SUBSCRIPTIONS_OPEN === "true" ||
    (!!org?.id && (process.env.BILLING_TEST_ORGS ?? "").split(",").some((id) => id.trim() === org.id)));

export const appUrl = () => (process.env.APP_URL || "https://staffscout.vercel.app").replace(/\/$/, "");

export function blockedMessage(org: Org): string {
  const start = needsCard(org);
  const why = start ? "Your free trial needs a card first" : org.subStatus ? "Your StaffScout subscription isn't active at the moment" : "Your free trial has ended";
  if (!paying(org) && !subscriptionsOpen(org)) {
    return `${why}, so I can't search or write for now. We’re letting in a few agencies at a time, so you can’t add a card just yet. Anything you’ve saved is kept.`;
  }
  if (start) return `${why}, so I can't search or write for now. Add a card at ${appUrl()}/settings/billing to get started.`;
  return `${why}, so I can't search or write for now. Subscribe or update your card at ${appUrl()}/settings/billing and I'll pick up right where we left off.`;
}
