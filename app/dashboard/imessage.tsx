"use client";
import { useEffect, useState } from "react";
import type { DashData } from "./types.ts";

// A quiet nudge to use StaffScout by text. One slim strip: connect (it opens in place to show
// the code and an Open Messages button), or, once connected, a tip. Can be hidden for a week.

const HIDE_KEY = "staffscout.imessage.hidden";
const HIDE_MS = 7 * 864e5;
const TIPS = [
  `Text "pitch 1" and the draft lands in your messages.`,
  `Text "hotels hiring chefs in Soho" to search from anywhere.`,
  `Text "pipeline" between shifts to see where every deal is.`,
  `Your morning message has the best new venues. "morning off" stops it.`,
];

const smsHref = (number: string, body?: string) => `sms:${number}${body ? `?&body=${encodeURIComponent(body)}` : ""}`;

function Bubble() {
  return (
    <svg className="imsg__icon" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <rect x="1" y="1" width="26" height="26" rx="8" />
      <path d="M8 12.5c0-2.5 2.7-4.5 6-4.5s6 2 6 4.5-2.7 4.5-6 4.5c-.6 0-1.2-.1-1.8-.2L9.5 18.5l.6-2.6C8.8 15 8 13.8 8 12.5Z" />
    </svg>
  );
}

export default function Imessage({ data }: { data: DashData | null }) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(true); // until the saved choice is read, to avoid a flash
  const [justLinked, setJustLinked] = useState(false);
  const [tip, setTip] = useState(TIPS[0]);
  const linked = data?.imessage.linked ?? false;
  const number = data?.imessage.number ?? "";

  useEffect(() => {
    setHidden(Date.now() - Number(localStorage.getItem(HIDE_KEY) || 0) < HIDE_MS);
    setTip(TIPS[Math.floor(Math.random() * TIPS.length)]);
  }, []);
  // The dashboard refreshes every few seconds, so the strip notices when the code has been texted.
  useEffect(() => {
    if (linked && code) {
      setJustLinked(true);
      setCode(null);
    }
  }, [linked, code]);

  if (!data || (hidden && !code && !justLinked)) return null;

  async function connect() {
    setError("");
    const r = await fetch("/api/app/link", { method: "POST" }).catch(() => null);
    if (!r?.ok) return setError("Couldn't create a code. Try again.");
    setCode((await r.json()).code);
  }
  function hide() {
    localStorage.setItem(HIDE_KEY, String(Date.now()));
    setHidden(true);
    setCode(null);
  }
  const close = <button type="button" className="imsg__close" onClick={hide} aria-label="Hide for a week">×</button>;

  if (justLinked) {
    return (
      <div className="imsg imsg--done" role="status">
        <Bubble />
        <p className="imsg__text"><b>iMessage connected.</b> Try texting &ldquo;hotels hiring chefs&rdquo;.</p>
        {number && <a className="btn btn--ink imsg__btn" href={smsHref(number, "hotels hiring chefs")}>Send it</a>}
        <button type="button" className="imsg__close" onClick={() => setJustLinked(false)} aria-label="Close">×</button>
      </div>
    );
  }
  if (linked) {
    return (
      <div className="imsg">
        <Bubble />
        <p className="imsg__text">{tip}</p>
        {number && <a className="textlink imsg__more" href={smsHref(number)}>Open Messages</a>}
        {close}
      </div>
    );
  }
  return (
    <div className={`imsg${code ? " imsg--open" : ""}`}>
      <Bubble />
      <p className="imsg__text"><b>StaffScout works by text too.</b> Leads, pitches and follow-ups in iMessage, between shifts.</p>
      {!code && <button type="button" className="btn btn--card imsg__btn" onClick={connect}>Connect iMessage</button>}
      {close}
      {code && (
        <div className="imsg__step">
          <p>From your iPhone, text <span className="code imsg__code">LINK {code}</span> to <span className="fig">{number || "the StaffScout number"}</span> within 15 minutes.</p>
          <div className="imsg__actions">
            {number && <a className="btn btn--ink" href={smsHref(number, `LINK ${code}`)}>Open Messages</a>}
            <button type="button" className="btn btn--card" onClick={connect}>New code</button>
          </div>
        </div>
      )}
      {error && <p className="note imsg__step" role="alert">{error}</p>}
    </div>
  );
}
