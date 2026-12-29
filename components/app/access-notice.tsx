"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Access } from "@/lib/billing.ts";

// One quiet line under the header about the trial or a billing problem (lib/billing.ts access()).
// The trial line can be hidden for the rest of the day; a payment problem or a lapsed plan can't.

const today = () => new Date().toISOString().slice(0, 10);
const KEY = "staffscout:trial-hidden";
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

export default function AccessNotice({ access, open }: { access: Access; open: boolean }) {
  const [hidden, setHidden] = useState(true);
  useEffect(() => { setHidden(access.state === "trial" && localStorage.getItem(KEY) === today()); }, [access.state]);
  if (access.state === "active") return null;

  if (access.state === "trial") {
    if (hidden) return null;
    return (
      <div role="status" className="flex items-center gap-3 border-b bg-muted/50 px-4 py-0.5 text-sm md:py-1.5 lg:px-6">
        <p className="min-w-0 flex-1">
          Free trial: {days(access.daysLeft)} left.{" "}
          {open && <Link href="/settings/billing" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-0">Choose a plan</Link>}
        </p>
        <Button type="button" variant="ghost" size="sm" className="h-11 text-muted-foreground max-sm:w-11 md:h-8" onClick={() => { localStorage.setItem(KEY, today()); setHidden(true); }}>
          <X /> <span className="max-sm:sr-only">Hide for today</span>
        </Button>
      </div>
    );
  }

  return (
    <div role="alert" className="flex items-start gap-3 border-b border-destructive/20 bg-destructive/5 px-4 py-3 text-sm lg:px-6">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        {access.state === "grace"
          ? `Your last payment didn't go through. StaffScout keeps working for ${days(access.daysLeft)} while you update your card.`
          : access.needsCard ? "Add a card to start your free trial. Nothing is charged until it ends."
          : "Your trial has ended, so StaffScout is paused. Your venues and progress are kept."}{" "}
        {access.state !== "grace" && !open ? "New subscriptions are paused at the moment." : <Link href="/settings/billing" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline md:min-h-0">
          {access.state === "grace" ? "Update your card" : access.state === "blocked" && access.needsCard ? "Start free trial" : "Choose a plan"}
        </Link>}
      </p>
    </div>
  );
}
