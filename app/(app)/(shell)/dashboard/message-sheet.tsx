"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { Label } from "@/components/ui/label.tsx";

import { Sheet, SheetHeader, SheetTitle, SheetContent, SheetFooter } from "@/components/ui/sheet.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { CircleAlert as IconAlert, Check as IconCheck, Copy, Mail } from "lucide-react";
import ProofList from "@/components/app/proof.tsx";
import { changed } from "./use-dash.ts";
import type { DashData } from "./types.ts";
import type { ActResult, MessageView } from "@/lib/act.ts";
import { composeLink, fullText, type MailApp } from "@/lib/compose.ts";

// "Write message": review the email, change it in place or have it rewritten, then open it in your own
// email app or copy it. StaffScout never sends it, and opening or copying changes nothing: only
// "I've sent it" marks the venue contacted.

export type Target = { id: string; company: string };
type Step = "names" | "loading" | "failed" | "ready" | "saving" | "sent";

const post = (body: object): Promise<ActResult> =>
  fetch("/api/app/act", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
    .then((r) => r.json())
    .catch(() => ({ ok: false, reply: "" }));

const APPS: [MailApp, string][] = [
  ["default", "Open in my email app"],
  ["gmail", "Gmail"],
  ["outlook", "Outlook"],
];

const REWRITES = [
  ["shorter", "Make it shorter"],
  ["friendlier and warmer", "Make it friendlier"],
  ["again", "Write it again"],
] as const;

export default function MessageSheet({
  target,
  profile,
  onClose,
}: {
  target: Target | null;
  profile?: DashData["profile"];
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>("loading");
  const [msg, setMsg] = useState<MessageView | null>(null);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [rewriting, setRewriting] = useState("");
  const [note, setNote] = useState("");
  const [names, setNames] = useState({ name: "", senderName: "" });
  const [copied, setCopied] = useState("");
  const [opened, setOpened] = useState(false);
  const id = target?.id ?? "";
  // Keeps the name in the title while the sheet slides away.
  const [held, setHeld] = useState(target);
  if (target && target !== held) setHeld(target);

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
    setOpened(false);
    if (profile && !profile.ready) {
      const placeholder = /^(test|demo)$/i.test(profile.name.trim());
      setNames({ name: placeholder ? "" : profile.name, senderName: profile.senderName });
      setStep("names");
    } else load();
    // A new venue starts the sheet again; the profile only matters on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id]);

  async function saveNames(e: React.FormEvent) {
    e.preventDefault();
    setNote("");
    const r = await fetch("/api/app/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(names),
    }).catch(() => null);
    if (!r?.ok) return setNote("We couldn't save that. Check your internet and try again.");
    changed();
    load();
  }

  async function rewrite(how: string) {
    setRewriting(how);
    setNote("");
    const r =
      how === "again"
        ? await post({ id, verb: "pitch" })
        : await post({ id, verb: "edit", instruction: how, subject, draft: text });
    setRewriting("");
    if (r.ok && r.message) show(r.message);
    else setNote(r.reply || "We couldn't rewrite it just now. Your message hasn't changed.");
  }

  // Keep the edits in case they don't come back to this page; nothing is marked as sent.
  const save = () => void post({ id, verb: "save", subject, draft: text });

  async function copy(what: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      if (what === "message") setOpened(true);
      setNote("");
      setTimeout(() => setCopied(""), 2500);
    } catch {
      setNote("Your browser wouldn't copy that. Select the text and copy it yourself.");
    }
    save();
  }

  async function markSent() {
    setStep("saving");
    const r = await post({ id, verb: "sent", subject, draft: text });
    changed();
    if (r.ok) return setStep("sent");
    setNote(r.reply || "We couldn't save that. Check your internet and try again.");
    setStep("ready");
  }

  const company = (target ?? held)?.company ?? "";
  const busy = !!rewriting || step === "saving";
  const body = msg ? fullText(text, msg.signOff, msg.optOut) : "";
  const canSend = !!msg?.email && text.trim().length > 0;
  const link = (app: MailApp) => (msg?.email ? composeLink(app, { to: msg.email, subject, body }) : null);
  // Each app gets its own link, and some links run out of room before others.
  const apps = APPS.filter(([app]) => link(app));

  let footer: React.ReactNode = null;
  if (step === "ready" || step === "saving") {
    footer = (
      <>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        {canSend && (
          <Button type="button" variant={opened ? "default" : "outline"} disabled={busy} aria-busy={step === "saving"} onClick={markSent}>
            <IconCheck /> {step === "saving" ? "Saving…" : "I’ve sent it"}
          </Button>
        )}
      </>
    );
  } else if (step === "sent") {
    footer = (
      <Button type="button" onClick={onClose}>
        Done
      </Button>
    );
  }

  return (
    <Sheet
      open={!!target}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <SheetContent aria-describedby={undefined} className="data-[side=right]:w-full sm:max-w-lg">
        <SheetHeader className="border-b pr-14">
          <SheetTitle>Message to {company}</SheetTitle>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 text-sm">
          {step === "names" &&
            (profile?.canEdit ? (
              <form className="space-y-5" onSubmit={saveNames}>
                <p>Before we write your first message, how should we sign it?</p>
                <div className="grid gap-2">
                  <Label htmlFor="sheet-agency">Your agency&rsquo;s name</Label>
                  <Input
                    id="sheet-agency"
                    name="name"
                    autoComplete="organization"
                    required
                    maxLength={80}
                    value={names.name}
                    onChange={(e) => setNames({ ...names, name: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="sheet-sender">Your name</Label>
                  <Input
                    id="sheet-sender"
                    name="senderName"
                    autoComplete="name"
                    required
                    maxLength={60}
                    value={names.senderName}
                    onChange={(e) => setNames({ ...names, senderName: e.target.value })}
                  />
                </div>
                <p className="block text-sm text-muted-foreground">You can change these later in Settings.</p>
                {note && (
                  <p className="block text-sm text-muted-foreground" role="alert">
                    {note}
                  </p>
                )}
                <div>
                  <Button type="submit">Save and continue</Button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <h3>
                  <IconAlert /> Your agency&rsquo;s name is missing
                </h3>
                <p>
                  Messages are signed with your agency&rsquo;s name. Ask the person who runs your StaffScout
                  account to add it in Settings.
                </p>
              </div>
            ))}

          {step === "loading" && (
            <div className="space-y-5" aria-busy="true">
              <p role="status">Writing your message to {company}…</p>
              <Skeleton className="h-48" />
            </div>
          )}

          {step === "failed" && (
            <div className="space-y-3" role="alert">
              <h3>
                <IconAlert /> We couldn&rsquo;t write this message
              </h3>
              <p>{note || "Check your internet and try again."}</p>
              <Button type="button" variant="outline" onClick={load}>
                Try again
              </Button>
            </div>
          )}

          {(step === "ready" || step === "saving") && msg && (
            <div className="space-y-5">
              <dl className="rounded-lg bg-muted p-3">
                <dt>To</dt>
                <dd>
                  {msg.company}
                  {msg.email ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="wrap-anywhere">{msg.email}</span>
                      <Button type="button" variant="ghost" size="sm" className="max-md:h-11" onClick={() => copy("address", msg.email!)}>
                        <Copy /> {copied === "address" ? "Copied" : "Copy address"}
                      </Button>
                    </span>
                  ) : (
                    <span className="block wrap-anywhere">We have no email address you can use for this venue. Calling is best.</span>
                  )}
                </dd>
              </dl>
              {msg.email && msg.warning && <p className="rounded-lg border p-3 text-muted-foreground">{msg.warning}</p>}
              {msg.proof?.length > 0 && (
                <section aria-labelledby="sheet-why" className="space-y-2 rounded-lg border p-3">
                  <h3 id="sheet-why" className="font-semibold">Why now</h3>
                  <ProofList proof={msg.proof} />
                  <p className="text-muted-foreground">Check it&rsquo;s still true before you send.</p>
                </section>
              )}
              <div className="grid gap-2">
                <Label htmlFor="sheet-subject">Subject</Label>
                <Input
                  id="sheet-subject"
                  name="subject"
                  maxLength={150}
                  value={subject}
                  disabled={step !== "ready"}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="sheet-text">Message</Label>
                <Textarea
                  id="sheet-text"
                  name="message"
                  rows={9}
                  maxLength={2000}
                  value={text}
                  disabled={step !== "ready" || !!rewriting}
                  onChange={(e) => setText(e.target.value)}
                />
                <p className="block text-sm text-muted-foreground">
                  We add your name, your agency and a line letting them opt out underneath.
                </p>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Rewrite the message">
                {REWRITES.map(([how, label]) => (
                  <Button
                    key={how}
                    type="button"
                    variant="outline"
                    disabled={busy || step !== "ready"}
                    aria-busy={rewriting === how}
                    onClick={() => rewrite(how)}
                  >
                    {rewriting === how ? "Rewriting…" : label}
                  </Button>
                ))}
              </div>
              {note && (
                <p className="block text-sm text-muted-foreground" role="alert">
                  {note}
                </p>
              )}
              {canSend && (
                <section className="space-y-3 rounded-lg border p-4" aria-labelledby="sheet-send">
                  <h3 id="sheet-send" className="font-semibold">Send it from your own email</h3>
                  {!apps.length ? (
                    <p className="text-muted-foreground">This message is too long to open in an email app. Copy it instead, or make it shorter.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {apps.map(([app, label]) => (
                        <Button key={app} asChild variant={app === "default" ? "default" : "outline"}>
                          <a
                            href={link(app)!}
                            {...(app === "default" ? {} : { target: "_blank", rel: "noreferrer" })}
                            onClick={() => {
                              save();
                              setOpened(true);
                            }}
                          >
                            {app === "default" && <Mail />} {label}
                          </a>
                        </Button>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => copy("subject", subject)}>
                      <Copy /> {copied === "subject" ? "Copied" : "Copy subject"}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => copy("message", body)}>
                      <Copy /> {copied === "message" ? "Copied" : "Copy message"}
                    </Button>
                  </div>
                  <span className="sr-only" role="status">{copied && `Copied the ${copied}`}</span>
                  {msg.followUp > 0 && (
                    <p className="text-muted-foreground">
                      This is a follow-up. If you can, copy it into a reply to your last email, so they see both.
                    </p>
                  )}
                  <p className="text-muted-foreground">
                    Then tap &ldquo;I&rsquo;ve sent it&rdquo; so we can track it and remind you to follow up.
                  </p>
                </section>
              )}
            </div>
          )}

          {step === "sent" && (
            <div className="grid justify-items-center gap-3" role="status">
              <IconCheck className="text-primary" />
              <h3>Logged.</h3>
              <p>{(msg?.followUp ?? 0) < 2 ? <>We&rsquo;ll remind you when it&rsquo;s time to follow up with {company}.</> : <>That&rsquo;s the last one we suggest. If {company} replies, tap &ldquo;They replied&rdquo;.</>}</p>
            </div>
          )}
        </div>
        {footer && <SheetFooter className="border-t">{footer}</SheetFooter>}
      </SheetContent>
    </Sheet>
  );
}
