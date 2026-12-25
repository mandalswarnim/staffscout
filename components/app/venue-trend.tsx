"use client";
import { useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Day } from "@/lib/overview.ts";
import { CSS_BEZIER, DRAW, useDrawOnce } from "./draw-once.ts";

// Venues that need staff, per day for the last 14 days, split by why: hiring, a new opening, or
// events coming up. A stacked area chart after the template's, with a tooltip and legend, and the
// same numbers as a table. Series colours are the first three --chart slots, in this fixed order.

const config = {
  hiring: { label: "Hiring", color: "var(--chart-1)" },
  new: { label: "Opening or change", color: "var(--chart-2)" },
  event: { label: "Events", color: "var(--chart-3)" },
} satisfies ChartConfig;
const KEYS = ["hiring", "new", "event"] as const;

const total = (d: Day) => d.hiring + d.new + d.event;
const short = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const tableDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const long = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });


function TrendChart({ days, sum }: { days: Day[]; sum: number }) {
  const [draw, done] = useDrawOnce("venue-trend");
  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full md:h-72" role="img" aria-label={`Venues that may need staff over the last ${days.length} days: ${sum} in all. Switch to Table for the numbers.`}>
      <AreaChart data={days} margin={{ top: 4, left: -16, right: 8 }}>
        <CartesianGrid vertical={false} strokeOpacity={0.6} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={(v: string) => (v === days[days.length - 1]?.day ? "Today" : short(v))} />
        <YAxis tickLine={false} axisLine={false} tickMargin={4} width={40} allowDecimals={false} />
        <ChartTooltip cursor={{ strokeOpacity: 0.4 }} content={<ChartTooltipContent indicator="dot" labelFormatter={(v) => long(String(v))} />} />
        <ChartLegend verticalAlign="top" itemSorter={null} content={<ChartLegendContent className="mb-4 justify-end" />} />
        {KEYS.map((k) => (
          <Area key={k} dataKey={k} type="monotone" stackId="a" stroke={`var(--color-${k})`} strokeWidth={2} fill={`var(--color-${k})`} fillOpacity={0.14} dot={false} activeDot={{ r: 4 }} isAnimationActive={draw ? "auto" : false} animationDuration={DRAW * 1000} animationEasing={CSS_BEZIER} onAnimationEnd={done} />
        ))}
      </AreaChart>
    </ChartContainer>
  );
}

export default function VenueTrend({ days, className }: { days: Day[]; className?: string }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const sum = days.reduce((n, d) => n + total(d), 0);
  const empty = sum === 0;
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Venues that may need staff</CardTitle>
        <CardDescription>By day, over the last {days.length} days. {sum} in all.</CardDescription>
        <CardAction>
          <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(v) => v && setView(v as "chart" | "table")} aria-label="Show as">
            <ToggleGroupItem value="chart" className="px-3">Chart</ToggleGroupItem>
            <ToggleGroupItem value="table" className="px-3">Table</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent>
        {view === "chart" ? (
          empty ? (
            <p className="flex h-64 items-center justify-center rounded-lg border border-dashed px-6 text-center text-sm text-muted-foreground">
              Nothing in the last {days.length} days yet. The nightly collection fills this in.
            </p>
          ) : (
            <TrendChart days={days} sum={sum} />
          )
        ) : (
          <div className="max-h-72 overflow-auto rounded-lg border">
            <Table>
              <TableHeader className="sticky top-0 bg-background">
                <TableRow>
                  <TableHead>Day</TableHead>
                  {KEYS.map((k) => <TableHead key={k} className="text-right">{k === "new" ? "New" : config[k].label}</TableHead>)}
                  <TableHead className="text-right">All</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...days].reverse().map((d) => (
                  <TableRow key={d.day}>
                    <TableCell className="font-medium">{tableDay(d.day)}</TableCell>
                    {KEYS.map((k) => <TableCell key={k} className="text-right tabular-nums">{d[k]}</TableCell>)}
                    <TableCell className="text-right font-medium tabular-nums">{total(d)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
