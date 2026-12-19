import { redirect } from "next/navigation";
import Legacy from "@/components/app/legacy.tsx";
import Reports from "./view.tsx";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports: StaffScout" };

export default async function ReportsPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  return (
    <Legacy>
      <div className="wrap">
        <div className="pagehead"><div><h1>Reports</h1><p>The numbers behind your venues and your week.</p></div></div>
        <Reports />
      </div>
    </Legacy>
  );
}
