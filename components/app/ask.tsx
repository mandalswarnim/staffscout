"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ArrowUp, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "cn";

// "Ask StaffScout": the same text commands as iMessage ("hotels hiring chefs", "pitch 1",
// "pipeline"), typed into a side sheet. It posts to /api/app/brain, the agent behind the iMessage
// number. Open it with the header button, the phone tab bar, useAsk().open(), the ASK_EVENT
// window event or ?ask=1 in the address.

export const ASK_EVENT = "staffscout:ask";
const CHANGED = "staffscout:changed";

type Turn = { role: "user" | "agent"; text: string };
const Ctx = createContext<{ open: () => void }>({ open: () => {} });
export const useAsk = () => useContext(Ctx);

const tries = (venue?: string) => ["Find hotels hiring chefs", "Who should I call today?", ...(venue ? [`Write to ${venue}`] : [])];

function Chat({ venue }: { venue?: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, busy]);

  async function post(msg: string) {
    if (!msg.trim() || busy) return;
    setBusy(true);
    setHelp("");
    setTurns((t) => [...t, { role: "user", text: msg }]);
    try {
      const r = await fetch("/api/app/brain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: msg }) });
      if (r.status === 429) {
        setHelp((await r.json().catch(() => ({}))).error ?? "Too many messages. Try again in a minute.");
      } else if (!r.ok) {
        throw new Error();
      } else {
        const { reply } = await r.json();
        setTurns((t) => [...t, { role: "agent", text: String(reply ?? "") }]);
        setText("");
      }
    } catch {
      setHelp("That didn't go through. Try again in a moment.");
    }
    setBusy(false);
    window.dispatchEvent(new Event(CHANGED));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4" aria-live="polite" aria-label="Conversation">
        {turns.length === 0 ? (
          <div className="flex flex-col gap-3 py-2">
            <p className="text-sm text-muted-foreground">Try one of these:</p>
            <div className="flex flex-wrap gap-2">
              {tries(venue).map((c) => (
                <Button key={c} type="button" variant="outline" size="sm" className="h-auto min-h-11 whitespace-normal py-2 text-left md:min-h-9" disabled={busy} onClick={() => post(c)}>
                  {c}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 py-2">
            {turns.map((t, i) => (
              <div
                key={i}
                className={cn(
                  "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed",
                  t.role === "user" ? "self-end rounded-br-sm bg-primary text-primary-foreground" : "self-start rounded-bl-sm bg-muted text-foreground",
                )}
              >
                {t.text}
              </div>
            ))}
            {busy && <div className="self-start rounded-2xl rounded-bl-sm bg-muted px-3.5 py-2.5 text-[15px] text-muted-foreground">Working on it…</div>}
          </div>
        )}
        <div ref={end} />
      </div>
      <form
        className="flex items-center gap-2 border-t p-4"
        onSubmit={(e) => {
          e.preventDefault();
          post(text);
        }}
      >
        <Input
          name="message"
          aria-label="Message to StaffScout"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="For example: hotels hiring chefs"
          className="h-11 md:h-10"
        />
        <Button type="submit" size="icon" className="size-11 shrink-0 md:size-10" disabled={busy || !text.trim()} aria-label="Send">
          <ArrowUp />
        </Button>
      </form>
      <p className="px-4 pb-3 text-sm text-destructive empty:hidden" role="status">{help}</p>
    </div>
  );
}

export function AskProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [venue, setVenue] = useState<string>();
  const open = useCallback(() => setOpen(true), []);
  useEffect(() => {
    window.addEventListener(ASK_EVENT, open);
    if (new URLSearchParams(window.location.search).get("ask") === "1") setOpen(true);
    return () => window.removeEventListener(ASK_EVENT, open);
  }, [open]);
  // The third example names today's best venue, so it always works.
  useEffect(() => {
    if (!isOpen || venue) return;
    fetch("/api/dashboard").then((r) => (r.ok ? r.json() : null)).then((d) => setVenue(d?.today?.[0]?.company)).catch(() => {});
  }, [isOpen, venue]);
  return (
    <Ctx.Provider value={{ open }}>
      {children}
      <Sheet open={isOpen} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex flex-col gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          <SheetHeader className="border-b">
            <SheetTitle>Ask StaffScout</SheetTitle>
            <SheetDescription>Ask in your own words, or tap an example. It works like texting StaffScout.</SheetDescription>
          </SheetHeader>
          <Chat venue={venue} />
        </SheetContent>
      </Sheet>
    </Ctx.Provider>
  );
}

/** The header's "Ask StaffScout" button. */
export function AskButton({ className }: { className?: string }) {
  const { open } = useAsk();
  return (
    <Button type="button" variant="outline" className={cn("h-11 max-sm:w-11 md:h-9", className)} onClick={open} aria-haspopup="dialog">
      <MessageCircle />
      <span className="max-sm:sr-only">Ask StaffScout</span>
    </Button>
  );
}
