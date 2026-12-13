import { portalUrl } from "@/lib/stripe.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// Stripe's customer portal: card, invoices, VAT number, cancel.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  if (!me.isAdmin) return Response.redirect(new URL("/settings?error=admin", req.url), 303);
  if (!me.org.stripeCustomerId) return Response.redirect(new URL("/settings", req.url), 303);
  return Response.redirect(await portalUrl(me.org), 303);
}
