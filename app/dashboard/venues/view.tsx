"use client";
import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Leads from "../leads.tsx";
import LeadCard from "../lead-card.tsx";
import { LeadMap } from "../map.tsx";
import { useDash } from "../use-dash.ts";
import { Reply, useAct } from "../act.tsx";

export default function VenuesView() {
  const { data, failed, reload } = useDash();
  const { busy, reply, setReply, onAct } = useAct();
  const [picked, setPicked] = useState<string | null>(null);
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const view = params.get("view") === "map" ? "map" : "list";
  const sector = params.get("sector") ?? "all";
  const list = params.get("list") === "search" ? "search" : "today";
  const setParam = (k: string, v: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (v === fallback) next.delete(k);
    else next.set(k, v);
    router.replace(next.size ? `${path}?${next}` : path, { scroll: false });
  };
  const source = list === "search" ? data?.venues ?? [] : data?.today ?? [];
  const rows = sector === "all" ? source : source.filter((v) => v.sector === sector);
  const markers = useMemo(
    () => rows.filter((l) => l.lat != null && l.lon != null).map((l) => ({ id: l.id, lat: l.lat!, lon: l.lon!, label: l.company, score: l.score, selected: l.id === picked })),
    [rows, picked],
  );
  const pickedLead = rows.find((l) => l.id === picked);
  return (
    <div className="wrap">
      <div className="pagehead">
        <div><h1>Venues</h1><p>London venues that need staff now, best first.</p></div>
        <div className="actions">
          <button type="button" className="button button--quiet" aria-pressed={view === "list"} onClick={() => setParam("view", "list", "list")}>List</button>
          <button type="button" className="button button--quiet" aria-pressed={view === "map"} onClick={() => setParam("view", "map", "list")}>Map</button>
        </div>
      </div>
      <Reply text={reply} onClose={() => setReply("")} />
      {view === "list" ? (
        <Leads
          data={data} failed={failed} rows={rows} list={list} sector={sector} distance={() => undefined} busy={busy} onRetry={reload}
          setList={(l) => setParam("list", l, "today")} setSector={(s) => setParam("sector", s, "all")} onAct={onAct}
        />
      ) : (
        <section aria-label="Map">
          <LeadMap markers={markers} me={null} onPick={setPicked} />
          {pickedLead ? (
            <LeadCard lead={pickedLead} busy={busy?.id === pickedLead.id ? busy.verb : null} onAct={(v) => onAct(pickedLead.id, v)} />
          ) : (
            <p className="note">{markers.length ? "Tap a pin to see the venue." : "No venues with a known place in this list yet."}</p>
          )}
        </section>
      )}
    </div>
  );
}
