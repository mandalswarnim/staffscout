import PageHeader from "@/components/app/page-header.tsx";
import VenuesView from "./view.tsx";
import { memberWithAccess } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Venues: StaffScout" };

export default async function VenuesPage() {
  await memberWithAccess();
  return (
    <div className="space-y-5">
      <PageHeader title="Venues" description="London venues that may need staff." />
      <VenuesView />
    </div>
  );
}
