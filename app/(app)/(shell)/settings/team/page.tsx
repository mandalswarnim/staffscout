import { OrganizationProfile } from "@clerk/nextjs";
import PageHeader from "@/components/app/page-header.tsx";
import { Card } from "@/components/ui/card.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
export const metadata = { title: "Team: StaffScout" };

export default function Team() {
  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Team" description="Invite colleagues and manage access to your agency." />
      <Card className="overflow-x-auto p-1 shadow-xs">
        <OrganizationProfile
          routing="hash"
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
    </div>
  );
}
