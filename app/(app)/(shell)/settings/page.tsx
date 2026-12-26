import { redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import { Card } from "@/components/ui/card.tsx";
import { Button } from "@/components/ui/button.tsx";
import Profile from "./profile.tsx";
import { db } from "@/lib/db.ts";
import { email } from "@/lib/notify/email.ts";
import { push, pushKey } from "@/lib/notify/push.ts";
import Reminders from "./reminders.tsx";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings: StaffScout" };

const NOTICES: Record<string, string> = {
  saved: "Saved.",
  email: "That email address doesn’t look right.",
  admin: "Only an agency admin can change the agency profile.",
};

export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await session();
  if (!me) redirect("/onboarding");
  const q = await searchParams;
  const notice = [q.saved && "saved", q.error].find((k) => k && NOTICES[k]);
  const { org, isAdmin } = me;
  const ro = !isAdmin;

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

        <Card className="gap-3 px-5 shadow-xs lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-labelledby="profile-h">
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
      </div>
    </div>
  );
}
