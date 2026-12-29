import type { Org } from "./types.ts";

// Who may use StaffScout right now. One rule, used by the dashboard and the chat.
export type Access =
  | { ok: true; state: "active" }
  | { ok: true; state: "trial"; daysLeft: number }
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
  const trialEnd = Date.parse(org.trialEndsAt);
  if (trialEnd > now) return { ok: true, state: "trial", daysLeft: Math.ceil((trialEnd - now) / DAY) };
  return { ok: false, state: "blocked", ...(needsCard(org) ? { needsCard: true } : {}) };
}

/** Whether the agency has a subscription (paid, or carded and trialling in Stripe, or in its grace week). */
export const paying = (org: Pick<Org, "subStatus">) => ["active", "trialing", "past_due", "unpaid"].includes(org.subStatus ?? "");

/** Joined, but hasn't added the card that starts the free trial. */
export const needsCard = (org: Pick<Org, "cardFirst" | "subStatus">) => !!org.cardFirst && !org.subStatus;

/** Subscribing now charges only when the trial ends. Stripe needs at least 48 hours' notice for that. */
export const keepsTrial = (org: Pick<Org, "trialEndsAt">, now = Date.now()) => Date.parse(org.trialEndsAt) - now > 48 * 3600_000 + 60_000;

/**
 * New subscriptions and plan changes need SUBSCRIPTIONS_OPEN=true and the £29 price. Trials and existing
 * subscriptions carry on. BILLING_TEST_ORGS (org_... ids) opens it early for our own agencies only.
 */
export const subscriptionsOpen = (org?: { id?: string }) =>
  !!process.env.STRIPE_PRICE_STARTER &&
  (process.env.SUBSCRIPTIONS_OPEN === "true" ||
    (!!org?.id && (process.env.BILLING_TEST_ORGS ?? "").split(",").some((id) => id.trim() === org.id)));

export const appUrl = () => (process.env.APP_URL || "https://staffscout.vercel.app").replace(/\/$/, "");

export function blockedMessage(org: Org): string {
  const start = needsCard(org);
  const why = start ? "Your free trial hasn't started yet" : org.subStatus ? "Your StaffScout subscription isn't active at the moment" : "Your free trial has ended";
  if (!paying(org) && !subscriptionsOpen(org)) {
    return `${why}, so I can't search or write for now. New subscriptions are paused at the moment. Your venues and progress are kept.`;
  }
  if (start) return `${why}, so I can't search or write for now. Add a card at ${appUrl()}/settings/billing to start it. Nothing is charged until the trial ends.`;
  return `${why}, so I can't search or write for now. Subscribe or update your card at ${appUrl()}/settings/billing and I'll pick up right where we left off.`;
}
