import { redirect } from "next/navigation";
import Today from "./today.tsx";
import { currentUser } from "@clerk/nextjs/server";
import { memberWithAccess } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Today: StaffScout" };

// Old links used tabs on one page; each now has its own page.
const MOVED: Record<string, string> = { leads: "/dashboard/venues", map: "/dashboard/venues?view=map", pipeline: "/dashboard/progress", chat: "/dashboard?ask=1" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const tab = (await searchParams).tab;
  if (tab && MOVED[tab]) redirect(MOVED[tab]);
  await memberWithAccess();
  const user = await currentUser().catch(() => null);
  return <Today name={user?.firstName ?? ""} />;
}
