"use client";
import Link from "next/link";
import { IconMail, IconPhone } from "@/app/icons.tsx";
import { placeLine, telHref, whyNow } from "./format.ts";
import { whoToAsk } from "@/lib/people.ts";
import type { VenueRow } from "./types.ts";

// One of today's best venues: what it is, why now, who to ask for, and one clear next step.
type Props = { lead: VenueRow; n?: number; onMessage: () => void; onSkip: () => void };

export default function VenueCard({ lead, n, onMessage, onSkip }: Props) {
  const c = lead.contact ?? {};
  const who = whoToAsk(lead.people)[0];
  const headId = `venue-${lead.id}`;
  return (
    <article className="vcard" aria-labelledby={headId}>
      <div className="vcard__main">
        {n != null && <p className="vcard__n" aria-hidden="true">{n}</p>}
        <h3 id={headId} className="vcard__name">
          <Link href={`/dashboard/lead/${encodeURIComponent(lead.id)}`}>{lead.company}</Link>
        </h3>
        <p className="vcard__place">{placeLine(lead)}</p>
        {lead.status === "drafted" && <p className="stamp">Message ready</p>}
        <p className="vcard__why">{whyNow(lead)}</p>
        <p className="vcard__who">{who ? <>Ask for <b>{who.name}</b>, the {who.role}.</> : <>Ask for the <b>General Manager</b>.</>}</p>
      </div>
      <div className="vcard__actions">
        {c.email ? (
          <>
            <button type="button" className="button button--primary button--wide" onClick={onMessage}>
              <IconMail /> Send message
            </button>
            {c.phone && <a className="button button--quiet button--wide" href={telHref(c.phone)}><IconPhone /> Call {c.phone}</a>}
          </>
        ) : (
          <>
            <p className="vcard__nomail">No email found. Calling is best.</p>
            {c.phone && <a className="button button--primary button--wide" href={telHref(c.phone)}><IconPhone /> Call {c.phone}</a>}
          </>
        )}
        <button type="button" className="button button--plain vcard__skip" onClick={onSkip}>Not interested</button>
      </div>
    </article>
  );
}
