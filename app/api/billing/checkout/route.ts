import { currentUser } from "@clerk/nextjs/server";
import { alreadySubscribed, checkoutUrl } from "@/lib/stripe.ts";
import { session, unauthorized } from "@/lib/session.ts";
export const dynamic = "force-dynamic";

// Form POST from /settings. Only agency admins can start or change billing.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  if (!me.isAdmin) return Response.redirect(new URL("/settings?error=admin", req.url), 303);
  const subscribed = me.org.subStatus && !["canceled", "incomplete_expired"].includes(me.org.subStatus);
  if (subscribed || (await alreadySubscribed(me.org))) {
    return Response.redirect(new URL("/api/billing/portal", req.url), 307);
  }
  const user = await currentUser();
  const url = await checkoutUrl(me.org, user?.primaryEmailAddress?.emailAddress);
  return Response.redirect(url, 303);
}
