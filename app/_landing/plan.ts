// The one plan, as shown on the landing page. Keep in step with the Stripe price.
export const PLAN = {
  price: Number(process.env.NEXT_PUBLIC_PLAN_PRICE_GBP) || 149,
  seats: 5,
  trialDays: 14,
};
