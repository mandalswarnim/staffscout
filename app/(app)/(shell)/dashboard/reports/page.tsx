import PageHeader from "@/components/app/page-header.tsx";
import Reports from "./view.tsx";
import { memberWithAccess } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports: StaffScout" };

export default async function ReportsPage() {
  await memberWithAccess();
  return (
    <div className="space-y-5">
      <PageHeader title="Reports" description="New venues and your team’s progress." />
      <Reports />
    </div>
  );
}
