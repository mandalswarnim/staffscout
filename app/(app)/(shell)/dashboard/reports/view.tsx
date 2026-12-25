"use client";
import ErrorState from "@/components/app/error-state.tsx";
import EmptyState from "@/components/app/empty-state.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import VenueTrend from "@/components/app/venue-trend.tsx";
import StatCard from "@/components/app/stat-card.tsx";
import { Card } from "@/components/ui/card.tsx";
import { ENOUGH_FOR_RATE, type ReplyStats, type Row } from "@/lib/replies.ts";
import { useDash } from "../use-dash.ts";
import { whoToAsk } from "@/lib/people.ts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
} from "@/components/ui/chart.tsx";
import { BarChart, Bar, XAxis, YAxis } from "recharts";
import { CSS_BEZIER, DRAW, useDrawOnce } from "@/components/app/draw-once.ts";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs.tsx";
import { Table, TableBody, TableRow, TableCell, TableHead, TableHeader } from "@/components/ui/table.tsx";

function WeekChart({ rows }: { rows: { label: string; count: number }[] }) {
  const [draw, done] = useDrawOnce("week-chart");
  return (
    <ChartContainer
      className="h-64 w-full"
      config={{ count: { label: "Venues", color: "var(--chart-1)" } }}
    >
      <BarChart data={rows} layout="vertical" accessibilityLayer>
        <XAxis type="number" allowDecimals={false} />
        <YAxis type="category" width={115} dataKey="label" tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar
          dataKey="count"
          fill="var(--color-count)"
          radius={4}
          isAnimationActive={draw ? "auto" : false}
          animationDuration={DRAW * 1000}
          animationEasing={CSS_BEZIER}
          onAnimationEnd={done}
        />
      </BarChart>
    </ChartContainer>
  );
}
/** Counts first. A percentage appears only once there are enough messages for it to mean something. */
function Counts({ caption, head, rows }: { caption: string; head: string; rows: Row[] }) {
  return (
    <Table>
      <caption className="caption-top pb-2 text-left font-medium">{caption}</caption>
      <TableHeader>
        <TableRow>
          <TableHead>{head}</TableHead>
          <TableHead className="text-right">Sent</TableHead>
          <TableHead className="text-right">Replies</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.key}>
            <TableCell className="whitespace-normal">{r.label}</TableCell>
            <TableCell className="text-right tabular-nums">{r.sent}</TableCell>
            <TableCell className="text-right tabular-nums">
              {r.replied}
              {r.sent >= ENOUGH_FOR_RATE && ` (${Math.round((100 * r.replied) / r.sent)}%)`}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Replies({ stats: r }: { stats: ReplyStats }) {
  return (
    <Card className="gap-5 px-5 shadow-xs">
      <div className="space-y-1">
        <h2 className="font-semibold">Replies to your messages</h2>
        <p className="text-sm text-muted-foreground">
          {r.sent
            ? `${r.replied} of ${r.sent} ${r.sent === 1 ? "message" : "messages"} got a reply.${r.sent < ENOUGH_FOR_RATE ? " That’s too few to say what works best yet." : ""}`
            : "Mark messages as sent, then tap “They replied” when a venue answers, and you’ll see here which ones work."}
        </p>
      </div>
      {r.sent > 0 && (
        <div className="grid gap-6 md:grid-cols-2">
          <Counts caption="Why you wrote" head="Reason" rows={r.byReason} />
          <Counts caption="Which message" head="Message" rows={r.byStep} />
        </div>
      )}
      {r.outcomes.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">What they said</h3>
          <ul className="flex flex-wrap gap-2 text-sm">
            {r.outcomes.map((o) => (
              <li key={o.key} className="rounded-md border px-2.5 py-1">
                {o.label}: <b className="tabular-nums">{o.count}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export default function Reports() {
  const { data, failed, reload } = useDash();
  if (!data) return failed ? <ErrorState what="reports" onRetry={reload} /> : <Skeleton className="h-64" />;
  const { today, progress: p } = data;
  const rows = [
    { label: "Drafts ready", count: p.drafted },
    { label: "Contacted in 7 days", count: p.contactedThisWeek },
    { label: "Replies, meetings and wins", count: p.replied },
    { label: "Won", count: p.won },
  ];
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="New venues" value={data.found} note="Found in the last 24 hours" />
        <StatCard
          label="Named contacts"
          value={today.filter((l) => whoToAsk(l.people).length).length + " of " + today.length}
          note="Venues ready to contact"
        />
        <StatCard label="Venues in progress" value={data.pipeline.length} note={p.drafted + " written, not sent"} />
        <StatCard label="Won" value={p.won} note={p.replied + " replied so far"} />
      </div>
      {data.pipeline.length > 0 && data.replies && <Replies stats={data.replies} />}
      <VenueTrend days={data.trend} />
      {!data.pipeline.length ? (
        <EmptyState title="No progress yet">Contact a venue to start tracking replies and wins.</EmptyState>
      ) : (
        <Card className="px-5 shadow-xs">
          <Tabs defaultValue="chart">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Your week</h2>
              <TabsList>
                <TabsTrigger value="chart">Chart</TabsTrigger>
                <TabsTrigger value="table">Table</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="chart">
              <WeekChart rows={rows} />
            </TabsContent>
            <TabsContent value="table">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Activity</TableHead>
                    <TableHead>Venues</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.label}>
                      <TableCell className="whitespace-normal">{r.label}</TableCell>
                      <TableCell>{r.count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>
          </Tabs>
        </Card>
      )}
    </>
  );
}
