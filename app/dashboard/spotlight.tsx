"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { LeadMap } from "./map.tsx";
import { SECTOR, telHref } from "./format.ts";
import { whoToAsk } from "@/lib/people.ts";
import type { VenueRow, Verb } from "./types.ts";

// Today's best three, larger, with one map showing where they are.
export default function Spotlight({ leads, busy, onAct }: { leads: VenueRow[]; busy: { id: string; verb: Verb } | null; onAct: (id: string, verb: Verb) => void }) {
  const top = leads.slice(0, 3);
  const [picked, setPicked] = useState<string | null>(null);
  const markers = useMemo(
    () => top.map((l, i) => ({ l, tag: String(i + 1) })).filter(({ l }) => l.lat != null && l.lon != null).map(({ l, tag }) => ({ id: l.id, lat: l.lat!, lon: l.lon!, label: l.company, score: l.score, tag, selected: l.id === picked })),
    [top, picked],
  );
  if (!top.length) return null;
  return (
    <section className="spot" aria-labelledby="spot-h">
      <div className="section-head"><h2 id="spot-h">Today&rsquo;s best 3</h2></div>
      <div className="spot__grid">
        <ol className="spot__list">
          {top.map((l, i) => {
            const who = whoToAsk(l.people)[0];
            const area = l.location.split(",")[0];
            return (
              <li key={l.id} className={`spot__card${picked === l.id ? " spot__card--on" : ""}`}>
                <div className="spot__top">
                  <span className="spot__rank fig">{i + 1}</span>
                  <div className="spot__name">
                    <Link className="textlink" href={`/dashboard/lead/${encodeURIComponent(l.id)}`}>{l.company}</Link>
                    <p className="spot__meta">{SECTOR[l.sector]} · {area}</p>
                  </div>
                  <span className={`score-badge${l.score >= 60 ? " score-badge--hot" : ""} fig`}>{l.score}</span>
                </div>
                <p className="spot__why">{l.why}</p>
                <p className="spot__who">{who ? <>Ask for <b>{who.name}</b>, {who.role}</> : <>Ask for the <b>General Manager</b></>}</p>
                <div className="spot__actions">
                  {l.contact?.phone
                    ? <a className="btn btn--card" href={telHref(l.contact.phone)}>Call</a>
                    : <button type="button" className="btn btn--card" disabled={!!busy} aria-busy={busy?.id === l.id && busy.verb === "call"} onClick={() => onAct(l.id, "call")}>Find number</button>}
                  <button type="button" className="btn btn--ink" disabled={!!busy} aria-busy={busy?.id === l.id && busy.verb === "pitch"} onClick={() => onAct(l.id, "pitch")}>
                    {busy?.id === l.id && busy.verb === "pitch" ? "Writing…" : "Pitch"}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
        {markers.length > 0 && <div className="spot__map"><LeadMap markers={markers} me={null} onPick={setPicked} /></div>}
      </div>
    </section>
  );
}
