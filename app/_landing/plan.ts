// The one plan, as shown on the landing page. Keep in step with the Stripe price.
export const PLAN = {
  price: Number(process.env.NEXT_PUBLIC_PLAN_PRICE_GBP) || 49, // must match STRIPE_PRICE_ID (no VAT while not VAT-registered)
  seats: 5,
  trialDays: 14,
};
