"use client";
import { useEffect, useRef, useState } from "react";

type Turn = { at: string; role: "user" | "agent"; text: string };

const TRIES = ["hotels hiring chefs", "pitch 1", "security in Shoreditch", "pipeline"];

// Live, redacted conversation plus a composer. On the landing page it is the public demo;
// on the dashboard it is the agency's own conversation (iMessage and web).
// `tries` are the example chips; `initial` is what the box starts with. With `session`, the box
// shows only this visit's messages as they came back, so nothing is masked; stored history is
// redacted for privacy and shows [phone] and [email] in place of contact details.
type Props = { onSent?: () => void; turnsUrl?: string; brainUrl?: string; tries?: string[]; initial?: string; placeholder?: string; session?: boolean };
export default function Mirror({ onSent, turnsUrl = "/api/turns", brainUrl = "/api/brain", tries = TRIES, initial = "hotels hiring chefs", placeholder = "Try: security in Shoreditch", session = false }: Props = {}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState("");
  const threadRef = useRef<HTMLDivElement>(null);

  const load = () => (session ? Promise.resolve() : fetch(turnsUrl).then((r) => r.json()).then((j) => setTurns(j.turns ?? [])).catch(() => {}));
  useEffect(() => {
    if (session) return;
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, [turnsUrl, session]);
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);

  async function post(msg: string) {
    if (!msg.trim()) return;
    setBusy(true);
    setHelp("");
    const at = new Date().toISOString();
    if (session) setTurns((t) => [...t, { at, role: "user", text: msg }]);
    try {
      const r = await fetch(brainUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: msg }) });
      if (r.status === 429) {
        setHelp((await r.json().catch(() => ({}))).error ?? "Too many messages. Try again in a minute.");
        setBusy(false);
        return;
      }
      if (!r.ok) throw new Error();
      if (session) {
        const { reply } = await r.json();
        setTurns((t) => [...t, { at, role: "agent", text: String(reply ?? "") }]);
      }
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
      <div className="thread" ref={threadRef} aria-live="polite" aria-label={session ? "Conversation" : "Live conversation, redacted"}>
        {turns.length === 0 && <p className="thread__empty">{session ? "Ask a question below, or tap an example." : "No messages yet. Send one below and the reply lands here."}</p>}
        {turns.map((t, i) => (
          <div key={i} className={`bubble bubble--${t.role === "user" ? "user" : "agent"}`}>{t.text}</div>
        ))}
        {session && busy && <div className="bubble bubble--agent bubble--wait">Working on it…</div>}
      </div>
      <form onSubmit={send} className="composer">
        <input
          name="message"
          aria-label="Message to StaffScout"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
        />
        <button type="submit" className="btn btn--card" disabled={busy} aria-busy={busy}>
          {busy ? "Sending" : "Send"}
        </button>
      </form>
      <div className="chips" aria-label="Try a command">
        {tries.map((c) => (
          <button key={c} type="button" className="chip" disabled={busy} onClick={() => post(c)}>{c}</button>
        ))}
      </div>
      <p className="composer__help" role="status">{help}</p>
    </div>
  );
}
