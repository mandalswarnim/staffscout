"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, Mail, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import type { ReplyResult } from "@/lib/act.ts";
import { composeLink } from "@/lib/compose.ts";
import { OUTCOME_KEYS, OUTCOMES, type Outcome } from "@/lib/replies.ts";
import { post } from "./act.tsx";
import { changed } from "./use-dash.ts";
import type { Target } from "./message-sheet.tsx";

// "They replied": one tap says what the venue said, and the right next thing happens. Pasting the
// reply is optional: it is read once to suggest an answer, and never kept. The page owns this sheet,
// because the venue's card moves to another list as soon as the reply is saved.

const ask = (body: object): Promise<ReplyResult> =>
  post(body)
    .then((r) => r.json())
    .catch(() => ({ ok: false, reply: "" }));
const FAILED = "That didn’t go through. Check your internet and try again.";

export default function ReplySheet({ target, onClose, onMessage }: { target: Target | null; onClose: () => void; onMessage?: (t: Target) => void }) {
  const [held, setHeld] = useState(target);
  if (target && target !== held) setHeld(target);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [pasted, setPasted] = useState("");
  const [reading, setReading] = useState<{ outcome: Outcome; answer: string | null } | null>(null);
  const [done, setDone] = useState<{ outcome: Outcome; result: ReplyResult } | null>(null);
  const [answer, setAnswer] = useState("");
  const [email, setEmail] = useState("");
  const [moved, setMoved] = useState("");
  const [copied, setCopied] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = target?.id ?? "";
  const { company = "" } = target ?? held ?? {};

  function clear() {
    setBusy("");
    setNote("");
    setPasted("");
    setReading(null);
    setDone(null);
    setAnswer("");
    setEmail("");
    setMoved("");
    setCopied(false);
  }
  // Each venue starts afresh, and a pasted reply is gone once the sheet closes.
  useEffect(clear, [target?.id]);
  // The buttons that had focus are gone, so say what happened.
  useEffect(() => {
    if (done) heading.current?.focus();
  }, [done]);

  async function pick(outcome: Outcome) {
    setBusy(outcome);
    setNote("");
    const result = await ask({ id, verb: "replied", outcome });
    setBusy("");
    if (!result.ok) return setNote(result.reply || FAILED);
    const written = reading?.outcome === outcome ? reading.answer : null;
    setAnswer(result.answer ? (written ?? result.answer.text) : "");
    setPasted("");
    setReading(null);
    setDone({ outcome, result });
    changed();
  }

  async function read() {
    setBusy("read");
    setNote("");
    setReading(null);
    const r = await ask({ id, verb: "read", text: pasted });
    setBusy("");
    if (!r.ok) return setNote(r.reply || FAILED);
    if (r.reading?.outcome) setReading({ outcome: r.reading.outcome, answer: r.reading.answer });
    else setNote(r.reply);
  }

  async function undo() {
    setBusy("undo");
    const r = await ask({ id, verb: "unreply" });
    clear();
    setNote(r.reply || FAILED);
    changed();
  }

  async function saveContact(e: React.FormEvent) {
    e.preventDefault();
    setBusy("contact");
    setNote("");
    const r = await ask({ id, verb: "contact", email });
    setBusy("");
    if (!r.ok) return setNote(r.reply || FAILED);
    setMoved(r.reply);
    changed();
  }

  const full = done ? `${answer.trim()}\n\n${done.result.signOff ?? ""}`.trim() : "";
  async function copy() {
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setNote("Your browser wouldn’t copy that. Select the text and copy it yourself.");
    }
  }
  const to = done?.result.answer?.to;
  const link = done?.result.answer && to ? composeLink("default", { to, subject: done.result.answer.subject, body: full }) : null;

  return (
    <Sheet open={!!target} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="data-[side=right]:w-full sm:max-w-lg">
        <SheetHeader className="border-b pr-14">
          <SheetTitle className="wrap-anywhere">{company} replied</SheetTitle>
          <SheetDescription>{done ? "Saved." : "What did they say?"}</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5 text-sm">
          {!done && (
            <>
              <div role="group" aria-label="What did they say?" className="grid grid-cols-2 gap-2">
                {OUTCOME_KEYS.map((k) => (
                  <Button
                    key={k}
                    type="button"
                    variant="outline"
                    className="h-auto min-h-16 flex-col items-start gap-0.5 px-3 py-2.5 text-left whitespace-normal"
                    disabled={!!busy}
                    aria-busy={busy === k}
                    onClick={() => pick(k)}
                  >
                    <span className="font-medium">{busy === k ? "Saving…" : OUTCOMES[k].label}</span>
                    <span className="text-xs font-normal text-muted-foreground">{OUTCOMES[k].hint}</span>
                  </Button>
                ))}
              </div>

              <div className="grid gap-2 border-t pt-5">
                <Label htmlFor="reply-text">Or paste their reply (optional)</Label>
                <Textarea
                  id="reply-text"
                  rows={4}
                  maxLength={4000}
                  value={pasted}
                  disabled={busy === "read"}
                  aria-describedby="reply-help"
                  onChange={(e) => {
                    setPasted(e.target.value);
                    setReading(null);
                  }}
                />
                <p id="reply-help" className="text-sm text-muted-foreground">
                  We read it once to suggest an answer, and don&rsquo;t keep it. Phone numbers, email addresses and names we know are hidden from the AI.
                </p>
                <Button type="button" variant="secondary" className="justify-self-start max-md:h-11" disabled={!pasted.trim() || !!busy} aria-busy={busy === "read"} onClick={read}>
                  {busy === "read" ? "Reading…" : "Suggest an answer"}
                </Button>
              </div>

              <div role="status">
                {reading && (
                  <div className="space-y-3 rounded-lg border p-4">
                    <p>
                      That sounds like <b>{OUTCOMES[reading.outcome].label}</b>. Is that right?
                    </p>
                    <Button type="button" className="max-md:h-11" disabled={!!busy} onClick={() => pick(reading.outcome)}>
                      <Check /> Yes, save that
                    </Button>
                    <p className="text-muted-foreground">If not, pick the closest one above.</p>
                  </div>
                )}
              </div>
            </>
          )}

          {done && (
            <>
              <div className="space-y-3">
                <h3 ref={heading} tabIndex={-1} className="flex items-center gap-2 text-base font-semibold outline-none">
                  <Check className="size-4 text-primary" aria-hidden="true" /> {OUTCOMES[done.outcome].label}
                </h3>
                <p>{moved || done.result.reply}</p>
                <Button type="button" variant="outline" className="max-md:h-11" disabled={!!busy} onClick={undo}>
                  <Undo2 /> Undo
                </Button>
              </div>

              {done.outcome === "wrong_person" && !moved && (
                <form className="grid gap-2 rounded-lg border p-4" onSubmit={saveContact}>
                  <Label htmlFor="reply-email">Did they give you a better email address?</Label>
                  <Input id="reply-email" type="email" inputMode="email" autoComplete="off" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} />
                  <Button type="submit" className="justify-self-start max-md:h-11" disabled={!!busy}>
                    {busy === "contact" ? "Saving…" : "Use this address"}
                  </Button>
                </form>
              )}
              {moved && onMessage && (
                <Button type="button" className="max-md:h-11" onClick={() => target && onMessage(target)}>
                  <Mail /> Write to them
                </Button>
              )}

              {done.result.answer && !moved && (
                <section aria-labelledby="reply-answer" className="space-y-3 border-t pt-5">
                  <Label htmlFor="reply-draft" id="reply-answer" className="text-base font-semibold">
                    An answer you could send
                  </Label>
                  <Textarea id="reply-draft" rows={7} maxLength={2000} value={answer} onChange={(e) => setAnswer(e.target.value)} />
                  <p className="text-muted-foreground">Copy it and paste it into your reply, so they see it under their own message. We add your name.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" className="max-md:h-11" onClick={copy}>
                      <Copy /> {copied ? "Copied" : "Copy answer"}
                    </Button>
                    {link && (
                      <Button asChild variant="outline" className="max-md:h-11">
                        <a href={link}>
                          <Mail /> Open as a new email
                        </a>
                      </Button>
                    )}
                  </div>
                  <span className="sr-only" role="status">{copied && "Copied the answer"}</span>
                </section>
              )}
            </>
          )}
          {note && <p role="alert" className="text-muted-foreground">{note}</p>}
        </div>

        <SheetFooter className="border-t">
          <Button type="button" variant={done ? "default" : "outline"} onClick={onClose}>
            {done ? "Done" : "Close"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
