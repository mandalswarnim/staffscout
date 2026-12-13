import type { Org } from "./types.ts";

// Who may use StaffScout right now. One rule, used by the dashboard, the web chat and iMessage.
export type Access =
  | { ok: true; state: "active" }
  | { ok: true; state: "trial"; daysLeft: number }
  | { ok: true; state: "grace"; daysLeft: number }
  | { ok: false; state: "blocked" };

export const GRACE_DAYS = 7;
const DAY = 86_400_000;

export function access(org: Org, now = Date.now()): Access {
  const status = org.subStatus;
  if (status === "active" || status === "trialing") return { ok: true, state: "active" };
  // A failed renewal keeps working for a week while Stripe retries the card.
  if ((status === "past_due" || status === "unpaid") && org.periodEnd) {
    const until = Date.parse(org.periodEnd) + GRACE_DAYS * DAY;
    if (until > now) return { ok: true, state: "grace", daysLeft: Math.ceil((until - now) / DAY) };
  }
  const trialEnd = Date.parse(org.trialEndsAt);
  if (trialEnd > now) return { ok: true, state: "trial", daysLeft: Math.ceil((trialEnd - now) / DAY) };
  return { ok: false, state: "blocked" };
}

export const appUrl = () => (process.env.APP_URL || "https://staffscout.vercel.app").replace(/\/$/, "");

export function blockedMessage(org: Org): string {
  const why = org.subStatus ? "Your StaffScout subscription isn't active" : "Your free trial has ended";
  return `${why}. Subscribe or update your card at ${appUrl()}/settings and I'll pick up right where you left off.`;
}
