"use client";
import { useEffect, useRef, useState } from "react";
import Sheet from "@/app/sheet.tsx";
import { IconAlert, IconCheck } from "@/app/icons.tsx";
import { changed } from "./use-dash.ts";
import type { DashData } from "./types.ts";
import type { ActResult, MessageView } from "@/lib/act.ts";

// "Send message": review the email, change it in place or have it rewritten, then send it. It runs
// the same commands as a text ("pitch 3", "edit 3 shorter", "email 3") through /api/app/act.

export type Target = { id: string; company: string };
type Step = "names" | "loading" | "failed" | "ready" | "confirm" | "sending" | "sent";

const post = (body: object): Promise<ActResult> =>
  fetch("/api/app/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => r.json())
    .catch(() => ({ ok: false, reply: "" }));

const REWRITES = [
  ["shorter", "Make it shorter"],
  ["friendlier and warmer", "Make it friendlier"],
  ["again", "Write it again"],
] as const;

export default function MessageSheet({ target, profile, onClose }: { target: Target | null; profile?: DashData["profile"]; onClose: () => void }) {
  const [step, setStep] = useState<Step>("loading");
  const [msg, setMsg] = useState<MessageView | null>(null);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [rewriting, setRewriting] = useState("");
  const [note, setNote] = useState("");
  const [names, setNames] = useState({ name: "", senderName: "" });
  const confirmRef = useRef<HTMLParagraphElement>(null);
  const id = target?.id ?? "";

  async function load() {
    setStep("loading");
    setNote("");
    const r = await post({ id, verb: "message" });
    if (!r.ok || !r.message) {
      setNote(r.reply || "");
      return setStep("failed");
    }
    show(r.message);
    setStep("ready");
  }
  function show(m: MessageView) {
    setMsg(m);
    setSubject(m.subject);
    setText(m.text);
  }

  useEffect(() => {
    if (!target) return;
    setMsg(null);
    if (profile && !profile.ready) {
      const placeholder = /^(test|demo)$/i.test(profile.name.trim());
      setNames({ name: placeholder ? "" : profile.name, senderName: profile.senderName });
      setStep("names");
    } else load();
    // A new venue starts the sheet again; the profile only matters on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id]);

  useEffect(() => {
    if (step === "confirm") confirmRef.current?.focus();
  }, [step]);

  async function saveNames(e: React.FormEvent) {
    e.preventDefault();
    setNote("");
    const r = await fetch("/api/app/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(names) }).catch(() => null);
    if (!r?.ok) return setNote("We couldn't save that. Check your internet and try again.");
    changed();
    load();
  }

  async function rewrite(how: string) {
    setRewriting(how);
    setNote("");
    const r = how === "again" ? await post({ id, verb: "pitch" }) : await post({ id, verb: "edit", instruction: how, subject, draft: text });
    setRewriting("");
    if (r.ok && r.message) show(r.message);
    else setNote(r.reply || "We couldn't rewrite it just now. Your message hasn't changed.");
  }

  async function sendIt() {
    setStep("sending");
    const r = await post({ id, verb: "send", subject, draft: text });
    changed();
    if (r.sent) return setStep("sent");
    setNote(r.reply || "We couldn't send it. Check your internet and try again.");
    setStep("ready");
  }

  const company = target?.company ?? "";
  const busy = !!rewriting || step === "sending";
  const canSend = !!msg?.email && text.trim().length > 0;

  let footer: React.ReactNode = null;
  if (step === "ready" || step === "sending") {
    footer = (
      <>
        <button type="button" className="button button--quiet" onClick={onClose}>Cancel</button>
        {canSend && (
          <button type="button" className="button button--primary" disabled={busy} aria-busy={step === "sending"} onClick={() => setStep("confirm")}>
            {step === "sending" ? "Sending…" : "Send email"}
          </button>
        )}
      </>
    );
  } else if (step === "confirm") {
    footer = (
      <div className="confirm">
        <p ref={confirmRef} tabIndex={-1} className="confirm__q">Send this message to {company}?</p>
        <div className="confirm__actions">
          <button type="button" className="button button--quiet" onClick={() => setStep("ready")}>Go back</button>
          <button type="button" className="button button--primary" onClick={sendIt}>Yes, send it</button>
        </div>
      </div>
    );
  } else if (step === "sent") {
    footer = <button type="button" className="button button--primary" onClick={onClose}>Done</button>;
  }

  return (
    <Sheet open={!!target} onClose={onClose} title={`Message to ${company}`} footer={footer}>
      {step === "names" && (
        profile?.canEdit ? (
          <form className="stack" onSubmit={saveNames}>
            <p>Before we write your first message, how should we sign it?</p>
            <div className="input">
              <label htmlFor="sheet-agency">Your agency&rsquo;s name</label>
              <input id="sheet-agency" name="name" autoComplete="organization" required maxLength={80} value={names.name} onChange={(e) => setNames({ ...names, name: e.target.value })} />
            </div>
            <div className="input">
              <label htmlFor="sheet-sender">Your name</label>
              <input id="sheet-sender" name="senderName" autoComplete="name" required maxLength={60} value={names.senderName} onChange={(e) => setNames({ ...names, senderName: e.target.value })} />
            </div>
            <p className="hint">You can change these later in Settings.</p>
            {note && <p className="hint" role="alert">{note}</p>}
            <div><button type="submit" className="button button--primary">Save and continue</button></div>
          </form>
        ) : (
          <div className="status-box">
            <h3><IconAlert /> Your agency&rsquo;s name is missing</h3>
            <p>Messages are signed with your agency&rsquo;s name. Ask the person who runs your StaffScout account to add it in Settings.</p>
          </div>
        )
      )}

      {step === "loading" && (
        <div className="stack" aria-busy="true">
          <p role="status">Writing your message to {company}…</p>
          <div className="skel" aria-hidden="true"><span /><span /><span /></div>
        </div>
      )}

      {step === "failed" && (
        <div className="status-box" role="alert">
          <h3><IconAlert /> We couldn&rsquo;t write this message</h3>
          <p>{note || "Check your internet and try again."}</p>
          <button type="button" className="button button--quiet" onClick={load}>Try again</button>
        </div>
      )}

      {(step === "ready" || step === "confirm" || step === "sending") && msg && (
        <div className="stack">
          <dl className="to">
            <dt>To</dt>
            <dd>
              {msg.company}
              {msg.email ? <span className="to__email">{msg.email}</span> : <span className="to__email">No email found for this venue. Calling is best.</span>}
            </dd>
          </dl>
          <div className="input">
            <label htmlFor="sheet-subject">Subject</label>
            <input id="sheet-subject" name="subject" maxLength={150} value={subject} disabled={step !== "ready"} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="input">
            <label htmlFor="sheet-text">Message</label>
            <textarea id="sheet-text" name="message" rows={9} maxLength={2000} value={text} disabled={step !== "ready" || !!rewriting} onChange={(e) => setText(e.target.value)} />
            <p className="hint">We add your name, your agency and a line letting them opt out under every email.</p>
          </div>
          <div className="rewrite" role="group" aria-label="Rewrite the message">
            {REWRITES.map(([how, label]) => (
              <button key={how} type="button" className="button button--quiet" disabled={busy || step !== "ready"} aria-busy={rewriting === how} onClick={() => rewrite(how)}>
                {rewriting === how ? "Rewriting…" : label}
              </button>
            ))}
          </div>
          {note && <p className="hint" role="alert">{note}</p>}
          {msg.test && <p className="hint">Test mode is on, so this goes to your own inbox, not to {msg.company}. Tick “Send emails to venues” in Settings to change that.</p>}
        </div>
      )}

      {step === "sent" && (
        <div className="done" role="status">
          <IconCheck className="done__icon" />
          <h3>Sent.</h3>
          <p>We&rsquo;ve moved {company} to Contacted.{msg?.test ? " Test mode is on, so it went to your own inbox." : ""}</p>
        </div>
      )}
    </Sheet>
  );
}
