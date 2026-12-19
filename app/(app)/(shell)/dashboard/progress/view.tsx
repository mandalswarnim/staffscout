"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import MessageSheet, { type Target } from "../message-sheet.tsx";
import { useDash } from "../use-dash.ts";
import { moveTo } from "../act.tsx";
import { placeLine } from "../format.ts";
import ErrorState from "@/components/app/error-state.tsx";
import EmptyState from "@/components/app/empty-state.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Button } from "@/components/ui/button.tsx";
import LeadActions from "@/components/app/lead-actions.tsx";
import StageBadge from "@/components/app/stage-badge.tsx";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu.tsx";

import { Card as Panel } from "@/components/ui/card.tsx";
import { followUpDue } from "@/lib/followup.ts";
import { toast } from "sonner";
import type { VenueRow } from "../types.ts";

// Progress: every venue the agency is working on, in four plain stages. The stored statuses stay
// the same; New and Drafted show as To contact, Replied and Meeting as Talking, Won and Lost as Done.

type Status = VenueRow["status"];
const COLUMNS = [
  { key: "todo", label: "To contact", has: ["new", "drafted"] },
  { key: "contacted", label: "Contacted", has: ["contacted"] },
  { key: "talking", label: "Talking", has: ["replied", "meeting"] },
  { key: "done", label: "Done", has: ["won", "lost"] },
] as const;
type Col = (typeof COLUMNS)[number]["key"];
const MOVES: [Status, string][] = [
  ["new", "To contact"],
  ["contacted", "Contacted"],
  ["replied", "Talking: replied"],
  ["meeting", "Talking: meeting booked"],
  ["won", "Won"],
  ["lost", "Not now"],
];

function Card({ l, onMove, onMessage }: { l: VenueRow; onMove: (s: Status) => void; onMessage: () => void }) {
  return (
    <li>
      <Panel className="gap-3 p-4 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <Link
            className="font-semibold wrap-anywhere hover:underline max-md:min-h-11"
            href={"/dashboard/lead/" + encodeURIComponent(l.id)}
          >
            {l.company}
          </Link>
          <LeadActions lead={l} onMessage={onMessage} />
        </div>
        <p className="text-sm text-muted-foreground">{placeLine(l)}</p>
        {followUpDue(l) != null && <strong className="text-sm">Follow-up due</strong>}
        <div className="flex items-center justify-between">
          <StageBadge status={l.status} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" aria-label={"Move " + l.company + " to another stage"}>
                Move to…
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {MOVES.filter(([s]) => s !== l.status && !(s === "new" && l.status === "drafted")).map(
                ([s, label]) => (
                  <DropdownMenuItem key={s} onSelect={() => onMove(s)}>
                    {label}
                  </DropdownMenuItem>
                ),
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Panel>
    </li>
  );
}
export default function ProgressView() {
  const { data, failed, reload } = useDash();
  const [open, setOpen] = useState<Target | null>(null);
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const asked = params.get("stage");
  const picked: Col = (COLUMNS.find((c) => c.key === asked || (asked === "won" && c.key === "done"))?.key ??
    "todo") as Col;

  useEffect(() => {
    if (asked && data)
      document.getElementById("col-" + picked)?.scrollIntoView({ inline: "start", block: "nearest" });
  }, [asked, picked, !!data]);
  async function move(l: VenueRow, status: Status) {
    if (!(await moveTo(l.id, status))) toast.error("Couldn’t move this venue. Try again.");
  }
  if (!data) return failed ? <ErrorState what="progress" onRetry={reload} /> : <Skeleton className="h-64" />;
  if (!data.pipeline.length)
    return (
      <EmptyState
        title="No venues here yet"
        action={
          <Button asChild>
            <Link href="/dashboard/venues">Find venues</Link>
          </Button>
        }
      >
        Send a message to start tracking a venue.
      </EmptyState>
    );
  const inCol = (c: (typeof COLUMNS)[number]) =>
    data.pipeline.filter((l) => (c.has as readonly string[]).includes(l.status));
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant={!asked ? "default" : "outline"} onClick={() => router.replace(path)}>
          All stages
        </Button>
        {COLUMNS.map((c) => (
          <Button
            key={c.key}
            variant={asked && picked === c.key ? "default" : "outline"}
            onClick={() => router.replace(path + "?stage=" + c.key)}
          >
            {c.label}
          </Button>
        ))}
      </div>
      <div className="flex snap-x gap-4 overflow-x-auto pb-4">
        {COLUMNS.filter((c) => !asked || c.key === picked).map((c) => {
          const items = inCol(c);
          return (
            <section
              key={c.key}
              id={"col-" + c.key}
              className="min-w-64 flex-1 snap-start rounded-xl bg-muted/60 p-3 max-md:min-w-[85%]"
            >
              <h2 className="mb-3 flex justify-between font-semibold">
                {c.label}
                <span>{items.length}</span>
              </h2>
              <ul className={asked ? "grid gap-3 md:grid-cols-2 xl:grid-cols-3" : "grid gap-3"}>
                {items.map((l) => (
                  <Card key={l.id} l={l} onMove={(s) => move(l, s)} onMessage={() => setOpen(l)} />
                ))}
              </ul>
              {!items.length && <p className="text-sm text-muted-foreground">No venues here.</p>}
            </section>
          );
        })}
      </div>
      <MessageSheet target={open} profile={data.profile} onClose={() => setOpen(null)} />
    </>
  );
}
