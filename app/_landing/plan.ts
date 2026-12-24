import { PLANS, TRIAL_DAYS } from "../../lib/plans.ts";

// The one plan on sale, as shown on the landing page.
export const PLAN = { ...PLANS.starter, trialDays: TRIAL_DAYS };
