"use client";
import { useEffect, useState } from "react";
import TrendChart from "./trend-chart.tsx";
import type { DashData } from "./types.ts";
import { whoToAsk } from "@/lib/people.ts";

// The top of the dashboard: a greeting with what's new, four figures, the trend chart and the
// agency's progress this week.

function partOfDay() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** A small trend line for a stat card: the shape matters, not the scale. */
function Spark({ values }: { values: number[] }) {
  const w = 96;
  const h = 28;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`);
  const last = pts[pts.length - 1]?.split(",");
  return (
    <svg className="spark" width={w} height={h} aria-hidden="true">
      <polyline points={pts.join(" ")} />
      {last && <circle cx={last[0]} cy={last[1]} r="3" />}
    </svg>
  );
}

export default function Overview({ data, name, onLocate, located }: { data: DashData | null; name: string; onLocate: () => void; located: boolean }) {
  const [hello, setHello] = useState("Hello");
  useEffect(() => setHello(partOfDay()), []);

  const today = data?.today ?? [];
  const pipeline = data?.pipeline ?? [];
  // Every venue listed has an email; a named person to ask for is the extra step.
  const withContact = today.filter((l) => whoToAsk(l.people).length).length;
  const totals = (data?.trend ?? []).map((d) => d.hiring + d.new + d.event);
  const p = data?.progress;
  const found = data?.found ?? 0;
  const fig = (n: number | undefined) => (data ? n ?? 0 : "–");

  return (
    <section className="overview" aria-labelledby="hello">
      <div className="head">
        <div>
          <h1 id="hello">{hello}{name ? `, ${name}` : ""}.</h1>
          <p>
            {!data ? "Getting today's venues…"
              : found ? `${found} new venue${found === 1 ? "" : "s"} since yesterday. Best first below.`
              : "London venues that need staff now, best first."}
            {data && data.researching > 0 ? ` Each one has an email, phone and address; ${data.researching} more ${data.researching === 1 ? "is" : "are"} still being researched.` : ""}
          </p>
        </div>
        <button type="button" className="btn btn--card" onClick={onLocate}>{located ? "Update my location" : "Near me"}</button>
      </div>

      <dl className="tiles">
        <div className="tile">
          <dt>Found since yesterday</dt>
          <dd><span className="fig tile__n">{fig(found)}</span>{totals.length > 1 && <Spark values={totals} />}</dd>
          <p className="tile__sub">Last 14 days</p>
        </div>
        <div className="tile">
          <dt>With a named person</dt>
          <dd><span className="fig tile__n">{fig(withContact)}</span><span className="tile__of">of {today.length}</span></dd>
          <meter className="tile__meter" min={0} max={Math.max(1, today.length)} value={withContact} aria-label="Share of today's venues with a named person" />
        </div>
        <div className="tile">
          <dt>In pipeline</dt>
          <dd><span className="fig tile__n">{fig(pipeline.length)}</span></dd>
          <p className="tile__sub">{p ? `${p.drafted} draft${p.drafted === 1 ? "" : "s"} waiting` : " "}</p>
        </div>
        <div className="tile">
          <dt>Won</dt>
          <dd><span className="fig tile__n">{fig(p?.won)}</span></dd>
          <p className="tile__sub">{p ? `${p.replied} replied so far` : " "}</p>
        </div>
      </dl>

      <div className="overview__row">
        {data && <TrendChart days={data.trend} />}
        <section className="week" aria-labelledby="week-h">
          <h2 id="week-h" className="week__h">Your week</h2>
          <ol className="week__steps">
            <li><span className="fig">{fig(p?.drafted)}</span> Drafts waiting to send</li>
            <li><span className="fig">{fig(p?.contactedThisWeek)}</span> Venues contacted in the last 7 days</li>
            <li><span className="fig">{fig(p?.replied)}</span> Replies, meetings and wins</li>
            <li><span className="fig">{fig(p?.won)}</span> Won</li>
          </ol>
          <p className="note">
            {!p ? " "
              : p.drafted ? `Send your ${p.drafted === 1 ? "draft" : `${p.drafted} drafts`} to keep things moving.`
              : p.contactedThisWeek ? "Follow-ups come in your morning message 3 and 7 days after contact."
              : "Pitch one of today's best venues to get started."}
          </p>
        </section>
      </div>
    </section>
  );
}
