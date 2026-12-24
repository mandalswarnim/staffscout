import { redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import VenuesView from "./view.tsx";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Venues: StaffScout" };

export default async function VenuesPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  return (
    <div className="space-y-5">
      <PageHeader title="Venues" description="London venues that may need staff." />
      <VenuesView />
    </div>
  );
}
