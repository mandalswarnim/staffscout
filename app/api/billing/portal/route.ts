import { portalUrl } from "@/lib/stripe.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// Stripe's customer portal: card, invoices, VAT number, cancel. `step` opens it at cancelling or the card.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  if (!me.isAdmin) return Response.redirect(new URL("/settings/billing?error=admin", req.url), 303);
  if (!me.org.stripeCustomerId) return Response.redirect(new URL("/settings/billing", req.url), 303);
  const step = (await req.formData().catch(() => null))?.get("step");
  try {
    return Response.redirect(await portalUrl(me.org, step === "cancel" || step === "card" ? step : undefined), 303);
  } catch (error) {
    console.error("billing portal failed", me.org.id, (error as Error).message);
    return Response.redirect(new URL("/settings/billing?error=unavailable", req.url), 303);
  }
}
