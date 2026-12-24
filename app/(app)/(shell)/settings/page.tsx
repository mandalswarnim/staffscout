import { redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import { Card } from "@/components/ui/card.tsx";
import { Button } from "@/components/ui/button.tsx";
import Profile from "./profile.tsx";
import LinkPhone from "./link.tsx";
import { PLAN } from "@/app/_landing/plan.ts";
import { access, subscriptionsOpen } from "@/lib/billing.ts";
import { db } from "@/lib/db.ts";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings: StaffScout" };

const NOTICES: Record<string, string> = {
  saved: "Saved.",
  welcome: "Your 14-day free trial has started. Fill in your agency details, then connect your iMessage.",
  success: "Thanks: your subscription is set up. It can take a few seconds to show here.",
  cancelled: "Checkout was cancelled. Nothing was charged.",
  paused: "New subscriptions are paused at the moment. Nothing was charged.",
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
  const notice = [q.saved && "saved", q.welcome && "welcome", q.billing, q.error].find((k) => k && NOTICES[k]);
  const { org, isAdmin } = me;
  const a = access(org);
  const linked = await db().isLinked(me.userId, org.id);
  const subscribed = !!org.subStatus && !["canceled", "incomplete_expired"].includes(org.subStatus);
  const open = subscriptionsOpen();
  const ro = !isAdmin;

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Settings" description={org.name || "Your agency"} />
      {notice && (
        <p className="rounded-lg bg-muted p-4 text-sm" role="status">
          {NOTICES[notice]}
        </p>
      )}

      <div className="grid items-start gap-5 text-sm lg:grid-cols-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:scroll-mt-20">
        <Card className="gap-3 px-5 shadow-xs" aria-labelledby="imsg-h">
          <h2 id="imsg-h">Your iMessage</h2>
          <p className="block text-sm text-muted-foreground">
            Connect your iPhone to use StaffScout by text, and get the best new venues each morning.
          </p>
          <LinkPhone linked={linked} />
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Text &ldquo;hotels hiring chefs in Soho&rdquo; to find venues from anywhere.</li>
            <li>Text &ldquo;pitch 1&rdquo; and the message lands in your texts.</li>
            <li>
              Text &ldquo;morning off&rdquo; to stop the morning message or &ldquo;morning on&rdquo; to restart it.
            </li>
          </ul>
        </Card>

        <Card className="gap-3 px-5 shadow-xs" aria-labelledby="reports-h">
          <h2 id="reports-h">Reports</h2>
          <p className="block text-sm text-muted-foreground">New venues by day, your week and your wins.</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href="/dashboard/reports">Open reports</a>
            </Button>
          </div>
        </Card>

        <Card className="gap-3 px-5 shadow-xs" aria-labelledby="profile-h">
          <h2 id="profile-h">Agency profile</h2>
          <p className="block text-sm text-muted-foreground">
            Used in every pitch, email and call script your team sends.{ro && " Only an admin can change it."}
          </p>
          <Profile
            ro={ro}
            sendingOff={process.env.OUTREACH_TEST_MODE === "true"}
            initial={{
              name: org.name,
              senderName: org.senderName,
              pitch: org.pitch,
              proof: org.proof,
              replyTo: org.replyTo,
              outreachLive: org.outreachLive,
            }}
          />
        </Card>

        <Card className="gap-3 px-5 shadow-xs" aria-labelledby="team-h">
          <h2 id="team-h">Team</h2>
          <p className="block text-sm text-muted-foreground">
            Everyone in your agency shares one pipeline. Invite colleagues, then each connects their own iMessage.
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
            {subscribed
              ? `Subscription: ${org.subStatus?.replace("_", " ")}${org.periodEnd ? `, renews or ends ${new Date(org.periodEnd).toLocaleDateString("en-GB")}` : ""}.`
              : a.state === "trial"
                ? `£${PLAN.price} a month for one person. Free trial until ${new Date(org.trialEndsAt).toLocaleDateString("en-GB")}. ${open ? "Subscribe any time; you won’t be charged until the trial ends." : "New subscriptions are paused at the moment, so there’s nothing to pay."}`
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
