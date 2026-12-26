// Makes the Stripe portal configuration used to confirm a plan change, and prints its id for
// STRIPE_PORTAL_SWITCH_CONFIGURATION: `npm run stripe:portal`. Uses STRIPE_SECRET_KEY and both prices from
// .env.local; add `-- --live` to allow a live key. A dearer plan is charged at once for the rest of the
// period; a cheaper one starts at the end of it; a trial carries on.
import { PLANS, priceOf, type Plan } from "../lib/plans.ts";
import { isPlanPrice, stripe } from "../lib/stripe.ts";

const live = /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? "");
if (live && !process.argv.includes("--live")) {
  console.error("That is a live Stripe key. Run again with `-- --live` if you mean it.");
  process.exit(1);
}
const products = new Map<string, string[]>();
for (const plan of Object.keys(PLANS) as Plan[]) {
  const id = priceOf(plan);
  const price = id ? await stripe().prices.retrieve(id) : null;
  if (!price || !isPlanPrice(price, plan)) {
    console.error(`The ${plan} price must be an active £${PLANS[plan].price} monthly price.`);
    process.exit(1);
  }
  const product = typeof price.product === "string" ? price.product : price.product.id;
  if (products.has(product)) {
    console.error("The two prices are under one Stripe product. Stripe can only switch between them if each has its own.");
    process.exit(1);
  }
  products.set(product, [price.id]);
}
const made = await stripe().billingPortal.configurations.create({
  name: "StaffScout plan changes",
  features: {
    payment_method_update: { enabled: true },
    subscription_update: {
      enabled: true,
      default_allowed_updates: ["price"],
      products: [...products].map(([product, prices]) => ({ product, prices })),
      proration_behavior: "always_invoice",
      schedule_at_period_end: { conditions: [{ type: "decreasing_item_amount" }] },
      trial_update_behavior: "continue_trial",
    },
  },
});
console.log(`${live ? "Live" : "Test"} configuration: ${made.id}`);
