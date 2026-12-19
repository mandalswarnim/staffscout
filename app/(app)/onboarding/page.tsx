import { OrganizationList } from "@clerk/nextjs";
import Legacy from "@/components/app/legacy.tsx";
export const metadata = { title: "Set up your agency: StaffScout" };

// Each agency is a Clerk organization. Create one (or accept an invite) to start the 7-day trial.
export default function Onboarding() {
  return (
    <Legacy>
    <main className="container center">
      <div className="head">
        <div>
          <h1>Set up your agency</h1>
          <p>Create your agency to start a 7-day free trial; no card needed. Invited by a colleague? Pick their agency instead.</p>
        </div>
      </div>
      <OrganizationList hidePersonal afterCreateOrganizationUrl="/settings?welcome=1" afterSelectOrganizationUrl="/dashboard" />
    </main>
    </Legacy>
  );
}
