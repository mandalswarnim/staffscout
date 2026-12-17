"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LeadMap } from "../map.tsx";
import VenueCard from "../venue-card.tsx";
import MessageSheet, { type Target } from "../message-sheet.tsx";
import { useDash } from "../use-dash.ts";
import { moveTo } from "../act.tsx";
import { kms, placeLine, SECTOR, STATUS_LABEL, telHref, whyNow } from "../format.ts";
import { nextStep } from "../next-step.ts";
import { km } from "@/lib/geo.ts";
import { IconAlert, IconList, IconMap } from "../../icons.tsx";
import type { Pt } from "@/lib/tiles.ts";
import type { VenueRow } from "../types.ts";

// Venues: every venue worth contacting, best first, as a list or on a map. Search, type, area and
// "has email" filters live in the address, so a filtered list can be bookmarked or shared.

const TYPES = [["all", "All types"], ["hotel", "Hotels"], ["restaurant", "Restaurants"], ["events", "Events"], ["security", "Security"]] as const;
const area = (l: VenueRow) => l.location.split(",")[0];

export default function VenuesView() {
  const { data, failed, reload } = useDash();
  const [open, setOpen] = useState<Target | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [me, setMe] = useState<Pt | null>(null);
  const [locating, setLocating] = useState("");
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const view = params.get("view") === "map" ? "map" : "list";
  const type = params.get("type") ?? "all";
  const where = params.get("area") ?? "all";
  const emailOnly = params.get("email") === "1";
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
    return [...(data?.today ?? []), ...(data?.venues ?? [])].filter((l) => !seen.has(l.id) && seen.add(l.id));
  }, [data]);
  const areas = useMemo(() => [...new Set(all.map(area))].sort(), [all]);
  const rows = all.filter((l) =>
    (type === "all" || l.sector === type) &&
    (where === "all" || area(l) === where) &&
    (!emailOnly || !!l.contact?.email) &&
    (!q || `${l.company} ${l.location}`.toLowerCase().includes(q.toLowerCase())),
  );
  const markers = rows.filter((l) => l.lat != null && l.lon != null).map((l) => ({ id: l.id, lat: l.lat!, lon: l.lon!, label: l.company, tag: String(rows.indexOf(l) + 1), selected: l.id === picked }));
  const pickedLead = rows.find((l) => l.id === picked);
  const distance = (l: VenueRow) => (me && l.lat != null && l.lon != null ? km(me, { lat: l.lat, lon: l.lon }) : undefined);

  function locate() {
    if (!navigator.geolocation) return setLocating("Your browser can't share your location.");
    setLocating("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lon: p.coords.longitude }); setLocating(""); },
      () => setLocating("Location is off. Allow it in your browser to see how far away each venue is."),
      { maximumAge: 300_000, timeout: 10_000 },
    );
  }

  const filters = type !== "all" || where !== "all" || emailOnly || q;
  return (
    <>
      <div className="toolbar">
        <form className="toolbar__search" role="search" onSubmit={(e) => { e.preventDefault(); set("q", query.trim(), ""); }}>
          <label htmlFor="venue-q" className="visually-hidden">Search venues</label>
          <input id="venue-q" type="search" name="q" placeholder="Search by name or area" value={query} onChange={(e) => { setQuery(e.target.value); if (!e.target.value) set("q", "", ""); }} />
          <button type="submit" className="button button--quiet">Search</button>
        </form>
        <div className="toolbar__filters">
          <label className="visually-hidden" htmlFor="venue-type">Type</label>
          <select id="venue-type" value={type} onChange={(e) => set("type", e.target.value, "all")}>
            {TYPES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <label className="visually-hidden" htmlFor="venue-area">Area</label>
          <select id="venue-area" value={where} onChange={(e) => set("area", e.target.value, "all")}>
            <option value="all">All areas</option>
            {areas.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <label className="toggle">
            <input type="checkbox" checked={emailOnly} onChange={(e) => set("email", e.target.checked ? "1" : "", "")} />
            Has email
          </label>
        </div>
        <div className="toolbar__view" role="group" aria-label="Show as">
          <button type="button" className="seg2" aria-pressed={view === "list"} onClick={() => set("view", "list", "list")}><IconList /> List</button>
          <button type="button" className="seg2" aria-pressed={view === "map"} onClick={() => set("view", "map", "list")}><IconMap /> Map</button>
        </div>
      </div>
      <div className="toolbar__meta">
        <p role="status">{data ? `${rows.length} ${rows.length === 1 ? "venue" : "venues"}` : " "}{filters ? "" : ", best first"}</p>
        {filters && <button type="button" className="button button--plain" onClick={() => { setQuery(""); router.replace(view === "map" ? `${path}?view=map` : path, { scroll: false }); }}>Clear filters</button>}
        <button type="button" className="button button--plain" onClick={locate}>{me ? "Update my location" : "Show how far away"}</button>
      </div>
      {locating && <p className="hint" role="status">{locating}</p>}

      {!data ? (
        failed ? (
          <div className="status-box" role="alert">
            <h3><IconAlert /> We couldn&rsquo;t load your venues</h3>
            <p>Check your internet and try again.</p>
            <button type="button" className="button button--quiet" onClick={reload}>Try again</button>
          </div>
        ) : (
          <div className="skel" aria-busy="true" aria-label="Loading venues"><span /><span /><span /><span /></div>
        )
      ) : !rows.length ? (
        <div className="status-box">
          <h3>{all.length ? "No venues match" : "No venues yet"}</h3>
          <p>{all.length ? "Try fewer filters, or clear them to see every venue." : "We look for venues that need staff every night. You can also ask StaffScout to search now."}</p>
        </div>
      ) : view === "list" ? (
        <ol className="vlist">
          {rows.map((l, i) => {
            const step = nextStep(l);
            const d = distance(l);
            return (
              <li key={l.id} className="vrow">
                <div className="vrow__main">
                  <h2 className="vrow__name"><span className="vrow__n">{i + 1}.</span> <Link href={`/dashboard/lead/${encodeURIComponent(l.id)}`}>{l.company}</Link></h2>
                  <p className="vrow__place">{placeLine(l)}{d != null ? `, ${kms(d)}` : ""}</p>
                  <p className="vrow__why">{whyNow(l)}</p>
                  {l.status !== "new" && <p className={`tag${l.status === "won" ? " tag--won" : l.status === "lost" ? " tag--lost" : l.status === "drafted" ? " tag--ready" : ""}`}>{STATUS_LABEL[l.status]}</p>}
                </div>
                <div className="vrow__act">
                  {step?.message ? (
                    <button type="button" className="button button--quiet" onClick={() => setOpen({ id: l.id, company: l.company })}>Send message</button>
                  ) : l.contact?.phone && (l.status === "new" || l.status === "drafted") ? (
                    <a className="button button--quiet" href={telHref(l.contact.phone)}>Call</a>
                  ) : step?.to ? (
                    <button type="button" className="button button--quiet" onClick={() => moveTo(l.id, step.to!)}>{step.label}</button>
                  ) : (
                    <Link className="button button--quiet" href={`/dashboard/lead/${encodeURIComponent(l.id)}`}>View</Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <section className="vmap" aria-label="Map of venues">
          <LeadMap markers={markers} me={me} onPick={setPicked} />
          {pickedLead ? (
            <VenueCard lead={pickedLead} onMessage={() => setOpen({ id: pickedLead.id, company: pickedLead.company })} onSkip={() => { moveTo(pickedLead.id, "lost"); setPicked(null); }} />
          ) : (
            <p className="hint">{markers.length ? "Tap a numbered pin to see the venue. The numbers match the list." : "None of these venues has a known place yet."}</p>
          )}
        </section>
      )}
      <MessageSheet target={open} profile={data?.profile} onClose={() => setOpen(null)} />
    </>
  );
}
