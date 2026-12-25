"use client";
import Link from "next/link";
import { Mail, MessageSquareReply, Phone, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { placeLine, telHref, whyNow } from "@/app/(app)/(shell)/dashboard/format.ts";
import type { VenueRow } from "@/app/(app)/(shell)/dashboard/types.ts";
import { whoToAsk } from "@/lib/people.ts";
import { canReply, OUTCOMES } from "@/lib/replies.ts";
import LeadActions, { notInterested } from "./lead-actions.tsx";
import StageBadge from "./stage-badge.tsx";
import { useOpenVenue, VenueName } from "./venue-name.tsx";
import { cn } from "cn";

// One venue worth contacting: what and where it is, why now, who to ask for, and one clear next
// step (write a message when there's an email, otherwise call), with the rest in the More menu.
// The score only sets the order; it is never shown.
type Props = {
  lead: VenueRow;
  /** Which list this card is in, so its name can carry over to the venue's page. */
  surface: "today" | "venues-cards";
  n?: number;
  onMessage: () => void;
  onReply?: () => void;
  className?: string;
};

export default function VenueCard({ lead, surface, n, onMessage, onReply, className }: Props) {
  const openVenue = useOpenVenue();
  const c = lead.contact ?? {};
  const who = whoToAsk(lead.people)[0];
  const done = lead.status === "lost" || lead.status === "won";
  // They answered and that was that: don't push another message at them.
  const said = lead.status === "lost" && lead.due == null ? lead.replies?.at(-1)?.outcome : undefined;
  const head = `venue-${lead.id}`;
  return (
    <Card aria-labelledby={head} className={cn("h-full gap-4 shadow-xs", className)}>
      <CardHeader>
        <CardTitle id={head} className="flex items-baseline gap-2 text-base leading-snug">
          {n != null && <span className="text-sm font-normal text-muted-foreground tabular-nums" aria-hidden="true">{n}</span>}
          <Link href={`/dashboard/lead/${encodeURIComponent(lead.id)}`} className="hover:underline focus-visible:underline max-md:inline-flex max-md:min-h-11 max-md:items-center" onClick={(e) => {
            if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) openVenue(lead.id, surface);
          }}>
            <VenueName id={lead.id} surface={surface}>{lead.company}</VenueName>
          </Link>
        </CardTitle>
        <CardDescription>{placeLine(lead)}</CardDescription>
        <CardAction>
          <LeadActions lead={lead} onMessage={onMessage} onReply={onReply} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3 text-sm">
        {lead.status !== "new" && <StageBadge status={lead.status} className="self-start" />}
        <p className="text-pretty">{whyNow(lead)}</p>
        <p className="flex items-start gap-2 text-muted-foreground">
          <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{who ? <>Ask for <span className="font-medium text-foreground">{who.name}</span>, the {who.role}.</> : <>Ask for the <span className="font-medium text-foreground">General Manager</span>.</>}</span>
        </p>
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        {said ? (
          <p className="w-full text-sm text-muted-foreground">They said: {OUTCOMES[said].label.toLowerCase()}.{lead.next ? " We’ll remind you when it’s time to check in." : ""}</p>
        ) : c.email ? (
          <Button type="button" className="flex-1" onClick={onMessage}><Mail /> {lead.status === "contacted" ? "Follow up" : "Write message"}</Button>
        ) : (
          <p className="w-full text-sm text-muted-foreground">No email found. Calling is best.</p>
        )}
        {c.phone && (
          <Button asChild variant={c.email || said ? "outline" : "default"} className="flex-1">
            <a href={telHref(c.phone)}><Phone /> Call</a>
          </Button>
        )}
        {onReply && lead.status !== "lost" && canReply(lead) ? (
          <Button type="button" variant="secondary" className="w-full" onClick={onReply}><MessageSquareReply /> They replied</Button>
        ) : (
          !done && <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={() => notInterested(lead)}>Not interested</Button>
        )}
      </CardFooter>
    </Card>
  );
}
