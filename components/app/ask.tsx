"use client";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, MessageCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet.tsx";
import { cn } from "cn";
import { ask, ChatError } from "./ask-stream.ts";
import { CopyDraft } from "./copy-draft.tsx";
import type { QuickReply } from "../../lib/chat/types.ts";

type Turn = { role: "user" | "agent"; text: string };
const Ctx = createContext<{ open: () => void }>({ open: () => {} });
export const useAsk = () => useContext(Ctx);

const bubble = "max-w-[88%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl px-4 py-2.5 text-base leading-6";
const incoming = "self-start rounded-bl-sm bg-muted text-foreground";
const chip = "min-h-11 shrink-0 rounded-full border-primary/25 px-3 text-primary";

// iOS pans the visual viewport when the keyboard opens. Pin the sheet to its visible
// rectangle without changing document scroll, the user's zoom or inline styles.
function useVisibleSheet(open: boolean) {
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const view = window.visualViewport;
    if (!open || !view || !sheet) return;
    let placement: Animation | undefined;
    function resize() {
      placement?.cancel();
      if (!sheet || !view || view.scale !== 1) return;
      const frame = { top: view.offsetTop + "px", height: view.height + "px" };
      placement = sheet.animate([frame, frame], { duration: 0, fill: "forwards" });
    }
    resize();
    view.addEventListener("resize", resize);
    view.addEventListener("scroll", resize);
    return () => {
      placement?.cancel();
      view.removeEventListener("resize", resize);
      view.removeEventListener("scroll", resize);
    };
  }, [open, sheet]);
  return setSheet;
}

export function AskProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [quick, setQuick] = useState<QuickReply[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState("");
  const [status, setStatus] = useState("");
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(false);
  const [loading, setLoading] = useState(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const pinned = useRef(true);
  const started = useRef(false);
  const inFlight = useRef(false);
  const setSheet = useVisibleSheet(isOpen);
  const open = useCallback(() => {
    trigger.current = document.activeElement as HTMLElement;
    pinned.current = true;
    setUnread(false);
    setOpen(true);
  }, []);

  useEffect(() => {
    window.addEventListener("staffscout:ask", open);
    if (new URLSearchParams(window.location.search).get("ask") === "1") open();
    return () => window.removeEventListener("staffscout:ask", open);
  }, [open]);

  // Keep local multi-part replies and unsent text across closes. Ignore a late history
  // response if a message was sent while the initial request was in progress.
  useEffect(() => {
    if (!isOpen || started.current) return;
    let active = true;
    fetch("/api/app/turns", { cache: "no-store", signal: AbortSignal.timeout(8000) })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (active && !started.current && Array.isArray(data?.turns)) setTurns(data.turns);
      }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isOpen]);

  const latest = useCallback(() => {
    const node = list;
    if (node) node.scrollTop = node.scrollHeight;
    pinned.current = true;
    setUnread(false);
  }, [list]);
  useLayoutEffect(() => {
    if (!isOpen) return;
    if (pinned.current) latest();
    else setUnread(true);
  }, [isOpen, turns, pending, partial, status, quick, latest]);
  useEffect(() => {
    if (!isOpen || !list) return;
    const observer = new ResizeObserver(() => { if (pinned.current) latest(); });
    observer.observe(list);
    return () => observer.disconnect();
  }, [isOpen, latest]);

  async function post(value: string) {
    const message = value.trim();
    if (!message || inFlight.current) return;
    started.current = inFlight.current = true;
    setLoading(false);
    setBusy(true);
    setPending(message);
    setText("");
    setError("");
    setStatus("One moment…");
    latest();
    input.current?.focus({ preventScroll: true });
    try {
      const reply = await ask(message, event => {
        if (event.type === "status") setStatus(event.text);
        if (event.type === "delta") {
          setStatus("");
          setPartial(previous => previous + event.text);
        }
      });
      setPartial("");
      setStatus("");
      setTurns(old => [...old, { role: "user", text: message }]);
      setPending("");
      setQuick([]);
      for (const [index, part] of reply.parts.entries()) {
        if (index && !matchMedia("(prefers-reduced-motion: reduce)").matches)
          await new Promise(resolve => setTimeout(resolve, 160));
        setTurns(old => [...old, { role: "agent", text: part }]);
      }
      setQuick(reply.quick?.slice(0, 3) ?? []);
    } catch (e) {
      setText(message);
      setError(e instanceof ChatError ? e.message : "I couldn’t confirm that. Check before trying again.");
    } finally {
      setPending("");
      setPartial("");
      setStatus("");
      setBusy(false);
      inFlight.current = false;
      window.dispatchEvent(new Event("staffscout:changed"));
    }
  }

  const starters = ["Who should I call today?", "Find hotels hiring chefs", "Any security work in Soho?"];
  return (
    <Ctx.Provider value={{ open }}>
      {children}
      <Sheet open={isOpen} onOpenChange={setOpen}>
        <SheetContent ref={setSheet} side="right" showCloseButton={false}
          className="gap-0 overflow-hidden p-0 data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-md motion-reduce:animate-none"
          onOpenAutoFocus={e => { e.preventDefault(); input.current?.focus({ preventScroll: true }); }}
          onCloseAutoFocus={e => { e.preventDefault(); trigger.current?.focus({ preventScroll: true }); }}>
          <header className="flex shrink-0 items-center gap-3 border-b px-4 py-2 pt-[max(.5rem,env(safe-area-inset-top))]">
            <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground"><MessageCircle className="size-5" /></span>
            <SheetTitle className="flex-1 text-base font-semibold">Ask StaffScout</SheetTitle>
            <SheetDescription className="sr-only">Find venues, write messages or update your team.</SheetDescription>
            <Button className="size-11" variant="ghost" size="icon" aria-label="Close chat" onClick={() => setOpen(false)}><X /></Button>
          </header>
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div ref={setList} role="region" aria-label="Conversation" tabIndex={0}
              className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-4 py-4 [&>*]:shrink-0"
              onScroll={e => {
                const el = e.currentTarget;
                pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 36;
                if (pinned.current) setUnread(false);
              }}>
              {!turns.length && !busy && (loading ?
                <p className="text-muted-foreground">Loading messages…</p> :
                <div className="flex flex-col items-start gap-2">
                  <p className={cn(bubble, incoming, "mb-2")}>What can I help with today?</p>
                  {starters.map(s => <Button key={s} variant="outline" className={chip} onClick={() => post(s)}>{s}</Button>)}
                </div>)}
              <div role="log" aria-live="polite" aria-label="Messages" className="flex flex-col gap-2">
                {turns.map((turn, i) => (
                  <div key={i} className={cn(bubble, turn.role === "agent" ? incoming : "self-end rounded-br-sm bg-primary text-primary-foreground")}>
                    <span className="sr-only">{turn.role === "agent" ? "StaffScout" : "You"} </span>{turn.text}
                    {turn.role === "agent" && <CopyDraft text={turn.text} />}
                  </div>
                ))}
              </div>
              {pending && <div className={cn(bubble, "self-end rounded-br-sm bg-primary text-primary-foreground")}>{pending}</div>}
              {partial && <div aria-hidden className={cn(bubble, incoming)}>{partial}</div>}
              {status && <div role="status" className="flex items-center gap-2 py-2 text-muted-foreground">
                <span aria-hidden className="flex gap-1 motion-safe:animate-pulse">{[1,2,3].map(n => <span key={n} className="size-1.5 rounded-full bg-primary" />)}</span>
                {status}
              </div>}
              {!!quick.length && <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1" aria-label="Suggested replies">
                {quick.map((q,i) => <Button key={i} disabled={busy} variant="outline" className={chip} onClick={() => post(q.send)}>{q.label}</Button>)}
              </div>}
            </div>
            {unread && <Button className="absolute bottom-2 left-1/2 min-h-11 -translate-x-1/2 rounded-full shadow-md" onClick={latest}><ArrowDown />New message</Button>}
          </div>
          {error && <div role="alert" className="flex items-center gap-2 border-t px-4 py-1 text-sm">
            <span className="flex-1">{error}</span>
            <Button variant="outline" className="min-h-11" onClick={() => post(text)}>Try again</Button>
          </div>}
          <form className="flex shrink-0 items-end gap-2 border-t p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]"
            onSubmit={e => { e.preventDefault(); void post(text); }}>
            <div className="grid min-w-0 flex-1 rounded-3xl border bg-muted/50 px-4 py-2.5 text-base leading-6 focus-within:ring-2 focus-within:ring-ring">
              <span aria-hidden className="invisible col-start-1 row-start-1 max-h-24 overflow-hidden whitespace-pre-wrap [overflow-wrap:anywhere]">{text + " "}</span>
              <textarea ref={input} rows={1} maxLength={500} readOnly={busy} value={text}
                aria-label="Message to StaffScout" placeholder="Message StaffScout" autoComplete="off"
                className="col-start-1 row-start-1 max-h-24 min-h-6 min-w-0 resize-none bg-transparent text-base leading-6 outline-none"
                onChange={e => { setText(e.target.value); setError(""); }}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void post(text);
                  }
                }} />
            </div>
            <Button type="submit" size="icon" className="size-11 shrink-0 rounded-full" disabled={busy || !text.trim()} aria-label="Send"><ArrowUp /></Button>
          </form>
        </SheetContent>
      </Sheet>
    </Ctx.Provider>
  );
}

export function AskButton({ className }: { className?: string }) {
  const { open } = useAsk();
  return (
    <Button type="button" variant="outline" className={cn("h-11 max-sm:w-11 md:h-9", className)} onClick={open} aria-haspopup="dialog">
      <MessageCircle />
      <span className="max-sm:sr-only">Ask StaffScout</span>
    </Button>
  );
}
