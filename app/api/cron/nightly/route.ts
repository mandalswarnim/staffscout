import { authorised } from "@/lib/cron.ts";
import { reconcile } from "@/lib/stripe.ts";
import { collected, nightly } from "@/lib/nightly.ts";

// The nightly venue collection, contact research and tidy-up, in one run (see lib/nightly.ts).
// Called daily by Vercel Cron (vercel.json). /api/cron/collect?source=… still runs one step by hand.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!authorised(req)) return new Response("Unauthorized", { status: 401 });
  try {
    // Billing first: it is quick, and must not depend on how the collection goes.
    const billing = await reconcile().catch((e) => ({ error: (e as Error).message }));
    const summary = await nightly(new Date(), { totalMs: 235_000 });
    console.log("nightly", JSON.stringify({ billing, summary }));
    // Tells a dead-man's-switch monitor the night went well; silence raises the alarm.
    if (process.env.NIGHTLY_HEARTBEAT_URL && collected(summary)) await fetch(process.env.NIGHTLY_HEARTBEAT_URL, { signal: AbortSignal.timeout(5000) }).catch(() => {});
    return Response.json(summary);
  } catch (e) {
    console.error("nightly failed", (e as Error).message);
    return Response.json({ error: "nightly failed" }, { status: 500 });
  }
}
