import { OrganizationProfile } from "@clerk/nextjs";
import Shell from "@/app/shell.tsx";
export const metadata = { title: "Team: StaffScout" };

export default function Team() {
  return (
    <Shell current="settings">
      <div className="wrap center"><OrganizationProfile routing="hash" /></div>
    </Shell>
  );
}
