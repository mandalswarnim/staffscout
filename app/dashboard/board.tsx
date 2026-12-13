"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Mirror from "../mirror.tsx";
import Venues from "./venues.tsx";
import Pipeline from "./pipeline.tsx";
import DraftCard from "./draft.tsx";
import type { DashData } from "./types.ts";

export const SECTORS = [
  ["all", "All"],
  ["hotel", "Hotels"],
  ["restaurant", "Restaurants"],
  ["events", "Events"],
  ["security", "Security"],
] as const;

export default function Board() {
  const [data, setData] = useState<DashData | null>(null);
  const [failed, setFailed] = useState(false);
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const sector = params.get("sector") ?? "all";

  const load = useCallback(
    () =>
      fetch("/api/dashboard")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j: DashData) => { setData(j); setFailed(false); })
        .catch(() => setFailed(true)),
    [],
  );
  useEffect(() => {
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, [load]);

  const setSector = (s: string) => router.replace(s === "all" ? path : `${path}?sector=${s}`, { scroll: false });

  const venues = data?.venues ?? [];
  const pipeline = data?.pipeline ?? [];
  const openRoles = venues.reduce((n, v) => n + v.adCount, 0);
  const won = pipeline.filter((l) => l.status === "won").length;
  const shown = sector === "all" ? venues : venues.filter((v) => v.sector === sector);

  return (
    <>
      <div className="head">
        <div>
          <h1>Today</h1>
          <p>London venues hiring now, ranked by how badly they need staff.</p>
        </div>
      </div>

      <dl className="stats">
        <div><dt>Venues found</dt><dd className="fig">{data ? venues.length : "–"}</dd></div>
        <div><dt>Open roles</dt><dd className="fig">{data ? openRoles : "–"}</dd></div>
        <div><dt>In pipeline</dt><dd className="fig">{data ? pipeline.length : "–"}</dd></div>
        <div><dt>Won</dt><dd className="fig">{data ? won : "–"}</dd></div>
      </dl>

      <div className="board">
        <div className="board__main">
          <section aria-labelledby="venues-h">
            <div className="section-head">
              <h2 id="venues-h">Venues</h2>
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
            <Venues data={data} failed={failed} rows={shown} filtered={sector !== "all"} onRetry={load} />
          </section>

          <section aria-labelledby="pipe-h">
            <div className="section-head"><h2 id="pipe-h">Pipeline</h2></div>
            <Pipeline data={data} failed={failed} onRetry={load} />
          </section>
        </div>

        <aside className="board__aside">
          <section aria-labelledby="conv-h">
            <div className="section-head"><h2 id="conv-h">Conversation</h2></div>
            <Mirror onSent={load} turnsUrl="/api/app/turns" brainUrl="/api/app/brain" />
          </section>
          <section aria-labelledby="draft-h">
            <div className="section-head"><h2 id="draft-h">Latest draft</h2></div>
            <DraftCard data={data} failed={failed} />
          </section>
        </aside>
      </div>
    </>
  );
}
