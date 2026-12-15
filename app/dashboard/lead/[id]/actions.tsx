"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { telHref } from "../../format.ts";
import type { Verb } from "../../types.ts";

// Pitch, email and find-number buttons on the lead page. The reply shows below and in the conversation.
export default function Actions({ id, phone, can }: { id: string; phone?: string; can: boolean }) {
  const [busy, setBusy] = useState<Verb | null>(null);
  const [reply, setReply] = useState("");
  const router = useRouter();
  async function run(verb: Verb) {
    setBusy(verb);
    const r = await fetch("/api/app/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, verb }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setReply(j.reply ?? "That did not go through. Try again in a moment.");
    setBusy(null);
    router.refresh();
  }
  if (!can) return <p className="note">Choose a plan in Settings to pitch and email venues.</p>;
  return (
    <>
      <div className="lead__actions">
        {phone ? (
          <a className="btn btn--card" href={telHref(phone)}>Call</a>
        ) : (
          <button type="button" className="btn btn--card" onClick={() => run("call")} aria-busy={busy === "call"} disabled={!!busy}>Find number</button>
        )}
        <button type="button" className="btn btn--card" onClick={() => run("email")} aria-busy={busy === "email"} disabled={!!busy}>Email</button>
        <button type="button" className="btn btn--ink" onClick={() => run("pitch")} aria-busy={busy === "pitch"} disabled={!!busy}>{busy === "pitch" ? "Writing…" : "Pitch"}</button>
      </div>
      {reply && <p className="reply reply--inline" role="status">{reply}</p>}
    </>
  );
}
