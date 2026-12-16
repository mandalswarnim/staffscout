"use client";
import { Fragment } from "react";
import LeadCard from "./lead-card.tsx";
import { Empty, Failed, Loading } from "./states.tsx";
import type { DashData, VenueRow, Verb } from "./types.ts";

export const SECTORS = [
  ["all", "All"],
  ["hotel", "Hotels"],
  ["restaurant", "Restaurants"],
  ["events", "Events"],
  ["security", "Security"],
] as const;

type Props = {
  data: DashData | null;
  failed: boolean;
  rows: VenueRow[];
  list: "today" | "search";
  sector: string;
  setList: (l: "today" | "search") => void;
  setSector: (s: string) => void;
  distance: (l: VenueRow) => number | undefined;
  busy: { id: string; verb: Verb } | null;
  onAct: (id: string, verb: Verb) => void;
  onRetry: () => void;
};

export default function Leads({ data, failed, rows, list, sector, setList, setSector, distance, busy, onAct, onRetry }: Props) {
  return (
    <section aria-labelledby="leads-h">
      <div className="section-head">
        <h2 id="leads-h" className="visually-hidden">Leads</h2>
        <fieldset className="seg">
          <legend>Which list</legend>
          {([["today", "Best today"], ["search", "Your last search"]] as const).map(([v, label]) => (
            <Fragment key={v}>
              <input type="radio" name="list" id={`list-${v}`} value={v} checked={list === v} onChange={() => setList(v)} />
              <label htmlFor={`list-${v}`}>{label}</label>
            </Fragment>
          ))}
        </fieldset>
        <fieldset className="seg">
          <legend>Sector</legend>
          {SECTORS.map(([v, label]) => (
            <Fragment key={v}>
              <input type="radio" name="sector" id={`sector-${v}`} value={v} checked={sector === v} onChange={() => setSector(v)} />
              <label htmlFor={`sector-${v}`}>{label}</label>
            </Fragment>
          ))}
        </fieldset>
      </div>
      {!data ? (
        failed ? <Failed what="venues" onRetry={onRetry} /> : <Loading />
      ) : rows.length === 0 ? (
        list === "search" && data.venues.length === 0 ? (
          <Empty title="No search yet" body={<>Send <b>hotels hiring chefs</b> in the chat and your list lands here.</>} />
        ) : list === "today" && data.today.length === 0 ? (
          <Empty title="No venues collected yet" body="The nightly collection hasn't run yet. Search in the chat to find venues now." />
        ) : (
          <Empty title="Nothing in this sector" body="Pick All, or search this sector in the chat." />
        )
      ) : (
        <div className="leads">
          {rows.map((l, i) => (
            <LeadCard key={l.id} lead={l} rank={i + 1} distance={distance(l)} busy={busy?.id === l.id ? busy.verb : null} onAct={(v) => onAct(l.id, v)} />
          ))}
        </div>
      )}
    </section>
  );
}
