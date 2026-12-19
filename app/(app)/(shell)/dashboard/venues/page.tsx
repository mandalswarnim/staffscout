import { Suspense } from "react";
import { redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import VenuesView from "./view.tsx";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Venues: StaffScout" };

export default async function VenuesPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  return (
    <div className="space-y-5">
      <PageHeader title="Venues" description="London venues that need staff now." />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <VenuesView />
      </Suspense>
    </div>
  );
}
