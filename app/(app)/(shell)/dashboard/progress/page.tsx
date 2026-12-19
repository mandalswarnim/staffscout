import { Suspense } from "react";
import { redirect } from "next/navigation";
import Legacy from "@/components/app/legacy.tsx";
import ProgressView from "./view.tsx";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Progress: StaffScout" };

export default async function ProgressPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  return (
    <Legacy>
      <div className="wrap">
        <div className="pagehead"><div><h1>Progress</h1><p>Every venue you&rsquo;re working on, from first message to won.</p></div></div>
        <Suspense fallback={<div className="skel" aria-hidden="true"><span /><span /><span /></div>}>
          <ProgressView />
        </Suspense>
      </div>
    </Legacy>
  );
}
