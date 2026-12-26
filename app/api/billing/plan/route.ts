import { isPlan } from "@/lib/plans.ts";
import { session, unauthorized } from "@/lib/session.ts";
import { CannotChange, changePlan, NotForSale, TooManyPeople } from "@/lib/stripe.ts";
export const dynamic = "force-dynamic";

// Form POST from /settings/billing with `plan`: moves a subscriber to the other plan, or, with the plan they
// are on, undoes a booked move. Stripe asks them to confirm anything that changes what they pay.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  const back = (query: string) => Response.redirect(new URL(`/settings/billing?${query}`, req.url), 303);
  if (!me.isAdmin) return back("error=admin");
  const plan = (await req.formData().catch(() => null))?.get("plan");
  if (!isPlan(plan)) return new Response("Unknown plan.", { status: 400 });
  try {
    const url = await changePlan(me.org, plan);
    return url ? Response.redirect(url, 303) : back("billing=updated");
  } catch (error) {
    if (error instanceof TooManyPeople) return back("error=people");
    if (error instanceof CannotChange) return back("error=settle");
    console.error("plan change failed", me.org.id, (error as Error).message);
    return back(error instanceof NotForSale ? "error=paused" : "error=unavailable");
  }
}
