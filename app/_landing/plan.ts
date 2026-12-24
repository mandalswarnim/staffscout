// The one plan on sale: what the site shows, and the only amount checkout will charge (lib/stripe.ts
// refuses a Stripe price that isn't exactly this). No VAT while not VAT-registered.
export const PLAN = {
  price: 29,
  seats: 1,
  trialDays: 14, // keep in step with lib/db.ts and db/schema.sql
};
