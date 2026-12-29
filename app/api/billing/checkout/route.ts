import { currentUser } from "@clerk/nextjs/server";
import { isPlan } from "@/lib/plans.ts";
import { checkoutUrl, NotForSale, NotReady, TooManyPeople } from "@/lib/stripe.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// Form POST from /settings/billing, with the plan chosen (Starter if none is). Only agency admins can start or change billing.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  if (!me.isAdmin) return Response.redirect(new URL("/settings/billing?error=admin", req.url), 303);
  const subscribed = me.org.subStatus && !["canceled", "incomplete_expired"].includes(me.org.subStatus);
  if (subscribed) {
    return Response.redirect(new URL("/api/billing/portal", req.url), 307);
  }
  const plan = (await req.formData().catch(() => null))?.get("plan") ?? "starter";
  if (!isPlan(plan)) return new Response("Unknown plan.", { status: 400 });
  const user = await currentUser();
  try {
    const url = await checkoutUrl(me.org, user?.primaryEmailAddress?.emailAddress, plan, me.userId);
    if (!url) return Response.redirect(new URL("/api/billing/portal", req.url), 307);
    return Response.redirect(url, 303);
  } catch (error) {
    if (error instanceof NotForSale) {
      console.error("checkout is off:", error.message);
      return Response.redirect(new URL("/settings/billing?error=paused", req.url), 303);
    }
    if (error instanceof TooManyPeople) return Response.redirect(new URL("/settings/billing?error=people", req.url), 303);
    const { code, type } = error as { code?: string; type?: string };
    if (error instanceof NotReady || code === "idempotency_key_in_use" || type === "StripeIdempotencyError") {
      return new Response("Checkout is updating. Please try again in a moment.", { status: 503, headers: { "Retry-After": "3" } });
    }
    console.error("checkout failed", me.org.id, (error as Error).message);
    return Response.redirect(new URL("/settings/billing?error=unavailable", req.url), 303);
  }
}
