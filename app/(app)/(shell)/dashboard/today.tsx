"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, CheckCheck, MessageSquareReply, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/components/app/page-header.tsx";
import StatCard from "@/components/app/stat-card.tsx";
import EmptyState from "@/components/app/empty-state.tsx";
import ErrorState from "@/components/app/error-state.tsx";
import VenueCard from "@/components/app/venue-card.tsx";
import VenueTrend from "@/components/app/venue-trend.tsx";
import MessageSheet, { type Target } from "./message-sheet.tsx";
import ReplySheet from "./reply-sheet.tsx";
import { post } from "./act.tsx";
import { OUTCOMES } from "@/lib/replies.ts";
import { changed, useDash } from "./use-dash.ts";
import type { DashData, VenueRow } from "./types.ts";
import { cn } from "cn";

// Today: a greeting with one plain sentence, four figures, today's three best venues with their
// one-tap actions, follow-ups due, the 14-day chart and your week. Data from /api/dashboard
// through useDash() (on activity and after changes).

function partOfDay() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
const s = (n: number, one: string, many: string) => (n === 1 ? one : many);

function summary(best: VenueRow[], data: DashData) {
  const ready = data.progress.drafted;
  const readyLine = ready ? `${ready} ${s(ready, "message is", "messages are")} written but not sent` : "";
  if (!best.length)
    return readyLine
      ? `No new venues today, and ${readyLine}.`
      : "No new venues need you today. We look for more every night.";
  const n = best.length;
  return `${n} ${s(n, "venue is", "venues are")} worth contacting today${readyLine ? `, and ${readyLine}` : ""}.`;
}

function encourage(best: VenueRow[], data: DashData) {
  const n = data.progress.contactedThisWeek;
  if (!n)
    return best[0]
      ? `You haven't contacted anyone this week. Start with ${best[0].company}.`
      : "You haven't contacted anyone this week.";
  return `You've contacted ${n} ${s(n, "venue", "venues")} this week. We'll show follow-ups here when they're due.`;
}

// The agency's venues in four plain stages, each a link to that stage in Progress.
const STAGES = [
  ["todo", "To contact", ["new", "drafted"], "bg-stage-todo"],
  ["contacted", "Contacted", ["contacted"], "bg-stage-contacted"],
  ["talking", "Talking", ["replied", "meeting"], "bg-stage-talking"],
  ["won", "Won", ["won"], "bg-stage-won"],
] as const;

function YourWeek({ data, best }: { data: DashData; best: VenueRow[] }) {
  const rows = STAGES.map(([key, label, statuses, dot]) => ({
    key,
    label,
    dot,
    n: data.pipeline.filter((l) => (statuses as readonly string[]).includes(l.status)).length,
  }));
  const most = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle>Your week</CardTitle>
        <CardDescription>Every venue you&rsquo;re working on, by stage.</CardDescription>
        <CardAction>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/progress">
              Progress <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li key={r.key}>
              <Link
                href={`/dashboard/progress?stage=${r.key}`}
                className="grid min-h-11 grid-cols-[7rem_1fr_2.5rem] items-center gap-3 rounded-md px-2 text-sm hover:bg-muted md:min-h-10"
                aria-label={`${r.label}: ${r.n} ${s(r.n, "venue", "venues")}. Open in Progress.`}
              >
                <span className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", r.dot)} aria-hidden="true" />
                  {r.label}
                </span>
                <svg
                  viewBox="0 0 100 4"
                  preserveAspectRatio="none"
                  className="h-1.5 w-full overflow-hidden rounded-full"
                  aria-hidden="true"
                >
                  <rect width="100" height="4" className="fill-muted" />
                  <rect width={(r.n / most) * 100} height="4" className="fill-foreground/60" />
                </svg>
                <span className="text-right font-medium tabular-nums">{r.n}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter className="border-t text-sm text-muted-foreground">{encourage(best, data)}</CardFooter>
    </Card>
  );
}

/** Where things stand with a venue that is due: "Contacted 3 days ago", "Wants rates, 1 day ago". */
function standing(l: VenueRow) {
  const ago = l.due ? `${l.due} ${s(l.due, "day", "days")} ago` : "today";
  const said = l.status === "contacted" ? undefined : l.replies?.at(-1)?.outcome;
  return said ? `${OUTCOMES[said].label}, ${ago}` : `Contacted ${ago}`;
}

function FollowUps({ rows, onMessage, onReply }: { rows: VenueRow[]; onMessage: (t: Target) => void; onReply: (t: Target) => void }) {
  if (!rows.length) return null;
  async function answered(l: VenueRow) {
    const ok = await post({ id: l.id, verb: "remind", days: 0 }).then((r) => r.ok).catch(() => false);
    if (!ok) toast.error("That didn’t go through. Try again in a moment.");
    changed();
  }
  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle>Time to follow up</CardTitle>
        <CardDescription>Venues that haven’t replied, or are waiting for you.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {rows.slice(0, 5).map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
              <Link href={`/dashboard/lead/${encodeURIComponent(l.id)}`} className="inline-flex min-h-11 min-w-0 flex-1 items-center font-medium hover:underline">
                {l.company}
              </Link>
              <span className="text-muted-foreground">
                {standing(l)}
              </span>
              <span className="flex flex-wrap gap-2 max-sm:w-full">
              {l.contact?.email && l.status !== "replied" && (
                <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => onMessage({ id: l.id, company: l.company })}>
                  Write a follow-up
                </Button>
              )}
              {l.status === "contacted" ? (
                <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => onReply({ id: l.id, company: l.company })}>
                  They replied
                </Button>
              ) : (
                <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => answered(l)}>
                  {l.status === "replied" ? "I’ve answered" : "Don’t remind me"}
                </Button>
              )}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
      {rows.length > 5 && <CardFooter className="border-t text-sm text-muted-foreground">And {rows.length - 5} more in Progress.</CardFooter>}
    </Card>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading today's venues">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-64 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}

export default function Today({ name = "" }: { name?: string }) {
  const { data, failed, reload } = useDash();
  const [hello, setHello] = useState("Hello");
  const [open, setOpen] = useState<Target | null>(null);
  const [replied, setReplied] = useState<Target | null>(null);
  useEffect(() => {
    setHello(partOfDay());
  }, []);

  const best = (data?.today ?? []).filter((l) => l.status === "new" || l.status === "drafted").slice(0, 3);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`${hello}${name ? `, ${name}` : ""}.`}
        description={data ? summary(best, data) : failed ? "" : "Getting today's venues…"}
      />

      {!data ? (
        failed ? (
          <ErrorState what="your venues" onRetry={reload} />
        ) : (
          <Loading />
        )
      ) : (
        <Board data={data} best={best} onMessage={setOpen} onReply={setReplied} />
      )}

      <MessageSheet target={open} profile={data?.profile} onClose={() => setOpen(null)} />
      <ReplySheet target={replied} onClose={() => setReplied(null)} onMessage={(t) => (setReplied(null), setOpen(t))} />
    </div>
  );
}

function Board({ data, best, onMessage, onReply }: { data: DashData; best: VenueRow[]; onMessage: (t: Target) => void; onReply: (t: Target) => void }) {
  const totals = data.trend.map((d) => d.hiring + d.new + d.event);
  const p = data.progress;
  const ready = data.today.filter((l) => l.status === "new" || l.status === "drafted").length;
  return (
    <>
      <section aria-label="Your figures" className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="New venues"
          value={data.found}
          icon={Building2}
          delta={
            totals.length > 1
              ? { value: totals[totals.length - 1] - totals[totals.length - 2], label: "since yesterday" }
              : undefined
          }
          spark={totals}
          note="Found in the last 24 hours"
          href="/dashboard/venues"
        />
        <StatCard
          label="Ready to contact"
          value={ready}
          icon={Send}
          note={
            data.researching
              ? `${data.researching} more once we find their details`
              : "Each has an email or a phone number"
          }
          href="/dashboard/venues"
        />
        <StatCard
          label="Contacted this week"
          value={p.contactedThisWeek}
          icon={CheckCheck}
          note={`${p.drafted} ${s(p.drafted, "message", "messages")} written, not sent`}
          href="/dashboard/progress?stage=contacted"
        />
        <StatCard
          label="Replies"
          value={p.replied}
          icon={MessageSquareReply}
          note={`${p.won} won so far`}
          href="/dashboard/progress?stage=talking"
        />
      </section>

      <section aria-labelledby="best-h" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="best-h" className="text-lg font-semibold tracking-tight">
            Today&rsquo;s best 3
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/venues">
              See all venues <ArrowRight />
            </Link>
          </Button>
        </div>
        {best.length ? (
          <div className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {best.map((l, i) => (
              <VenueCard
                key={l.id}
                surface="today"
                n={i + 1}
                lead={l}
                onMessage={() => onMessage({ id: l.id, company: l.company })}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            title="You're all caught up"
            icon={CheckCheck}
            action={
              <Button asChild variant="outline">
                <Link href="/dashboard/venues">Browse every venue</Link>
              </Button>
            }
          >
            We look for new venues every night. You can still browse every venue we&rsquo;ve found.
          </EmptyState>
        )}
      </section>

      <FollowUps rows={data.pipeline.filter((l) => l.due !== undefined)} onMessage={onMessage} onReply={onReply} />

      <div className="grid gap-4 lg:grid-cols-3">
        <VenueTrend days={data.trend} className="min-w-0 shadow-xs lg:col-span-2" />
        <YourWeek data={data} best={best} />
      </div>
    </>
  );
}
