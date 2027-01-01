import { redirect } from "next/navigation";
import Billing from "@/components/app/billing.tsx";
import PageHeader from "@/components/app/page-header.tsx";
import { billingView } from "@/lib/billing-view.ts";
import { access, needsCard } from "@/lib/billing.ts";
import { db } from "@/lib/db.ts";
import { monthStart, type UsageKind } from "@/lib/limits.ts";
import { hashUser } from "@/lib/privacy.ts";
import { headcount } from "@/lib/seats.ts";
import { session } from "@/lib/session.ts";
import { alreadySubscribed } from "@/lib/stripe.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Billing: StaffScout" };

const NOTICES: Record<string, string> = {
  success: "Thanks: your subscription is set up.",
  updated: "Done. If your change isn’t shown yet, refresh in a few seconds.",
  cancelled: "Checkout was cancelled. Nothing was charged.",
  paused: "Subscriptions aren’t open yet. Nothing was charged.",
  people: "Your agency has more people than that plan covers. Remove people or invitations under Team first.",
  settle: "Your plan can’t be changed just yet. If a payment failed, or you’ve cancelled or already booked a change, sort that out first.",
  unavailable: "We couldn’t reach Stripe. Please check your plan below, then try again.",
  admin: "Only an agency admin can change billing.",
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await session();
  if (!me) redirect("/onboarding");
  const q = await searchParams;
  let notice = [q.billing, q.error].find((k) => k && Object.hasOwn(NOTICES, k));
  let { org } = me;
  // They have been to checkout but have no access: ask Stripe, in case they paid and we never heard.
  if (!access(org).ok && org.stripeCustomerId) {
    await alreadySubscribed(org).catch((e) => console.error("billing not refreshed", org.id, (e as Error).message));
    org = (await db().getOrg(org.id)) ?? org;
  }
  if (notice === "success" && org.trialRefused && org.subStatus === "canceled") notice = undefined; // the plan box says why
  const hadTrial = needsCard(org) && (await db().hadTrial(org.id, hashUser(me.userId)));
  const since = monthStart();
  const used = (k: UsageKind) => db().usageSince(org.id, k, since);
  const [search, draft, chat, people] = await Promise.all([
    used("search"), used("draft"), used("chat"),
    headcount(org.id).catch((e) => { console.error("people not counted", org.id, (e as Error).message); return null; }),
  ]);
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Billing" description="Your plan, what you’ve used and your payments." />
      {notice && <p className="rounded-lg bg-muted p-4 text-sm" role="status">{NOTICES[notice]}{notice === "success" && access(org).ok && <>{" "}<a href="/dashboard" className="font-medium text-primary underline underline-offset-4">See today’s venues</a></>}</p>}
      <Billing view={billingView({ org, isAdmin: me.isAdmin, used: { search, draft, chat }, people, hadTrial })} />
    </div>
  );
}
