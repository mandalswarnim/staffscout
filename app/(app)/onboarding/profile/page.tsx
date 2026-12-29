import { redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import { Card } from "@/components/ui/card.tsx";
import { access } from "@/lib/billing.ts";
import { session } from "@/lib/session.ts";
import About from "./about.tsx";

export const dynamic = "force-dynamic";
export const metadata = { title: "About your agency: StaffScout" };

// The one question between signing up and the first venues: how messages are signed and what the
// agency supplies. Everything else can wait for Settings.
export default async function AgencyProfile() {
  const me = await session();
  if (!me) redirect("/onboarding");
  if (!me.isAdmin) redirect("/dashboard");
  const a = access(me.org);
  return (
    <main className="mx-auto max-w-lg px-4 py-16 space-y-5">
      <PageHeader title="Tell us about your agency" description="We use this in the messages we write for you. You can change it any time in Settings." />
      <Card className="px-5 shadow-xs">
        <About name={me.org.name} senderName={me.org.senderName} next={!a.ok && a.needsCard ? "/settings/billing" : "/dashboard"} />
      </Card>
    </main>
  );
}
