"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import MessageSheet, { type Target } from "../message-sheet.tsx";
import { useDash } from "../use-dash.ts";
import { moveTo } from "../act.tsx";
import { placeLine, STATUS_LABEL } from "../format.ts";
import { IconAlert, IconCheck, IconMail } from "../../icons.tsx";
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
const MOVES: [Status, string][] = [["new", "To contact"], ["contacted", "Contacted"], ["replied", "Talking: replied"], ["meeting", "Talking: meeting booked"], ["won", "Won"], ["lost", "Not now"]];

/** The one next step for a venue at this stage. */
function nextStep(l: VenueRow): { label: string; to?: Status; message?: boolean } | null {
  if (l.status === "new" || l.status === "drafted") return l.contact?.email ? { label: "Send message", message: true } : { label: "Mark as contacted", to: "contacted" };
  if (l.status === "contacted") return { label: "Mark as talking", to: "replied" };
  if (l.status === "replied" || l.status === "meeting") return { label: "Mark as won", to: "won" };
  return null;
}

function Card({ l, onMove, onMessage }: { l: VenueRow; onMove: (s: Status) => void; onMessage: () => void }) {
  const step = nextStep(l);
  const tag = l.status === "drafted" || l.status === "replied" || l.status === "meeting" || l.status === "won" || l.status === "lost";
  return (
    <li className="pcard">
      <h4 className="pcard__name"><Link href={`/dashboard/lead/${encodeURIComponent(l.id)}`}>{l.company}</Link></h4>
      <p className="pcard__place">{placeLine(l)}</p>
      {tag && (
        <p className={`tag${l.status === "drafted" ? " tag--ready" : l.status === "won" ? " tag--won" : l.status === "lost" ? " tag--lost" : ""}`}>
          {l.status === "drafted" && <IconMail />}
          {l.status === "won" && <IconCheck />}
          {STATUS_LABEL[l.status]}
        </p>
      )}
      <div className="pcard__actions">
        {step && (
          <button type="button" className="button button--primary button--wide" onClick={() => (step.message ? onMessage() : onMove(step.to!))}>
            {step.label}
          </button>
        )}
        <details className="move">
          <summary className="button button--plain">Move to…</summary>
          <ul className="move__menu" aria-label={`Move ${l.company} to`}>
            {MOVES.filter(([s]) => s !== l.status && !(s === "new" && l.status === "drafted")).map(([s, label]) => (
              <li key={s}>
                <button type="button" className="move__item" onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; onMove(s); }}>{label}</button>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </li>
  );
}

export default function ProgressView() {
  const { data, failed, reload, setData } = useDash();
  const [open, setOpen] = useState<Target | null>(null);
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const asked = params.get("stage");
  const picked: Col = (COLUMNS.find((c) => c.key === asked || (asked === "won" && c.key === "done"))?.key ?? "todo") as Col;

  // An open "Move to…" menu closes when you tap anywhere else, or press Escape.
  useEffect(() => {
    const close = (e: Event) => {
      for (const d of document.querySelectorAll<HTMLDetailsElement>("details.move[open]")) {
        if (e.type === "keydown" ? (e as KeyboardEvent).key === "Escape" : !d.contains(e.target as Node)) d.open = false;
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);

  async function move(l: VenueRow, status: Status) {
    setData((d) => d && { ...d, pipeline: d.pipeline.map((x) => (x.id === l.id ? { ...x, status } : x)) });
    await moveTo(l.id, status);
  }
  const pick = (c: Col) => router.replace(c === "todo" ? path : `${path}?stage=${c}`, { scroll: false });

  if (!data) {
    return failed ? (
      <div className="status-box" role="alert">
        <h3><IconAlert /> We couldn&rsquo;t load your progress</h3>
        <p>Check your internet and try again.</p>
        <button type="button" className="button button--quiet" onClick={reload}>Try again</button>
      </div>
    ) : (
      <div className="pboard" aria-busy="true" aria-label="Loading">
        {COLUMNS.map((c) => <div key={c.key} className="pcol pcol--skel" aria-hidden="true"><span /><span /></div>)}
      </div>
    );
  }
  if (!data.pipeline.length) {
    return (
      <div className="status-box">
        <h3>No venues here yet</h3>
        <p>When you send a message to a venue, it shows up here so you can follow it through to won.</p>
        <Link className="button button--primary" href="/dashboard">See today&rsquo;s best venues</Link>
      </div>
    );
  }

  const inCol = (c: (typeof COLUMNS)[number]) => data.pipeline.filter((l) => (c.has as readonly string[]).includes(l.status));
  return (
    <>
      <div className="ptabs" role="group" aria-label="Show stage">
        {COLUMNS.map((c) => (
          <button key={c.key} type="button" aria-controls={`col-${c.key}`} aria-pressed={picked === c.key} className="ptabs__tab" onClick={() => pick(c.key)}>
            {c.label} <span className="ptabs__n">{inCol(c).length}</span>
          </button>
        ))}
      </div>
      <div className="pboard">
        {COLUMNS.map((c) => {
          const items = inCol(c);
          const sections = c.key === "done"
            ? [["Won", items.filter((l) => l.status === "won")], ["Not now", items.filter((l) => l.status === "lost")]] as const
            : [[null, items]] as const;
          return (
            <section key={c.key} id={`col-${c.key}`} className={`pcol${picked === c.key ? " pcol--picked" : ""}`} aria-labelledby={`h-${c.key}`}>
              <h2 id={`h-${c.key}`} className="pcol__h">{c.label} <span className="pcol__n">{items.length}</span></h2>
              {sections.map(([title, list]) => (
                <div key={title ?? "all"}>
                  {title && <h3 className="pcol__sub">{title}</h3>}
                  {list.length ? (
                    <ul className="pcol__list">
                      {list.map((l) => <Card key={l.id} l={l} onMove={(s) => move(l, s)} onMessage={() => setOpen({ id: l.id, company: l.company })} />)}
                    </ul>
                  ) : (
                    <p className="pcol__none">Nothing here.</p>
                  )}
                </div>
              ))}
            </section>
          );
        })}
      </div>
      <MessageSheet target={open} profile={data.profile} onClose={() => setOpen(null)} />
    </>
  );
}
