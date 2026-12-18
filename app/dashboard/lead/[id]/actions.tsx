"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import MessageSheet, { type Target } from "../../message-sheet.tsx";
import { moveTo } from "../../act.tsx";
import { telHref } from "../../format.ts";
import { IconMail, IconPhone } from "../../../icons.tsx";
import type { DashData, VenueRow } from "../../types.ts";

// The venue page's buttons: the same message sheet, call and "Not interested" as on Today.
type Props = { id: string; company: string; phone?: string; email?: string; status: VenueRow["status"]; can: boolean; profile: DashData["profile"] };

export default function Actions({ id, company, phone, email, status, can, profile }: Props) {
  const [open, setOpen] = useState<Target | null>(null);
  const [note, setNote] = useState("");
  const router = useRouter();
  if (!can) return <p className="hint">Choose a plan in Settings to message and call venues.</p>;
  const done = status === "won" || status === "lost";
  // Messages go to venues not yet talking to you; once they reply, a call is the next step.
  const write = !!email && ["new", "drafted", "contacted"].includes(status);
  async function skip() {
    await moveTo(id, "lost");
    setNote(`Moved ${company} to Not now.`);
    router.refresh();
  }
  return (
    <>
      <div className="detail-actions">
        {write && <button type="button" className="button button--primary" onClick={() => setOpen({ id, company })}><IconMail /> Send message</button>}
        {phone && <a className={`button ${write ? "button--quiet" : "button--primary"}`} href={telHref(phone)}><IconPhone /> Call {phone}</a>}
        {!email && !done && <p className="hint">No email found. Calling is best.</p>}
        {!done && <button type="button" className="button button--plain" onClick={skip}>Not interested</button>}
      </div>
      {note && <p className="hint" role="status">{note}</p>}
      <MessageSheet target={open} profile={profile} onClose={() => { setOpen(null); router.refresh(); }} />
    </>
  );
}
