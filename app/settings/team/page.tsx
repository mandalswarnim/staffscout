import { OrganizationProfile } from "@clerk/nextjs";
import TopBar from "../../topbar.tsx";
export const metadata = { title: "Team: StaffScout" };

export default function Team() {
  return (
    <>
      <TopBar current="settings" />
      <main className="container page center"><OrganizationProfile routing="hash" /></main>
    </>
  );
}
