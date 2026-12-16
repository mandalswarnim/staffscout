import { Suspense } from "react";
import { redirect } from "next/navigation";
import TopBar from "../topbar.tsx";
import AccessBanner from "../access-banner.tsx";
import Board from "./board.tsx";
import { access } from "@/lib/billing.ts";
import { currentUser } from "@clerk/nextjs/server";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard: StaffScout" };

export default async function DashboardPage() {
  const me = await session();
  if (!me) redirect("/onboarding");
  const user = await currentUser().catch(() => null);
  return (
    <>
      <TopBar current="dashboard" />
      <main className="container page">
        <AccessBanner access={access(me.org)} />
        <Suspense fallback={<div className="skel" aria-hidden="true"><span /><span /><span /><span /></div>}>
          <Board name={user?.firstName ?? ""} />
        </Suspense>
      </main>
    </>
  );
}
