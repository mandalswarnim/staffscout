"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { changed } from "../../use-dash.ts";
import MessageSheet, { type Target } from "../../message-sheet.tsx";
import ReplySheet from "../../reply-sheet.tsx";
import { moveTo, post } from "../../act.tsx";
import { telHref } from "../../format.ts";
import { Mail as IconMail, MessageSquareReply, Phone as IconPhone } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import type { DashData, VenueRow } from "../../types.ts";

// The venue page's buttons: the same message sheet, call and "Not interested" as on Today.
type Props = {
  id: string;
  company: string;
  phone?: string;
  email?: string;
  status: VenueRow["status"];
  can: boolean;
  /** It has been contacted, so it can have replied. */
  canReply: boolean;
  /** When the next follow-up is due, once contacted. */
  next?: string | null;
  /** A message has been sent, so its address can be reported. */
  emailed: boolean;
  profile: DashData["profile"];
};

export default function Actions({ id, company, phone, email, status, can, canReply, next, emailed, profile }: Props) {
  const [open, setOpen] = useState<Target | null>(null);
  const [replied, setReplied] = useState<Target | null>(null);
  const [note, setNote] = useState("");
  const router = useRouter();
  if (!can)
    return (
      <p className="block text-sm text-muted-foreground">You need an active trial or plan to message and call venues.</p>
    );
  const done = status === "won" || status === "lost";
  // Messages go to venues not yet talking to you; once they reply, a call is the next step.
  const write = !!email && ["new", "drafted", "contacted"].includes(status);
  async function skip() {
    if (!(await moveTo(id, "lost"))) return setNote("Couldn’t move this venue. Try again.");
    setNote(`Moved ${company} to Not now.`);
    router.refresh();
  }
  async function tell(body: object) {
    const r = await post({ id, ...body }).then((x) => x.json()).catch(() => null);
    setNote(r?.reply || "That didn’t go through. Try again.");
    changed();
    router.refresh();
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {write && (
          <Button type="button" onClick={() => setOpen({ id, company })}>
            <IconMail /> {status === "contacted" ? "Write a follow-up" : "Write message"}
          </Button>
        )}
        {canReply && (
          <Button type="button" variant={status === "contacted" ? "secondary" : "outline"} onClick={() => setReplied({ id, company })}>
            <MessageSquareReply /> {status === "contacted" ? "They replied" : "They replied again"}
          </Button>
        )}
        {phone && (
          <Button asChild variant={write ? "outline" : "default"}>
            <a href={telHref(phone)}>
              <IconPhone /> Call {phone}
            </a>
          </Button>
        )}
        {!email && !done && (
          <p className="block text-sm text-muted-foreground">No email found. Calling is best.</p>
        )}
        {!done && (
          <Button type="button" variant="ghost" onClick={skip}>
            Not interested
          </Button>
        )}
      </div>
      {(status === "contacted" || next) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            {next ? `${status === "contacted" ? "Follow up" : "Check in"} on ${new Date(next).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.` : "No follow-up planned."} Remind me in
          </span>
          {([[3, "3 days"], [7, "1 week"], [14, "2 weeks"]] as const).map(([days, label]) => (
            <Button key={days} type="button" size="sm" variant="outline" className="max-md:h-11" onClick={() => tell({ verb: "remind", days })}>
              {label}
            </Button>
          ))}
          {next && (
            <Button type="button" size="sm" variant="ghost" className="max-md:h-11" onClick={() => tell({ verb: "remind", days: 0 })}>
              Don&rsquo;t remind me
            </Button>
          )}
        </div>
      )}
      {emailed && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button type="button" size="sm" variant="ghost" className="max-md:h-11" onClick={() => tell({ verb: "stop", why: "bounced" })}>
            The email bounced
          </Button>
        </div>
      )}
      {note && (
        <p className="block text-sm text-muted-foreground" role="status">
          {note}
        </p>
      )}
      <ReplySheet
        target={replied}
        onClose={() => {
          setReplied(null);
          router.refresh();
        }}
        onMessage={(t) => {
          setReplied(null);
          setOpen(t);
        }}
      />
      <MessageSheet
        target={open}
        profile={profile}
        onClose={() => {
          setOpen(null);
          router.refresh();
        }}
      />
    </>
  );
}
