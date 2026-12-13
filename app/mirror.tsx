"use client";
import { useEffect, useRef, useState } from "react";

type Turn = { at: string; role: "user" | "agent"; text: string };

const TRIES = ["hotels hiring chefs", "pitch 1", "security in Shoreditch", "pipeline"];

// Live, redacted conversation plus a composer. On the landing page it is the public demo;
// on the dashboard it is the agency's own conversation (iMessage and web).
type Props = { onSent?: () => void; turnsUrl?: string; brainUrl?: string };
export default function Mirror({ onSent, turnsUrl = "/api/turns", brainUrl = "/api/brain" }: Props = {}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("hotels hiring chefs");
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState("");
  const threadRef = useRef<HTMLDivElement>(null);

  const load = () => fetch(turnsUrl).then((r) => r.json()).then((j) => setTurns(j.turns ?? [])).catch(() => {});
  useEffect(() => {
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, [turnsUrl]);
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);

  async function post(msg: string) {
    if (!msg.trim()) return;
    setBusy(true);
    setHelp("");
    try {
      const r = await fetch(brainUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: msg }) });
      if (r.status === 429) {
        setHelp((await r.json().catch(() => ({}))).error ?? "Too many messages. Try again in a minute.");
        setBusy(false);
        return;
      }
      if (!r.ok) throw new Error();
      setText("");
    } catch {
      setHelp("That did not go through. Try again in a moment.");
    }
    setBusy(false);
    load();
    onSent?.();
  }
  function send(e: React.FormEvent) {
    e.preventDefault();
    post(text);
  }

  return (
    <div>
      <div className="thread" ref={threadRef} aria-live="polite" aria-label="Live conversation, redacted">
        {turns.length === 0 && <p className="thread__empty">No messages yet. Send one below and the reply lands here.</p>}
        {turns.map((t, i) => (
          <div key={i} className={`bubble bubble--${t.role === "user" ? "user" : "agent"}`}>{t.text}</div>
        ))}
      </div>
      <form onSubmit={send} className="composer">
        <input
          name="message"
          aria-label="Message to StaffScout"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Try: security in Shoreditch"
        />
        <button type="submit" className="btn btn--card" disabled={busy} aria-busy={busy}>
          {busy ? "Sending" : "Send"}
        </button>
      </form>
      <div className="chips" aria-label="Try a command">
        {TRIES.map((c) => (
          <button key={c} type="button" className="chip" disabled={busy} onClick={() => post(c)}>{c}</button>
        ))}
      </div>
      <p className="composer__help" role="status">{help}</p>
    </div>
  );
}
