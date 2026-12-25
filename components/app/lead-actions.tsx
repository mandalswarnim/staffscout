"use client";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight, ExternalLink, FileText, Mail, MessageSquareReply, MoreHorizontal, Phone, ThumbsDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { moveTo, useAct } from "@/app/(app)/(shell)/dashboard/act.tsx";
import { telHref } from "@/app/(app)/(shell)/dashboard/format.ts";
import { nextStep } from "@/app/(app)/(shell)/dashboard/next-step.ts";
import type { VenueRow } from "@/app/(app)/(shell)/dashboard/types.ts";
import { canReply } from "@/lib/replies.ts";
import { cn } from "cn";

// A venue's one-tap actions, as a "More" menu. Every item runs the same thing as a text through
// /api/app/act: a stage move (the same as "mark 3 contacted"), a call script ("call 3"), or
// "Not interested" (moves it to Not now, with Undo). Writing a message opens the message sheet,
// which the page owns: pass onMessage.

/** Moves a venue to Not now and offers Undo in a toast. */
export async function notInterested(lead: Pick<VenueRow, "id" | "company" | "status">) {
  const ok = await moveTo(lead.id, "lost");
  if (!ok) return toast.error("That didn't go through. Try again in a moment.");
  toast(`Moved ${lead.company} to Not now.`, {
    action: { label: "Undo", onClick: () => { moveTo(lead.id, lead.status); } },
  });
}

/** Moves a venue to its next stage (contacted, talking, won) and says so. */
async function advance(lead: VenueRow) {
  const step = nextStep(lead);
  if (!step?.to) return;
  const ok = await moveTo(lead.id, step.to);
  if (ok) toast.success(`${lead.company}: ${step.label.replace(/^Mark as /, "now ")}.`);
  else toast.error("That didn't go through. Try again in a moment.");
}

type Props = { lead: VenueRow; onMessage?: () => void; /** Opens the page's "They replied" sheet. */ onReply?: () => void; className?: string; align?: "start" | "end" };

export default function LeadActions({ lead, onMessage, onReply, className, align = "end" }: Props) {
  const { busy, reply: script, setReply, onAct } = useAct();
  const [scriptOpen, setScriptOpen] = useState(false);
  const c = lead.contact ?? {};
  const reply = !!onReply && canReply(lead);
  // "They replied" says more than "mark as talking", so it takes its place.
  const step = reply && lead.status === "contacted" ? null : nextStep(lead);
  const canWrite = !!c.email && ["new", "drafted", "contacted"].includes(lead.status) && !!onMessage;
  const done = lead.status === "won" || lead.status === "lost";

  async function openScript() {
    setScriptOpen(true);
    await onAct(lead.id, "call");
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className={cn("text-muted-foreground", className)} aria-label={`More for ${lead.company}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="w-56">
          <DropdownMenuLabel className="truncate">{lead.company}</DropdownMenuLabel>
          <DropdownMenuItem asChild>
            <Link href={`/dashboard/lead/${encodeURIComponent(lead.id)}`}><ExternalLink /> Open venue</Link>
          </DropdownMenuItem>
          {canWrite && <DropdownMenuItem onSelect={() => onMessage?.()}><Mail /> {lead.status === "contacted" ? "Write a follow-up" : "Write message"}</DropdownMenuItem>}
          {c.phone && (
            <DropdownMenuItem asChild>
              <a href={telHref(c.phone)}><Phone /> Call {c.phone}</a>
            </DropdownMenuItem>
          )}
          {!done && <DropdownMenuItem onSelect={openScript}><FileText /> What to say on the phone</DropdownMenuItem>}
          {(step?.to || reply || !done) && <DropdownMenuSeparator />}
          {reply && <DropdownMenuItem onSelect={() => onReply?.()}><MessageSquareReply /> They replied</DropdownMenuItem>}
          {step?.to && <DropdownMenuItem onSelect={() => advance(lead)}><ArrowRight /> {step.label}</DropdownMenuItem>}
          {!done && <DropdownMenuItem onSelect={() => notInterested(lead)}><ThumbsDown /> Not interested</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={scriptOpen} onOpenChange={(o) => { setScriptOpen(o); if (!o) setReply(""); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Calling {lead.company}</DialogTitle>
            <DialogDescription>A short script to have in front of you.</DialogDescription>
          </DialogHeader>
          <p className="text-[15px] leading-relaxed whitespace-pre-wrap" aria-live="polite" aria-busy={!!busy}>
            {busy ? "Writing your script…" : script}
          </p>
          {c.phone && !busy && (
            <Button asChild className="self-start">
              <a href={telHref(c.phone)}><Phone /> Call {c.phone}</a>
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
