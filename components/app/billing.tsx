import { Check } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Card } from "@/components/ui/card.tsx";
import type { Action, BillingView, Meter } from "@/lib/billing-view.ts";

// Settings → Billing: the plan now, this month's usage, both plans, and cancelling. Every button is a
// plain form, so it works before the page's scripts load; Stripe confirms anything that costs money.

const BUTTON = "h-11 md:h-9";

function Act({ action, variant, wide }: { action: Action; variant?: "outline" | "default"; wide?: boolean }) {
  return (
    <form method="post" action={`/api/billing/${action.to}`} className={wide ? "mt-auto pt-1" : undefined}>
      {action.field && <input type="hidden" name={action.field[0]} value={action.field[1]} />}
      <Button type="submit" variant={variant} className={cn(BUTTON, wide && "w-full")}>{action.label}</Button>
    </form>
  );
}

const count = (n: number) => n.toLocaleString("en-GB");

function Usage({ label, used, limit }: Meter) {
  const share = limit ? Math.min(100, (used / limit) * 100) : 100;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground">{count(used)} of {count(limit)}</span>
      </div>
      <svg viewBox="0 0 100 2" preserveAspectRatio="none" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)} aria-valuetext={`${count(used)} of ${count(limit)}`} className="h-2 w-full rounded-full bg-muted">
        <rect width={used > 0 ? Math.max(share, 1) : 0} height="2" className={used > limit || (share >= 100 && limit > 5) ? "fill-destructive" : "fill-primary"} />
      </svg>
    </div>
  );
}

export default function Billing({ view }: { view: BillingView }) {
  const { isAdmin, main, manage, cancel } = view;
  return (
    <div className="space-y-5 text-sm [&_h2]:text-base [&_h2]:font-semibold">
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card className="gap-3 px-5 shadow-xs" role="region" aria-labelledby="plan-h">
          <h2 id="plan-h">Your plan</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-xl font-semibold tracking-tight">{view.title}</p>
            <Badge variant={view.state === "failed" ? "destructive" : view.state === "active" ? "default" : "secondary"}>{view.badge}</Badge>
            {view.price && <p className="text-muted-foreground">£{view.price} a month</p>}
          </div>
          <p className="text-pretty text-muted-foreground">{view.detail}</p>
          {isAdmin ? (main || manage) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {main && <Act action={main} />}
              {manage && <Act action={manage} variant="outline" />}
            </div>
          ) : (
            <p className="text-muted-foreground">Ask an agency admin to change the plan or card.</p>
          )}
        </Card>

        <Card className="gap-4 px-5 shadow-xs" role="region" aria-labelledby="usage-h">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id="usage-h">This month’s usage</h2>
            <p className="text-muted-foreground">Resets on {view.resets}</p>
          </div>
          {view.meters.map((m) => <Usage key={m.label} {...m} />)}
        </Card>
      </div>

      <section aria-labelledby="plans-h" className="space-y-3">
        <h2 id="plans-h">Plans</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          {view.plans.map((p) => (
            <Card key={p.plan} className={cn("gap-3 px-5 shadow-xs", p.current && "ring-2 ring-primary")} role="region" aria-label={`${p.name} plan`}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">{p.name}</h3>
                {p.current && <Badge variant="secondary">Your plan</Badge>}
              </div>
              <p><span className="text-2xl font-semibold tracking-tight">£{p.price}</span> <span className="text-muted-foreground">a month</span></p>
              <ul className="grid gap-2">
                {[`For ${p.people}`, ...view.included].map((line) => (
                  <li key={line} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />{line}</li>
                ))}
              </ul>
              {isAdmin && p.action && <Act action={p.action} wide variant={p.action.label.startsWith("Move") ? "outline" : "default"} />}
              {isAdmin && p.note && (
                <p className="mt-auto pt-1 text-muted-foreground">
                  {p.note}
                  {p.team && <>{" "}<a href="/settings/team" className="font-medium text-primary underline underline-offset-4">Manage team</a></>}
                </p>
              )}
            </Card>
          ))}
        </div>
      </section>

      {isAdmin && cancel && (
        <Card className="gap-3 px-5 shadow-xs" role="region" aria-labelledby="cancel-h">
          <h2 id="cancel-h">Cancel your plan</h2>
          <p className="max-w-prose text-pretty text-muted-foreground">
            StaffScout keeps working until the end of the time you’ve paid for. Your venues and progress are kept in case you come back.
          </p>
          <Act action={cancel} variant="outline" />
        </Card>
      )}
    </div>
  );
}
