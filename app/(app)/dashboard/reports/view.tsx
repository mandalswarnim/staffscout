"use client";
import TrendChart from "../trend-chart.tsx";
import { useDash } from "../use-dash.ts";
import { IconAlert } from "@/app/icons.tsx";
import { whoToAsk } from "@/lib/people.ts";

// Reports: the figures and the 14-day chart that used to sit on the dashboard, for anyone who
// wants the detail. Today keeps only the four-stage progress chart.

export default function Reports() {
  const { data, failed, reload } = useDash();
  if (!data) {
    return failed ? (
      <div className="status-box" role="alert">
        <h3><IconAlert /> We couldn&rsquo;t load your reports</h3>
        <p>Check your internet and try again.</p>
        <button type="button" className="button button--quiet" onClick={reload}>Try again</button>
      </div>
    ) : (
      <div className="skel" aria-busy="true" aria-label="Loading"><span /><span /><span /></div>
    );
  }
  const today = data.today;
  const withPerson = today.filter((l) => whoToAsk(l.people).length).length;
  const p = data.progress;
  return (
    <div className="reports">
      <dl className="figures">
        <div className="figure-card">
          <dt>New venues today</dt>
          <dd className="num">{data.found}</dd>
          <p className="hint">Found in the last 24 hours</p>
        </div>
        <div className="figure-card">
          <dt>With a named person to ask for</dt>
          <dd className="num">{withPerson} <span className="figure-card__of">of {today.length}</span></dd>
          <p className="hint">Of the venues ready to contact</p>
        </div>
        <div className="figure-card">
          <dt>Venues in progress</dt>
          <dd className="num">{data.pipeline.length}</dd>
          <p className="hint">{p.drafted} {p.drafted === 1 ? "message" : "messages"} ready to send</p>
        </div>
        <div className="figure-card">
          <dt>Won</dt>
          <dd className="num">{p.won}</dd>
          <p className="hint">{p.replied} replied so far</p>
        </div>
      </dl>

      <section className="block">
        <TrendChart days={data.trend} />
      </section>

      <section className="block" aria-labelledby="week-h">
        <div className="block__head"><h2 id="week-h">Your week</h2></div>
        <dl className="week-list">
          <div><dt>Messages ready to send</dt><dd className="num">{p.drafted}</dd></div>
          <div><dt>Venues contacted in the last 7 days</dt><dd className="num">{p.contactedThisWeek}</dd></div>
          <div><dt>Replies, meetings and wins</dt><dd className="num">{p.replied}</dd></div>
          <div><dt>Won</dt><dd className="num">{p.won}</dd></div>
        </dl>
      </section>
    </div>
  );
}
