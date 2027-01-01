import Link from "next/link";
import { CircleAlert } from "lucide-react";
import type { Access } from "@/lib/billing.ts";

// One line under the header when a card is needed or a payment failed (lib/billing.ts access()). It can't be hidden.

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

export default function AccessNotice({ access, open }: { access: Access; open: boolean }) {
  if (access.state === "active") return null;
  const grace = access.state === "grace";
  const needsCard = access.state === "blocked" && access.needsCard;
  return (
    <div role="alert" className="flex items-start gap-3 border-b border-destructive/20 bg-destructive/5 px-4 py-3 text-sm lg:px-6">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        {access.state === "grace"
          ? `Your last payment didn't go through. StaffScout keeps working for ${days(access.daysLeft)} while you update your card.`
          : needsCard ? "StaffScout needs a card before you can use it."
          : "Your plan or trial has ended, so StaffScout is paused. Your venues and progress are kept."}{" "}
        {!grace && !open ? "New subscriptions aren't open yet." : <Link href="/settings/billing" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-0">
          {grace ? "Update your card" : needsCard ? "Add a card" : "Choose a plan"}
        </Link>}
      </p>
    </div>
  );
}
