import { Suspense } from "react";
import { redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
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
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProgressView />
      </Suspense>
    </div>
  );
}
