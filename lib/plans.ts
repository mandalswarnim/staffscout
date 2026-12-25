import type { Org } from "./types.ts";
import { paying } from "./billing.ts";

// What each plan costs and includes. The one place to change a price, a trial or a number of people.
// Starter is the plan on sale. Team is what agencies that subscribed before it pay for: they keep
// their price and their people, and it isn't offered to anyone new yet.
export const PLANS = {
  starter: { price: 29, seats: 1 },
  team: { price: 49, seats: 5 },
} as const;
export type Plan = keyof typeof PLANS;
export const TRIAL_DAYS = 14; // keep in step with the default in db/schema.sql

const ids = (v = "") => v.split(",").map((s) => s.trim()).filter(Boolean);
/** Stripe prices: STRIPE_PRICE_STARTER is sold today, STRIPE_PRICE_ID is the earlier £49 plan. */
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
