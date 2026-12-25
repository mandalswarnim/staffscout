"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { BASE } from "@/components/app/motion.ts";
import { BEZIER, useStill } from "@/components/app/draw-once.ts";
import { settle, SettleRow } from "@/components/app/settle.tsx";
import { useOpenVenue, VenueName } from "@/components/app/venue-name.tsx";
import { LeadMap } from "../map.tsx";
import VenueCard from "@/components/app/venue-card.tsx";
import MessageSheet, { type Target } from "../message-sheet.tsx";
import { useDash } from "../use-dash.ts";

import { kms, SECTOR, STAGE_OF, STAGE_LABEL, whyNow } from "../format.ts";

import { km } from "@/lib/geo.ts";
import ErrorState from "@/components/app/error-state.tsx";
import EmptyState from "@/components/app/empty-state.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Button } from "@/components/ui/button.tsx";
import ReplySheet from "../reply-sheet.tsx";
import LeadActions from "@/components/app/lead-actions.tsx";
import StageBadge from "@/components/app/stage-badge.tsx";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu.tsx";

import { Sheet, SheetHeader, SheetTitle, SheetTrigger, SheetContent, SheetClose } from "@/components/ui/sheet.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table.tsx";
import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import type { Pt } from "@/lib/tiles.ts";
import type { VenueRow } from "../types.ts";

// Venues: every venue worth contacting, best first, as a list or on a map. Search, type, area and
// stage filters live in the address, so a filtered list can be bookmarked or shared.

const TYPES = [
  ["all", "All types"],
  ["hotel", "Hotels"],
  ["restaurant", "Restaurants"],
  ["events", "Events"],
  ["security", "Security"],
  ["other", "Other"],
] as const;
const area = (l: VenueRow) => l.location.split(",")[0];
/** Beyond this many phone cards, they change places at once rather than drop frames. */
const LONG = 40;

const crossfade = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: BASE, ease: BEZIER },
};

export default function VenuesView() {
  const { data, failed, reload } = useDash();
  const openVenue = useOpenVenue();
  const still = useStill();
  const [open, setOpen] = useState<Target | null>(null);
  const [replied, setReplied] = useState<Target | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [me, setMe] = useState<Pt | null>(null);
  const [locating, setLocating] = useState("");
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const view = params.get("view") === "map" ? "map" : "list";
  const type = params.get("type") ?? "all";
  const where = params.get("area") ?? "all";
  const stage = params.get("stage") ?? "all";
  const q = params.get("q") ?? "";
  const [query, setQuery] = useState(q);
  const set = (k: string, v: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (v === fallback) next.delete(k);
    else next.set(k, v);
    router.replace(next.size ? `${path}?${next}` : path, { scroll: false });
  };

  // Today's best first, then anything from the member's own last search.
  const all = useMemo(() => {
    const seen = new Set<string>();
    return [...(data?.today ?? []), ...(data?.venues ?? [])].filter(
      (l) => l.contact?.email && !seen.has(l.id) && seen.add(l.id),
    );
  }, [data]);
  const areas = useMemo(() => [...new Set(all.map(area))].sort(), [all]);
  const rows = useMemo(
    () =>
      all.filter(
        (l) =>
          (type === "all" || l.sector === type) &&
          (where === "all" || area(l) === where) &&
          (stage === "all" || STAGE_OF[l.status] === stage) &&
          (!q || `${l.company} ${l.location}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [all, stage, type, where, q],
  );
  const markers = rows
    .filter((l) => l.lat != null && l.lon != null)
    .map((l) => ({
      id: l.id,
      lat: l.lat!,
      lon: l.lon!,
      label: l.company,
      tag: String(rows.indexOf(l) + 1),
      selected: l.id === picked,
    }));
  const pickedLead = rows.find((l) => l.id === picked);
  const distance = (l: VenueRow) =>
    me && l.lat != null && l.lon != null ? km(me, { lat: l.lat, lon: l.lon }) : undefined;

  function locate() {
    if (!navigator.geolocation) return setLocating("Your browser can't share your location.");
    setLocating("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setMe({ lat: p.coords.latitude, lon: p.coords.longitude });
        setLocating("");
      },
      () => setLocating("Location is off. Allow it in your browser to see how far away each venue is."),
      { maximumAge: 300_000, timeout: 10_000 },
    );
  }

  const url = (l: VenueRow) => "/dashboard/lead/" + encodeURIComponent(l.id);
  const modified = (e: React.MouseEvent) => e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
  const columns: ColumnDef<VenueRow>[] = [
    {
      id: "Venue",
      accessorKey: "company",
      enableHiding: false,
      cell: ({ row: { original: l } }) => (
        <Link
          className="font-medium hover:underline"
          href={url(l)}
          onClick={(e) => {
            if (!modified(e)) openVenue(l.id, "venues-table");
          }}
        >
          <VenueName id={l.id} surface="venues-table">
            {l.company}
          </VenueName>
        </Link>
      ),
    },
    { id: "Area", accessorFn: area },
    { id: "Type", accessorFn: (l) => SECTOR[l.sector] },
    { id: "Stage", accessorKey: "status", cell: ({ row }) => <StageBadge status={row.original.status} /> },
    {
      id: "Why now",
      accessorFn: (l) => whyNow(l),
      cell: ({ row }) => <div className="max-w-xs whitespace-normal">{whyNow(row.original)}</div>,
    },
    {
      id: "Actions",
      enableHiding: false,
      cell: ({ row }) => <LeadActions lead={row.original} onMessage={() => setOpen(row.original)} onReply={() => setReplied(row.original)} />,
    },
  ];
  if (me)
    columns.splice(2, 0, {
      id: "Distance",
      accessorFn: distance,
      cell: ({ row }) => {
        const d = distance(row.original);
        return d == null ? "—" : kms(d);
      },
    });
  const table = useReactTable({
    data: rows,
    columns,
    getRowId: (l) => l.id,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
  });
  useEffect(() => setQuery(q), [q]);
  const page = table.getState().pagination.pageIndex;
  useEffect(() => {
    table.setPageIndex(0);
  }, [q, type, stage, where, table]);
  useEffect(() => {
    if (page >= table.getPageCount() && page) table.lastPage();
  }, [rows, page, table]);
  const cardOrder = rows.map((l) => l.id).join();
  const rowOrder = table
    .getRowModel()
    .rows.map((r) => r.id)
    .join();
  const filters = (
    <>
      <form
        className="flex gap-2"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          set("q", query.trim(), "");
        }}
      >
        <Input
          aria-label="Search venues"
          placeholder="Name or area"
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!e.target.value) set("q", "", "");
          }}
        />
        <Button>Search</Button>
      </form>
      {(
        [
          ["type", type, TYPES],
          ["area", where, [["all", "All areas"], ...areas.map((a) => [a, a])]],
          ["stage", stage, [["all", "All stages"], ...Object.entries(STAGE_LABEL)]],
        ] as const
      ).map(([key, value, options]) => (
        <select
          className="max-w-full rounded-lg border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
          key={key}
          aria-label={key}
          value={value}
          onChange={(e) => set(key, e.target.value, "all")}
        >
          {options.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      ))}
    </>
  );
  return (
    <>
      <div className="hidden flex-wrap gap-2 md:flex">{filters}</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Sheet>
          <SheetTrigger asChild>
            <Button className="md:hidden" variant="outline">
              Search and filters
            </Button>
          </SheetTrigger>
          <SheetContent aria-describedby={undefined} className="gap-4 overflow-y-auto p-4">
            <SheetHeader>
              <SheetTitle>Search and filters</SheetTitle>
            </SheetHeader>
            {filters}
            <SheetClose asChild>
              <Button onClick={() => set("q", query.trim(), "")}>Show venues</Button>
            </SheetClose>
          </SheetContent>
        </Sheet>
        <span role="status">
          {rows.length} {rows.length === 1 ? "venue" : "venues"}
        </span>
        {(q || type !== "all" || stage !== "all" || params.has("email") || where !== "all") && (
          <Button variant="ghost" onClick={() => router.replace(view === "map" ? path + "?view=map" : path)}>
            Clear filters
          </Button>
        )}
        <Button variant="ghost" onClick={locate}>
          {me ? "Update my location" : "Show how far away"}
        </Button>
        <Button
          variant="outline"
          className="ml-auto"
          onClick={() => set("view", view === "map" ? "list" : "map", "list")}
        >
          {view === "map" ? "List" : "Map"}
        </Button>
        {view === "list" && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="hidden md:flex">
                Columns
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {table
                .getAllColumns()
                .filter((c) => c.getCanHide())
                .map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c.id}
                    checked={c.getIsVisible()}
                    onCheckedChange={(v) => c.toggleVisibility(v)}
                  >
                    {c.id}
                  </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <p role="status">{locating}</p>
      {!data ? (
        failed ? (
          <ErrorState what="venues" onRetry={reload} />
        ) : (
          <Skeleton className="h-64" />
        )
      ) : !rows.length ? (
        <EmptyState title={all.length ? "No venues match" : "No venues yet"}>
          {all.length ? "Try fewer filters." : "Venues appear here once we find an email address."}
        </EmptyState>
      ) : (
        <div className="relative">
          <AnimatePresence initial={false} mode="popLayout">
            {/* space-y-5 keeps the gaps these had as children of the page. */}
            <motion.div key={view} className="space-y-5" {...(still ? {} : crossfade)}>
              {view === "list" ? (
                <>
                <div className="relative isolate grid gap-3 md:hidden">
                  <AnimatePresence initial={false} mode="popLayout">
                    {rows.map((l, i) => (
                      <motion.div key={l.id} {...settle(cardOrder, !still && rows.length <= LONG)}>
                        {distance(l) != null && <p className="text-sm">{kms(distance(l)!)}</p>}
                        <VenueCard surface="venues-cards" n={i + 1} lead={l} onMessage={() => setOpen(l)} onReply={() => setReplied(l)} />
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
                <div className="isolate hidden rounded-xl border bg-card md:block">
                  <Table>
                    <TableHeader>
                      {table.getHeaderGroups().map((g) => (
                        <TableRow key={g.id}>
                          {g.headers.map(({ column: c }) => (
                            <TableHead
                              key={c.id}
                              aria-sort={
                                c.getIsSorted() === "asc" ? "ascending" : c.getIsSorted() ? "descending" : "none"
                              }
                            >
                              {c.getCanSort() ? (
                                <Button variant="ghost" onClick={c.getToggleSortingHandler()}>
                                  {c.id} {c.getIsSorted() === "asc" ? "↑" : c.getIsSorted() ? "↓" : "↕"}
                                </Button>
                              ) : (
                                c.id
                              )}
                            </TableHead>
                          ))}
                        </TableRow>
                      ))}
                    </TableHeader>
                    <TableBody>
                      {/* A new page replaces the rows at once. */}
                      <AnimatePresence key={page} initial={false} mode="popLayout">
                        {table.getRowModel().rows.map((r) => (
                          <SettleRow
                            key={r.id}
                            {...settle(rowOrder, !still)}
                            className="cursor-pointer bg-card"
                            onClick={(e: React.MouseEvent) => {
                              if (e.currentTarget.contains(e.target as Node) && !(e.target as Element).closest("button,a")) {
                                if (!modified(e)) openVenue(r.original.id, "venues-table");
                                router.push(url(r.original));
                              }
                            }}
                          >
                            {r.getVisibleCells().map((c) => (
                              <TableCell className="px-4 py-3" key={c.id}>
                                {flexRender(c.column.columnDef.cell, c.getContext())}
                              </TableCell>
                            ))}
                          </SettleRow>
                        ))}
                      </AnimatePresence>
                    </TableBody>
                  </Table>
                  <div className="flex items-center justify-end gap-3 border-t p-3 text-sm">
                    Page {page + 1} of {table.getPageCount()}
                    <Button
                      variant="outline"
                      disabled={!table.getCanPreviousPage()}
                      onClick={() => table.previousPage()}
                    >
                      Previous
                    </Button>
                    <Button variant="outline" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
                      Next
                    </Button>
                  </div>
                </div>
                </>
              ) : (
              <section className="space-y-4" aria-label="Map of venues">
                <LeadMap markers={markers} me={me} onPick={setPicked} />
                {pickedLead ? (
                  <VenueCard
                    surface="venues-cards"
                    lead={pickedLead}
                    onMessage={() => setOpen({ id: pickedLead.id, company: pickedLead.company })}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {markers.length
                      ? "Tap a numbered pin to see the venue."
                      : "None of these venues has a known place yet."}
                  </p>
                )}
              </section>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
      <MessageSheet target={open} profile={data?.profile} onClose={() => setOpen(null)} />
      <ReplySheet target={replied} onClose={() => setReplied(null)} onMessage={(t) => (setReplied(null), setOpen(t))} />
    </>
  );
}
