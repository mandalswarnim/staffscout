"use client";
import { useEffect, useRef, useState } from "react";

type Turn = { at: string; role: "user" | "agent"; text: string };

const TRIES = ["hotels hiring chefs", "pitch 1", "security in Shoreditch", "pipeline"];

// Each mounted chat has its own transcript. The sample demo's state comes back with each reply.
type Props = { onSent?: () => void; brainUrl?: string; tries?: string[]; initial?: string; placeholder?: string };
export default function Mirror({ onSent, brainUrl = "/api/brain", tries = TRIES, initial = "hotels hiring chefs", placeholder = "Try: security in Shoreditch" }: Props = {}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState("");
  const threadRef = useRef<HTMLDivElement>(null);

  const demoState = useRef<string | undefined>(undefined); // signed by the server; sample data only
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);

  async function post(msg: string) {
    if (!msg.trim()) return;
    setBusy(true);
    setHelp("");
    const at = new Date().toISOString();
    setTurns((t) => [...t, { at, role: "user", text: msg }]);
    try {
      const r = await fetch(brainUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: msg, state: demoState.current }) });
      if (r.status === 429) {
        setHelp((await r.json().catch(() => ({}))).error ?? "Too many messages. Try again in a minute.");
        setBusy(false);
        return;
      }
      if (!r.ok) throw new Error();
      const { reply, state } = await r.json();
      demoState.current = state;
      setTurns((t) => [...t, { at, role: "agent", text: String(reply ?? "") }]);
      setText("");
    } catch {
      setHelp("That did not go through. Try again in a moment.");
    }
    setBusy(false);
    onSent?.();
  }
  function send(e: React.FormEvent) {
    e.preventDefault();
    post(text);
  }

  return (
    <div>
      <div className="thread" ref={threadRef} aria-live="polite" aria-label="Conversation">
        {turns.length === 0 && <p className="thread__empty">Ask a question below, or tap an example.</p>}
        {turns.map((t, i) => (
          <div key={i} className={`bubble bubble--${t.role === "user" ? "user" : "agent"}`}>{t.text}</div>
        ))}
        {busy && <div className="bubble bubble--agent bubble--wait">Working on it…</div>}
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
