import { Suspense } from "react";
import { redirect } from "next/navigation";
import Shell from "../shell.tsx";
import Board from "./board.tsx";
import { access } from "@/lib/billing.ts";
import { currentUser } from "@clerk/nextjs/server";
import { session } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Today: StaffScout" };

// Old links used tabs on one page; each now has its own page.
const MOVED: Record<string, string> = { leads: "/dashboard/venues", map: "/dashboard/venues?view=map", pipeline: "/dashboard/progress", chat: "/dashboard?ask=1" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const tab = (await searchParams).tab;
  if (tab && MOVED[tab]) redirect(MOVED[tab]);
  const me = await session();
  if (!me) redirect("/onboarding");
  const user = await currentUser().catch(() => null);
  return (
    <Shell current="today" access={access(me.org)}>
      <Suspense fallback={<div className="wrap skel" aria-hidden="true"><span /><span /><span /></div>}>
        <Board name={user?.firstName ?? ""} />
      </Suspense>
    </Shell>
  );
}
