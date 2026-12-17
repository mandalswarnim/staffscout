"use client";
import { useState } from "react";
import { changed } from "./use-dash.ts";
import type { VenueRow, Verb } from "./types.ts";

const post = (body: object) =>
  fetch("/api/app/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Buttons that run the same command as a text ("pitch 3"), and the reply they got. */
export function useAct() {
  const [busy, setBusy] = useState<{ id: string; verb: Verb } | null>(null);
  const [reply, setReply] = useState("");
  async function onAct(id: string, verb: Verb) {
    setBusy({ id, verb });
    try {
      const j = await post({ id, verb }).then((r) => r.json()).catch(() => ({}));
      setReply(j.reply ?? "That didn't go through. Try again in a moment.");
    } catch {
      setReply("That didn't go through. Try again in a moment.");
    }
    setBusy(null);
    changed();
  }
  return { busy, reply, setReply, onAct };
}

/** Moves a venue to another stage; resolves to whether it worked. */
export async function moveTo(id: string, status: VenueRow["status"]): Promise<boolean> {
  const ok = await post({ id, status }).then((r) => r.ok).catch(() => false);
  changed();
  return ok;
}

export function Reply({ text, onClose }: { text: string; onClose: () => void }) {
  if (!text) return null;
  return (
    <div className="reply" role="status">
      <p>{text}</p>
      <button type="button" className="button button--quiet" onClick={onClose}>Close</button>
    </div>
  );
}
