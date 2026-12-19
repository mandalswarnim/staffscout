import { Suspense } from "react";
import { redirect } from "next/navigation";
import Shell from "@/app/shell.tsx";
import ProgressView from "./view.tsx";
import { access } from "@/lib/billing.ts";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Progress: StaffScout" };

export default async function ProgressPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  return (
    <Shell current="progress" access={access(me.org)}>
      <div className="wrap">
        <div className="pagehead"><div><h1>Progress</h1><p>Every venue you&rsquo;re working on, from first message to won.</p></div></div>
        <Suspense fallback={<div className="skel" aria-hidden="true"><span /><span /><span /></div>}>
          <ProgressView />
        </Suspense>
      </div>
    </Shell>
  );
}
