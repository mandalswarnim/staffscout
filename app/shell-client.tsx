"use client";
import { useEffect, useState } from "react";
import Mirror from "./mirror.tsx";
import Sheet from "./sheet.tsx";
import { IconAsk } from "./icons.tsx";

// The interactive parts of the app shell: the "Ask StaffScout" box and a trial line that can be
// hidden for the rest of the day.

export const ASK_EVENT = "staffscout:ask";
const tries = (venue?: string) => ["Find hotels hiring chefs", "Who should I call today?", ...(venue ? [`Write to ${venue}`] : [])];

export function AskButton() {
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState<string>();
  // The third example names today's best venue, so it always works.
  useEffect(() => {
    if (!open || top) return;
    fetch("/api/dashboard").then((r) => (r.ok ? r.json() : null)).then((d) => setTop(d?.today?.[0]?.company)).catch(() => {});
  }, [open, top]);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(ASK_EVENT, on);
    if (new URLSearchParams(window.location.search).get("ask") === "1") setOpen(true);
    return () => window.removeEventListener(ASK_EVENT, on);
  }, []);
  return (
    <>
      <button type="button" className="button button--quiet appbar__ask" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="Ask StaffScout">
        <IconAsk /> <span className="appbar__long">Ask StaffScout</span><span className="appbar__short">Ask</span>
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Ask StaffScout"
        sub="Ask in your own words, or tap an example."
      >
        <div className="ask">
          <Mirror
            turnsUrl="/api/app/turns"
            brainUrl="/api/app/brain"
            tries={tries(top)}
            initial=""
            session
            placeholder="For example: hotels hiring chefs"
            onSent={() => window.dispatchEvent(new Event("staffscout:changed"))}
          />
        </div>
      </Sheet>
    </>
  );
}

const today = () => new Date().toISOString().slice(0, 10);
const KEY = "staffscout:trial-hidden";

/** The free-trial line, until it's hidden for the day. */
export function TrialLine({ days }: { days: number }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(localStorage.getItem(KEY) === today()), []);
  if (hidden) return null;
  return (
    <div className="trial" role="status">
      <div className="wrap trial__in">
        <p>
          Free trial: {days} day{days === 1 ? "" : "s"} left. <a href="/settings#billing" className="link">Choose a plan</a>
        </p>
        <button type="button" className="button button--plain trial__hide" onClick={() => { localStorage.setItem(KEY, today()); setHidden(true); }}>
          Hide for today
        </button>
      </div>
    </div>
  );
}
