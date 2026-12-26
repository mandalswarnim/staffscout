import { redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import { Card } from "@/components/ui/card.tsx";
import { Button } from "@/components/ui/button.tsx";
import Profile from "./profile.tsx";
import { access, keepsTrial, subscriptionsOpen } from "@/lib/billing.ts";
import { db } from "@/lib/db.ts";
import { email } from "@/lib/notify/email.ts";
import { push, pushKey } from "@/lib/notify/push.ts";
import Reminders from "./reminders.tsx";
import { PLANS, planOf, planOfPrice, seatsOf } from "@/lib/plans.ts";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings: StaffScout" };

const NOTICES: Record<string, string> = {
  saved: "Saved.",
  success: "Thanks: your subscription is set up. It can take a few seconds to show here.",
  cancelled: "Checkout was cancelled. Nothing was charged.",
  paused: "New subscriptions are paused at the moment. Nothing was charged.",
  updated: "Done. It can take a few seconds to show here.",
  people: "Your agency has more people than that plan covers. Remove people or invitations under Team first.",
  settle: "Your plan can’t be changed just yet. If a payment failed, or you’ve cancelled or already booked a change, sort that out first.",
  unavailable: "We couldn’t reach Stripe. Please check your plan below, then try again.",
  email: "That email address doesn’t look right.",
  admin: "Only an agency admin can change billing or the agency profile.",
};

export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await session();
  if (!me) redirect("/onboarding");
  const q = await searchParams;
  const notice = [q.saved && "saved", q.billing, q.error].find((k) => k && NOTICES[k]);
  const { org, isAdmin } = me;
  const a = access(org);
  const subscribed = !!org.subStatus && !["canceled", "incomplete_expired"].includes(org.subStatus);
  const open = subscriptionsOpen(org);
  const ro = !isAdmin;
  const seats = seatsOf(org);
  const plan = PLANS[subscribed ? planOf(org) : "starter"];
  // Only quote a price we know is theirs.
  const price = !subscribed || (org.priceId && planOfPrice(org.priceId)) ? `£${plan.price} a month for ${plan.seats === 1 ? "one person" : `up to ${plan.seats} people`}. ` : "";

  const key = push.ready() ? pushKey() : "";
  const [mine] = key || email.ready() ? await db().reachable({ userId: me.userId, orgId: org.id }) : [];

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Settings" description={org.name || "Your agency"} />
      {notice && (
        <p className="rounded-lg bg-muted p-4 text-sm" role="status">
          {NOTICES[notice]}
        </p>
      )}

      <div className="grid items-start gap-5 text-sm lg:grid-cols-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:scroll-mt-20">
        <Card className="gap-3 px-5 shadow-xs" aria-labelledby="reports-h">
          <h2 id="reports-h">Reports</h2>
          <p className="block text-sm text-muted-foreground">New venues by day, your week and your wins.</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href="/dashboard/reports">Open reports</a>
            </Button>
          </div>
        </Card>

        <Card className="gap-3 px-5 shadow-xs lg:col-start-2 lg:row-span-4 lg:row-start-1" aria-labelledby="profile-h">
          <h2 id="profile-h">Agency profile</h2>
          <p className="block text-sm text-muted-foreground">
            Used in every message and call script we write for you.{ro && " Only an admin can change it."}
          </p>
          <Profile
            ro={ro}
            initial={{
              name: org.name,
              senderName: org.senderName,
              pitch: org.pitch,
              proof: org.proof,
              replyTo: org.replyTo,
            }}
          />
        </Card>

        {(key || email.ready()) && (
          <Card className="gap-3 px-5 shadow-xs" aria-labelledby="remind-h">
            <h2 id="remind-h">Reminders</h2>
            <p className="block text-sm text-muted-foreground">
              On weekday mornings, how many new venues there are and how many follow-ups are due. Only numbers are shown on your lock screen, never names.
            </p>
            <Reminders pushKey={key} emailReady={email.ready()} dailyEmail={!!mine?.dailyEmail} devices={mine?.pushes.map((p) => p.endpoint) ?? []} />
          </Card>
        )}

        <Card className="gap-3 px-5 shadow-xs" aria-labelledby="team-h">
          <h2 id="team-h">Team</h2>
          <p className="block text-sm text-muted-foreground">
            {seats > 1
              ? `Everyone in your agency shares the same venues and progress. Your plan covers up to ${seats} people.`
              : "Your plan covers one person."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href="/settings/team">Manage team</a>
            </Button>
          </div>
        </Card>

        <Card className="gap-3 px-5 shadow-xs" aria-labelledby="billing-h" id="billing">
          <h2 id="billing-h">Plan and billing</h2>
          <p className="block text-sm text-muted-foreground">
            {price}
            {subscribed
              ? `Subscription: ${org.subStatus?.replace("_", " ")}${org.endsAt ? `, ends ${new Date(org.endsAt).toLocaleDateString("en-GB")}` : org.periodEnd ? `, renews ${new Date(org.periodEnd).toLocaleDateString("en-GB")}` : ""}.`
              : a.state === "trial"
                ? `Free trial until ${new Date(org.trialEndsAt).toLocaleDateString("en-GB")}. ${!open ? "New subscriptions are paused at the moment, so there’s nothing to pay." : keepsTrial(org) ? "Subscribe any time; you won’t be charged until the trial ends." : "If you subscribe now, your first month starts today."}`
                : open
                  ? "No active subscription."
                  : "No active subscription. New subscriptions are paused at the moment. Your venues and progress are kept."}
          </p>
          {isAdmin ? (
            <div className="flex flex-wrap gap-2">
              {!subscribed && open && (
                <form method="post" action="/api/billing/checkout">
                  <Button type="submit">Subscribe</Button>
                </form>
              )}
              {org.stripeCustomerId && (
                <form method="post" action="/api/billing/portal">
                  <Button type="submit" variant="outline">
                    Invoices and card
                  </Button>
                </form>
              )}
            </div>
          ) : (
            <p className="block text-sm text-muted-foreground">Ask an agency admin to manage billing.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
