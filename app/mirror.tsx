"use client";
import { useEffect, useState } from "react";

type Turn = { at: string; role: "user" | "agent"; text: string };

// Live, redacted mirror of the last 5 turns + a web tester for desktop/Android judges.
export default function Mirror() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("hotels hiring chefs");
  const [busy, setBusy] = useState(false);

  const load = () => fetch("/api/turns").then((r) => r.json()).then((j) => setTurns(j.turns ?? [])).catch(() => {});
  useEffect(() => {
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    await fetch("/api/brain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    setText("");
    setBusy(false);
    load();
  }

  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={{ fontSize: 18 }}>Live conversation (redacted)</h2>
      <div style={{ background: "#171a20", borderRadius: 14, padding: 14, minHeight: 120 }}>
        {turns.length === 0 && <p style={{ color: "#6f6b65" }}>No messages yet. Try one below.</p>}
        {turns.map((t, i) => (
          <div key={i} style={{ display: "flex", justifyContent: t.role === "user" ? "flex-end" : "flex-start", margin: "6px 0" }}>
            <div
              style={{
                whiteSpace: "pre-wrap", maxWidth: "85%", padding: "8px 12px", borderRadius: 16, fontSize: 15,
                background: t.role === "user" ? "#0a84ff" : "#2c2f36", color: "#fff",
              }}
            >
              {t.text}
            </div>
          </div>
        ))}
      </div>
      <form onSubmit={send} style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Try: security in Shoreditch"
          style={{ flex: 1, padding: 12, borderRadius: 10, border: "1px solid #333", background: "#0f1115", color: "#fff", fontSize: 15 }}
        />
        <button disabled={busy} style={{ padding: "0 18px", borderRadius: 10, border: 0, background: "#0a84ff", color: "#fff", fontWeight: 600 }}>
          {busy ? "..." : "Send"}
        </button>
      </form>
    </section>
  );
}
