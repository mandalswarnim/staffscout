import { OrganizationList } from "@clerk/nextjs";
import PageHeader from "@/components/app/page-header.tsx";
import { Card } from "@/components/ui/card.tsx";
import { subscriptionsOpen } from "@/lib/billing.ts";
import { TRIAL_DAYS } from "@/lib/plans.ts";
import { Skeleton } from "@/components/ui/skeleton.tsx";
export const metadata = { title: "Set up your agency: StaffScout" };

// Each agency is a Clerk organization. Create one (or accept an invite) to start the free trial (lib/plans.ts).
export default function Onboarding() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16 space-y-5">
      <PageHeader
        title="Set up your agency"
        description={`Create your agency to start your ${TRIAL_DAYS}-day free trial. ${subscriptionsOpen() ? "You’ll add a card next, and nothing is charged until the trial ends." : "No card needed."} If you have an invitation, choose your agency below.`}
      />
      <Card className="overflow-x-auto p-1 shadow-xs">
        <OrganizationList
          hidePersonal
          afterCreateOrganizationUrl="/onboarding/profile"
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
