import { OrganizationProfile } from "@clerk/nextjs";
import Legacy from "@/components/app/legacy.tsx";
export const metadata = { title: "Team: StaffScout" };

export default function Team() {
  return (
    <Legacy>
      <div className="wrap center"><OrganizationProfile routing="hash" /></div>
    </Legacy>
  );
}
