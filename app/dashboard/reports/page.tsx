import { redirect } from "next/navigation";
import Shell from "../../shell.tsx";
import Reports from "./view.tsx";
import { access } from "@/lib/billing.ts";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports: StaffScout" };

export default async function ReportsPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  return (
    <Shell current="today" access={access(me.org)}>
      <div className="wrap">
        <div className="pagehead"><div><h1>Reports</h1><p>The numbers behind your venues and your week.</p></div></div>
        <Reports />
      </div>
    </Shell>
  );
}
