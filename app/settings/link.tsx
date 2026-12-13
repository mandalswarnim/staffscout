"use client";
import { useState } from "react";

// Connect this member's iMessage: get a one-time code and text it to the StaffScout number.
export default function LinkPhone({ linked }: { linked: boolean }) {
  const [code, setCode] = useState<{ code: string; number: string } | null>(null);
  const [isLinked, setLinked] = useState(linked);
  const [error, setError] = useState("");

  async function getCode() {
    setError("");
    const r = await fetch("/api/app/link", { method: "POST" });
    if (r.ok) setCode(await r.json());
    else setError("Couldn't create a code. Try again.");
  }
  async function unlink() {
    const r = await fetch("/api/app/link", { method: "DELETE" });
    if (r.ok) setLinked(false);
  }

  if (code) {
    const body = encodeURIComponent(`LINK ${code.code}`);
    return (
      <div className="form">
        <p>From the iPhone you'll use, text this to <span className="fig">{code.number || "the StaffScout number"}</span> within 15 minutes:</p>
        <p className="code">LINK {code.code}</p>
        <div className="actions">
          {code.number && <a className="btn btn--ink" href={`sms:${code.number}?&body=${body}`}>Open Messages</a>}
          <button type="button" className="btn btn--card" onClick={getCode}>New code</button>
        </div>
      </div>
    );
  }
  return (
    <div className="actions">
      <p>{isLinked ? "Your iMessage is connected." : "Not connected yet."}</p>
      <button type="button" className="btn btn--card" onClick={getCode}>{isLinked ? "Connect a different phone" : "Connect iMessage"}</button>
      {isLinked && <button type="button" className="btn btn--card" onClick={unlink}>Disconnect</button>}
      {error && <p className="composer__help" role="alert">{error}</p>}
    </div>
  );
}
