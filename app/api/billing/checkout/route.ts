import { currentUser } from "@clerk/nextjs/server";
import { checkoutUrl, NotForSale, NotReady } from "@/lib/stripe.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// Form POST from /settings. Only agency admins can start or change billing.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  if (!me.isAdmin) return Response.redirect(new URL("/settings?error=admin", req.url), 303);
  const subscribed = me.org.subStatus && !["canceled", "incomplete_expired"].includes(me.org.subStatus);
  if (subscribed) {
    return Response.redirect(new URL("/api/billing/portal", req.url), 307);
  }
  const user = await currentUser();
  try {
    const url = await checkoutUrl(me.org, user?.primaryEmailAddress?.emailAddress);
    if (!url) return Response.redirect(new URL("/api/billing/portal", req.url), 307);
    return Response.redirect(url, 303);
  } catch (error) {
    if (error instanceof NotForSale) {
      console.error("checkout is off:", error.message);
      return Response.redirect(new URL("/settings?error=paused#billing", req.url), 303);
    }
    const { code, type } = error as { code?: string; type?: string };
    if (error instanceof NotReady || code === "idempotency_key_in_use" || type === "StripeIdempotencyError") {
      return new Response("Checkout is updating. Please try again in a moment.", { status: 503, headers: { "Retry-After": "3" } });
    }
    throw error;
  }
}
