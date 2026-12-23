import { redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import ProgressView from "./view.tsx";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Progress: StaffScout" };

export default async function ProgressPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  return (
    <div className="space-y-5">
      <PageHeader title="Progress" description="Every venue you&rsquo;re working on, from first message to won." />
      <ProgressView />
    </div>
  );
}
