import { OrganizationList } from "@clerk/nextjs";
import PageHeader from "@/components/app/page-header.tsx";
import { Card } from "@/components/ui/card.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
export const metadata = { title: "Set up your agency: StaffScout" };

// Each agency is a Clerk organization. Create one (or accept an invite) to start the 14-day trial.
export default function Onboarding() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16 space-y-5">
      <PageHeader
        title="Set up your agency"
        description="Create an agency for a 14-day free trial. No card needed. If you have an invitation, choose your agency below."
      />
      <Card className="overflow-x-auto p-1 shadow-xs">
        <OrganizationList
          hidePersonal
          afterCreateOrganizationUrl="/settings?welcome=1"
          afterSelectOrganizationUrl="/dashboard"
          fallback={<Skeleton className="h-72" />}
          appearance={{
            elements: {
              rootBox: "w-full",
              cardBox: "w-full max-w-none shadow-none",
              card: "bg-card shadow-none",
              headerTitle: "text-foreground",
              formButtonPrimary: "bg-primary text-primary-foreground",
            },
          }}
        />
      </Card>
    </main>
  );
}
