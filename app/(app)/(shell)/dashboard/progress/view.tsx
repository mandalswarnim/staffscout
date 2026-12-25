"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { MessageSquareReply } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import MessageSheet, { type Target } from "../message-sheet.tsx";
import ReplySheet from "../reply-sheet.tsx";
import { useDash } from "../use-dash.ts";
import { moveTo } from "../act.tsx";
import { placeLine } from "../format.ts";
import { applyMoves, createMover } from "@/components/app/board-moves.ts";
import { useStill } from "@/components/app/draw-once.ts";
import { fadeOut, glide } from "@/components/app/settle.tsx";
import { useOpenVenue, VenueName } from "@/components/app/venue-name.tsx";
import { cn } from "cn";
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
const columnOf = (l: VenueRow) => COLUMNS.find((c) => (c.has as readonly string[]).includes(l.status))?.key;

function Card({ l, onMove, onMessage, onReply }: { l: VenueRow; onMove: (s: Status) => void; onMessage: () => void; onReply: () => void }) {
  const openVenue = useOpenVenue();
  return (
      <Panel className="gap-3 p-4 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <Link
            className="font-semibold wrap-anywhere hover:underline max-md:min-h-11"
            href={"/dashboard/lead/" + encodeURIComponent(l.id)}
            onClick={(e) => {
              if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) openVenue(l.id, "progress");
            }}
          >
            <VenueName id={l.id} surface="progress">
              {l.company}
            </VenueName>
          </Link>
          <LeadActions lead={l} onMessage={onMessage} onReply={onReply} />
        </div>
        <p className="text-sm text-muted-foreground">{placeLine(l)}</p>
        {followUpDue(l) != null && <strong className="text-sm">{l.status === "contacted" ? "Follow-up due" : "Time to check in"}</strong>}
        {l.status === "contacted" && (
          <Button type="button" size="sm" variant="secondary" className="self-start max-md:h-11" onClick={onReply}>
            <MessageSquareReply /> They replied
          </Button>
        )}
        <div className="flex items-center justify-between">
          <StageBadge status={l.status} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                data-control="move"
                aria-label={"Move " + l.company + " to another stage"}
              >
                Move to…
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {MOVES.filter(([s]) => s !== l.status && !(s === "new" && l.status === "drafted")).map(
                ([s, label]) => (
                  // Radix redraws at once inside onSelect. Moving just after lets the menu close first,
                  // so it can't pull focus back from the card.
                  <DropdownMenuItem key={s} onSelect={() => queueMicrotask(() => onMove(s))}>
                    {label}
                  </DropdownMenuItem>
                ),
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Panel>
  );
}
export default function ProgressView() {
  const { data, failed, reload, setData } = useDash();
  const still = useStill();
  const [mover] = useState(() =>
    createMover(moveTo, (id, status) => {
      setData((d) => d && { ...d, pipeline: applyMoves(d.pipeline, new Map([[id, status]])) });
      void reload();
    }),
  );
  const moves = useSyncExternalStore(mover.subscribe, mover.read, mover.read);
  const pipeline = applyMoves(data?.pipeline ?? [], moves);
  // Which venues sit in which column, and which have just changed column.
  const order = pipeline.map((l) => l.id + ":" + columnOf(l)).join();
  const [seen, setSeen] = useState({ order: "", at: new Map<string, string | undefined>(), moved: new Set<string>() });
  if (order !== seen.order) {
    const at = new Map(pipeline.map((l) => [l.id, columnOf(l)]));
    const moved = [...at].filter(([id, col]) => seen.at.has(id) && seen.at.get(id) !== col).map(([id]) => id);
    setSeen({ order, at, moved: new Set(moved) });
  }
  const board = useRef<HTMLDivElement>(null);
  const spot = useRef<{ id: string; control: number; row: number } | null>(null);
  const byKey = useRef(false);
  const [open, setOpen] = useState<Target | null>(null);
  const [replied, setReplied] = useState<Target | null>(null);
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
  // A card that changes column is a new element, so put keyboard focus back where it was.
  useEffect(() => {
    const was = spot.current;
    const root = board.current;
    if (!was || !root || !seen.moved.has(was.id)) return;
    const now = document.activeElement;
    if (now && now !== document.body && !now.closest('[inert], [role="menu"]')) return;
    const cards = [...root.querySelectorAll<HTMLElement>("li[data-card]:not([inert])")];
    const same = cards.find((c) => c.dataset.card === was.id);
    const target = same
      ? same.querySelectorAll<HTMLElement>("a[href], button")[was.control]
      : // It has left this view: go to the card now in its place, or to the stage buttons.
        (cards[Math.min(was.row, cards.length - 1)]?.querySelector<HTMLElement>('[data-control="move"]') ??
        document.querySelector<HTMLElement>("[data-picked]"));
    target?.focus({ preventScroll: !byKey.current });
  }, [seen]);
  function remember(target: Element) {
    if (!board.current?.contains(target)) return;
    const card = target.closest<HTMLElement>("li[data-card]");
    spot.current = card && {
      id: card.dataset.card!,
      control: [...card.querySelectorAll("a[href], button")].indexOf(target),
      row: [...card.parentElement!.children].indexOf(card),
    };
  }
  async function move(l: VenueRow, status: Status) {
    if (!(await mover.move(l.id, status))) toast.error("Couldn’t move this venue. Try again.");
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
  const inCol = (c: (typeof COLUMNS)[number]) => pipeline.filter((l) => columnOf(l) === c.key);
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
            data-picked={asked && picked === c.key ? "" : undefined}
            onClick={() => router.replace(path + "?stage=" + c.key)}
          >
            {c.label}
          </Button>
        ))}
      </div>
      <LayoutGroup>
        <motion.div
          layoutScroll
          ref={board}
          className="flex snap-x gap-4 overflow-x-auto overflow-y-hidden pb-4"
          onFocus={(e) => remember(e.target)}
          onKeyDownCapture={() => (byKey.current = true)}
          onPointerDownCapture={() => (byKey.current = false)}
        >
          {COLUMNS.filter((c) => !asked || c.key === picked).map((c) => {
            const items = inCol(c);
            const cards = items.map((l) => (
              // Across the board a moved card glides; in one stage's view it fades out.
              <motion.li
                key={l.id}
                data-card={l.id}
                className={cn("relative", seen.moved.has(l.id) && "z-10")}
                layout={still ? false : "position"}
                layoutId={still || asked ? undefined : l.id}
                layoutCrossfade={false}
                layoutDependency={order}
                exit={still ? undefined : fadeOut}
                transition={glide}
              >
                <Card l={l} onMove={(s) => move(l, s)} onMessage={() => setOpen(l)} onReply={() => setReplied(l)} />
              </motion.li>
            ));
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
                <ul className={cn("relative isolate grid gap-3", asked && "md:grid-cols-2 xl:grid-cols-3")}>
                  {asked ? (
                    <AnimatePresence initial={false} mode="popLayout">
                      {cards}
                    </AnimatePresence>
                  ) : (
                    cards
                  )}
                </ul>
                {!items.length && <p className="text-sm text-muted-foreground">No venues here.</p>}
              </section>
            );
          })}
        </motion.div>
      </LayoutGroup>
      <MessageSheet target={open} profile={data.profile} onClose={() => setOpen(null)} />
      <ReplySheet target={replied} onClose={() => setReplied(null)} onMessage={(t) => (setReplied(null), setOpen(t))} />
    </>
  );
}
