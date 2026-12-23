import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { cn } from "cn";
import CountUp from "./count-up.tsx";
import Spark from "./spark.tsx";

// One figure, after the template's metric cards: a label, the number, a small change since the
// last period and a 14-day sparkline where the data exists, and one plain line under it.
// Pass `href` to make the whole card a link. Never shows scores.
type Props = {
  label: string;
  value: number | string;
  icon?: LucideIcon;
  /** The change since the last period, for example +3 since yesterday. Up is shown as good. */
  delta?: { value: number; label: string };
  /** Recent values, oldest first, drawn as a sparkline. */
  spark?: number[];
  note?: React.ReactNode;
  href?: string;
  className?: string;
};

export default function StatCard({ label, value, icon: Icon, delta, spark, note, href, className }: Props) {
  const body = (
    <Card className={cn("h-full gap-3 shadow-xs", href && "transition-colors hover:bg-muted/40", className)}>
      <CardHeader className="flex flex-row items-center gap-2">
        {Icon && (
          <span className="flex size-7 items-center justify-center rounded-lg border bg-muted text-muted-foreground">
            <Icon className="size-4" aria-hidden="true" />
          </span>
        )}
        <CardDescription className="font-medium">{label}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div className="flex items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-3xl leading-none font-semibold tracking-tight tabular-nums">
              {typeof value === "number" ? <CountUp id={label} value={value} /> : value}
            </span>
            {delta && delta.value !== 0 && (
              <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums", delta.value > 0 ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
                {delta.value > 0 ? <ArrowUpRight className="size-3" aria-hidden="true" /> : <ArrowDownRight className="size-3" aria-hidden="true" />}
                {delta.value > 0 ? "+" : "−"}{Math.abs(delta.value)} <span className="sr-only">{delta.label}</span>
              </span>
            )}
          </div>
          {spark && spark.length > 1 && <Spark id={label} values={spark} />}
        </div>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
  return href ? <Link href={href} className="block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">{body}</Link> : body;
}
