"use client";
import { useEffect, useState } from "react";
import type { DashData } from "./types.ts";

// Sells the iMessage agent from the dashboard. Not connected: what it does, an example and one
// button that opens Messages with the link code typed in. Connected: a short tip strip.

const HIDE_KEY = "staffscout.imessage.later";
const HIDE_MS = 3 * 864e5;
const TIPS = [
  `Text "hotels hiring chefs in Soho" to search from anywhere.`,
  `Text "pitch 1" and the draft lands in your messages.`,
  `Text "pipeline" between shifts to see where every deal is.`,
  `Each morning you get the best new venues by text. "morning off" stops it.`,
];

const smsHref = (number: string, body?: string) => `sms:${number}${body ? `?&body=${encodeURIComponent(body)}` : ""}`;

export default function Imessage({ data }: { data: DashData | null }) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [later, setLater] = useState(true); // start hidden until we've read the choice, to avoid a flash
  const [justLinked, setJustLinked] = useState(false);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const linked = data?.imessage.linked ?? false;
  const number = data?.imessage.number ?? "";

  useEffect(() => {
    const at = Number(localStorage.getItem(HIDE_KEY) || 0);
    setLater(Date.now() - at < HIDE_MS);
  }, []);
  // The dashboard refreshes every few seconds, so the card notices when the code has been texted.
  useEffect(() => {
    if (linked && code) {
      setJustLinked(true);
      setCode(null);
    }
  }, [linked, code]);

  if (!data) return null;

  if (justLinked) {
    return (
      <section className="imsg imsg--done" aria-live="polite">
        <h2 className="imsg__h">You're connected</h2>
        <p>Try it now: text <b>hotels hiring chefs</b> to StaffScout. Tomorrow morning you'll get your first summary.</p>
        <div className="imsg__actions">
          {number && <a className="btn btn--ink" href={smsHref(number, "hotels hiring chefs")}>Send your first text</a>}
          <button type="button" className="btn btn--card" onClick={() => setJustLinked(false)}>Done</button>
        </div>
      </section>
    );
  }

  if (linked) {
    return (
      <p className="imsg-tip">
        <span>{tip}</span>
        {number && <a className="textlink" href={smsHref(number)}>Open Messages</a>}
      </p>
    );
  }

  async function connect() {
    setError("");
    const r = await fetch("/api/app/link", { method: "POST" }).catch(() => null);
    if (!r?.ok) return setError("Couldn't create a code. Try again.");
    const j = await r.json();
    setCode(j.code);
  }
  function hide() {
    localStorage.setItem(HIDE_KEY, String(Date.now()));
    setLater(true);
  }

  if (later && !code) {
    return (
      <p className="imsg-tip">
        <span>StaffScout works best by text: leads, pitches and follow-ups in iMessage.</span>
        <button type="button" className="textlink imsg__link" onClick={() => { setLater(false); connect(); }}>Connect iMessage</button>
      </p>
    );
  }

  return (
    <section className="imsg" aria-labelledby="imsg-h">
      <div className="imsg__copy">
        <h2 id="imsg-h" className="imsg__h">Run StaffScout from your iPhone</h2>
        <p>Everything on this page works by text, so you can find and pitch venues between shifts.</p>
        <ul className="imsg__list">
          <li><b>Every morning</b>: the best new venues and who to follow up, in one message.</li>
          <li><b>Pitch from anywhere</b>: text "pitch 2" and get a draft back in seconds.</li>
          <li><b>Search by text</b>: "security in Shoreditch", "hotels hiring chefs".</li>
        </ul>
      </div>
      <div className="imsg__demo" aria-hidden="true">
        <p className="bubble bubble--user">hotels hiring chefs</p>
        <p className="bubble bubble--agent">3 hotels hiring chefs near you. 1. Riverside Grand Hotel, score 71…</p>
        <p className="bubble bubble--user">pitch 1</p>
      </div>
      {code ? (
        <div className="imsg__step">
          <p>From your iPhone, text this to <span className="fig">{number || "the StaffScout number"}</span> within 15 minutes:</p>
          <p className="code">LINK {code}</p>
          <div className="imsg__actions">
            {number && <a className="btn btn--ink" href={smsHref(number, `LINK ${code}`)}>Open Messages</a>}
            <button type="button" className="btn btn--card" onClick={connect}>New code</button>
          </div>
          <p className="note">This page updates by itself once it's connected.</p>
        </div>
      ) : (
        <div className="imsg__actions">
          <button type="button" className="btn btn--ink" onClick={connect}>Connect iMessage</button>
          <button type="button" className="btn btn--card" onClick={hide}>Later</button>
        </div>
      )}
      {error && <p className="note" role="alert">{error}</p>}
    </section>
  );
}
