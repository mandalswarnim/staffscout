import { Suspense } from "react";
import { redirect } from "next/navigation";
import Shell from "../../shell.tsx";
import VenuesView from "./view.tsx";
import { access } from "@/lib/billing.ts";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Venues: StaffScout" };

export default async function VenuesPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  return (
    <Shell current="venues" access={access(me.org)}>
      <div className="wrap">
        <div className="pagehead"><div><h1>Venues</h1><p>London venues that need staff now.</p></div></div>
        <Suspense fallback={<div className="skel" aria-hidden="true"><span /><span /><span /></div>}>
          <VenuesView />
        </Suspense>
      </div>
    </Shell>
  );
}
