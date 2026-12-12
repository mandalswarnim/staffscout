import { Suspense } from "react";
import TopBar from "../topbar.tsx";
import Board from "./board.tsx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard: StaffScout" };

export default function DashboardPage() {
  const number = process.env.LINQ_PHONE_NUMBER || "+15550101234";
  return (
    <>
      <TopBar current="dashboard" sms={`sms:${number}?&body=START`} />
      <main className="container page">
        <Suspense fallback={<div className="skel" aria-hidden="true"><span /><span /><span /><span /></div>}>
          <Board />
        </Suspense>
      </main>
    </>
  );
}
