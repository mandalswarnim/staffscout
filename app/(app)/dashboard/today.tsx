"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Stages from "./stages.tsx";
import VenueCard from "./venue-card.tsx";
import MessageSheet, { type Target } from "./message-sheet.tsx";
import { useDash } from "./use-dash.ts";
import { moveTo } from "./act.tsx";
import { IconAlert } from "@/app/icons.tsx";
import type { DashData, VenueRow } from "./types.ts";

// Today: a greeting with one plain sentence, today's three best venues, and how you're doing.

function partOfDay() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
const s = (n: number, one: string, many: string) => (n === 1 ? one : many);

function summary(best: VenueRow[], data: DashData) {
  const ready = data.progress.drafted;
  const readyLine = ready ? `${ready} ${s(ready, "message is", "messages are")} ready to send` : "";
  if (!best.length) return readyLine ? `No new venues today, and ${readyLine}.` : "No new venues need you today. We look for more every night.";
  const n = best.length;
  return `${n} ${s(n, "venue is", "venues are")} worth contacting today${readyLine ? `, and ${readyLine}` : ""}.`;
}

function encourage(best: VenueRow[], data: DashData) {
  const p = data.progress;
  if (!p.contactedThisWeek) return best[0] ? `You haven't contacted anyone this week. Start with ${best[0].company} above.` : "You haven't contacted anyone this week.";
  const n = p.contactedThisWeek;
  return `You've contacted ${n} ${s(n, "venue", "venues")} this week. Follow-ups come in your morning message.`;
}

export default function Today({ name = "" }: { name?: string }) {
  const { data, failed, reload } = useDash();
  const [hello, setHello] = useState("Hello");
  const [open, setOpen] = useState<Target | null>(null);
  const [skipped, setSkipped] = useState<{ lead: VenueRow } | null>(null);
  useEffect(() => setHello(partOfDay()), []);

  const best = (data?.today ?? []).filter((l) => l.status === "new" || l.status === "drafted").slice(0, 3);

  async function skip(lead: VenueRow) {
    setSkipped({ lead });
    await moveTo(lead.id, "lost");
  }
  async function undo() {
    if (!skipped) return;
    const { lead } = skipped;
    setSkipped(null);
    await moveTo(lead.id, lead.status);
  }

  return (
    <>
      <div className="wrap">
        <header className="greet">
          <h1>{hello}{name ? `, ${name}` : ""}.</h1>
          <p className="greet__line">{data ? summary(best, data) : failed ? " " : "Getting today's venues…"}</p>
        </header>
      </div>

      <section className="today" aria-labelledby="best-h">
        <div className="wrap">
          <div className="block__head">
            <h2 id="best-h">Today&rsquo;s best venues</h2>
          </div>
          {skipped && (
            <p className="toast" role="status">
              Moved {skipped.lead.company} to Not now.{" "}
              <button type="button" className="button button--plain" onClick={undo}>Undo</button>
            </p>
          )}
          {!data ? (
            failed ? (
              <div className="status-box" role="alert">
                <h3><IconAlert /> We couldn&rsquo;t load your venues</h3>
                <p>Check your internet and try again.</p>
                <button type="button" className="button button--quiet" onClick={reload}>Try again</button>
              </div>
            ) : (
              <div className="vcards tray" aria-busy="true" aria-label="Loading today's venues">
                {[0, 1, 2].map((i) => <div key={i} className="vcard vcard--skel" aria-hidden="true"><span /><span /><span /></div>)}
              </div>
            )
          ) : best.length ? (
            <div className="vcards tray">
              {best.map((l, i) => (
                <VenueCard key={l.id} n={i + 1} lead={l} onMessage={() => setOpen({ id: l.id, company: l.company })} onSkip={() => skip(l)} />
              ))}
            </div>
          ) : (
            <div className="status-box">
              <h3>You&rsquo;re all caught up</h3>
              <p>We look for new venues every night. You can still browse every venue we&rsquo;ve found.</p>
            </div>
          )}
          <p className="more"><Link className="link" href="/dashboard/venues">See all venues</Link></p>
        </div>
      </section>

      <section className="wrap block--doing" aria-labelledby="doing-h">
        <div className="block__head">
          <h2 id="doing-h">How you&rsquo;re doing</h2>
          <Link className="link" href="/dashboard/reports">More in Reports</Link>
        </div>
        {!data ? (
          failed ? <p className="hint">This shows once your venues load.</p> : <div className="skel" aria-hidden="true"><span /></div>
        ) : (
          <>
            <Stages pipeline={data.pipeline} />
            <p className="doing__line">{encourage(best, data)}</p>
          </>
        )}
      </section>

      <MessageSheet target={open} profile={data?.profile} onClose={() => setOpen(null)} />
    </>
  );
}
