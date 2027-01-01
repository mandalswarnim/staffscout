import { session } from "@/lib/session.ts";
import { alreadySubscribed } from "@/lib/stripe.ts";
export const dynamic = "force-dynamic";

// Back from Stripe, which may be quicker than its webhook. Ask it first, so that the Billing page and
// the line under the header (which reads the agency separately) are both right when they load.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("billing") === "success" ? "success" : "updated";
  const me = await session();
  if (me?.isAdmin) await alreadySubscribed(me.org).catch((e) => console.error("billing not refreshed", me.org.id, (e as Error).message));
  return Response.redirect(new URL(`/settings/billing?billing=${q}`, req.url), 303);
}
