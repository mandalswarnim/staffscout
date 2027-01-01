import type { Org } from "./types.ts";
import { paying } from "./billing.ts";

// What each plan costs and includes. The one place to change a price, a trial or a number of people.
// Both are sold once subscriptions are open (lib/billing.ts). Agencies that subscribed before Starter
// existed are on Team, and keep their price and their people.
export const PLANS = {
  starter: { price: 29, seats: 1 },
  team: { price: 49, seats: 5 },
} as const;
export type Plan = keyof typeof PLANS;
export const TRIAL_DAYS = 14; // keep in step with the default in db/schema.sql

const ids = (v = "") => v.split(",").map((s) => s.trim()).filter(Boolean);
const PRICE_ENV = { starter: "STRIPE_PRICE_STARTER", team: "STRIPE_PRICE_ID" } as const;
/** The price a plan is sold at: the first in its setting. Any others are earlier prices for the same plan. */
export const priceOf = (plan: Plan): string | null => ids(process.env[PRICE_ENV[plan]])[0] ?? null;
/**
 * Whether a plan is offered. Team waits for STRIPE_PORTAL_SWITCH_CONFIGURATION: until then nobody could
 * move between the two, because Stripe can't switch between prices of one product.
 */
export const sells = (plan: Plan) => !!priceOf(plan) && (plan === "starter" || !!process.env.STRIPE_PORTAL_SWITCH_CONFIGURATION);
export const isPlan = (v: unknown): v is Plan => typeof v === "string" && Object.hasOwn(PLANS, v);

export function planOfPrice(priceId: string): Plan | null {
  if (ids(process.env.STRIPE_PRICE_STARTER).includes(priceId)) return "starter";
  if (ids(process.env.STRIPE_PRICE_ID).includes(priceId)) return "team";
  return null;
}

export function planOf(org: Pick<Org, "subStatus" | "priceId">): Plan {
  if (!paying(org)) return "starter";
  // Subscribed before prices were stored: they are on the earlier plan, so never take people away.
  if (!org.priceId) return "team";
  return planOfPrice(org.priceId) ?? "starter";
}
export const seatsOf = (org: Pick<Org, "subStatus" | "priceId">) => PLANS[planOf(org)].seats;

/** The cheaper plan they move to at the end of the period, if one is booked. */
export function nextPlanOf(org: Pick<Org, "subStatus" | "priceId" | "nextPriceId">): Plan | null {
  const next = paying(org) && org.nextPriceId ? planOfPrice(org.nextPriceId) : null;
  return next && next !== planOf(org) ? next : null;
}
/** How many people they may invite up to: once a move to a smaller plan is booked, that plan's number. */
export function inviteSeats(org: Pick<Org, "subStatus" | "priceId" | "nextPriceId">): number {
  const next = nextPlanOf(org);
  return next ? Math.min(seatsOf(org), PLANS[next].seats) : seatsOf(org);
}
