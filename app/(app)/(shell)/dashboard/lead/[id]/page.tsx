import { VenueTitle } from "@/components/app/venue-name.tsx";
import { notFound, redirect } from "next/navigation";
import PageHeader from "@/components/app/page-header.tsx";
import StageBadge from "@/components/app/stage-badge.tsx";
import { Card } from "@/components/ui/card.tsx";
import EmptyState from "@/components/app/empty-state.tsx";
import { followUpDue, nextFollowUp } from "@/lib/followup.ts";
import { blockedEmails, usable, usablePeople } from "@/lib/donotemail.ts";
import { shown, signalsOf } from "@/lib/licensed.ts";
import { PageCrumb } from "@/components/app/crumbs.tsx";
import Actions from "./actions.tsx";
import { MiniMap } from "../../map.tsx";
import { directions, placeLine, telHref, webHref, whyNow } from "../../format.ts";
import Link from "next/link";
import { needsProfile } from "@/lib/profile.ts";
import { access } from "@/lib/billing.ts";
import { session } from "@/lib/session.ts";
import { findLead } from "@/lib/act.ts";
import { db } from "@/lib/db.ts";
import { whoToAsk } from "@/lib/people.ts";
import type { Signal } from "@/lib/types.ts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Venue: StaffScout" };

const KIND: Record<Signal["kind"], string> = {
  hiring: "Job advert",
  new: "Newly opened",
  event: "Event",
  venue: "Event venue",
};
const SOURCE: Record<Signal["source"], string> = {
  adzuna: "Adzuna",
  reed: "Reed",
  fsa: "Food hygiene register",
  "companies-house": "Companies House",
  skiddle: "Skiddle",
  osm: "OpenStreetMap",
  ticketmaster: "Ticketmaster",
  website: "The venue’s own website",
};
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// Everything known about one venue: why it's a lead, who to ask for, how to reach it, where it is.
export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await session();
  if (!me) redirect("/onboarding");
  const id = decodeURIComponent((await params).id);
  const [found, venue, blocked] = await Promise.all([findLead(me, id), db().getVenue(id), blockedEmails(me.org.id)]);
  if (!found) notFound();
  const lead = shown(found);
  const a = access(me.org);
  const c = a.ok ? usable({ ...venue?.contact, ...lead.known, ...lead.contact }, blocked) : {};
  const people = a.ok ? whoToAsk(usablePeople(venue?.people ?? lead.people, blocked)) : [];
  const others = (c.emails ?? []).filter((e) => e !== c.email && !people.some((p) => p.email === e));
  const signals = [...(venue ? signalsOf(venue) : (lead.signals ?? []))].sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
  const place = lead.lat != null && lead.lon != null ? { lat: lead.lat, lon: lead.lon } : null;
  const address = venue?.placeFrom === "office" ? undefined : venue?.address;
  const profile = {
    ready: !needsProfile(me.org),
    name: me.org.name,
    senderName: me.org.senderName,
    canEdit: me.isAdmin,
  };

  return (
    <>
      <PageCrumb label={lead.company} />
      <div className="space-y-5">
        <p className="text-sm">
          <Link
            href="/dashboard/venues"
            className="inline-flex items-center text-primary underline-offset-4 hover:underline max-md:min-h-11"
          >
            Back to venues
          </Link>
        </p>
        <PageHeader
          title={<VenueTitle id={id}>{lead.company}</VenueTitle>}
          description={placeLine(lead)}
          actions={<StageBadge status={lead.status} />}
        />
        <div className="space-y-1 text-sm">
          <p>{whyNow(lead)}</p>
          <p>
            {people[0] ? (
              <>
                Ask for <b>{people[0].name}</b>, the {people[0].role}.
              </>
            ) : (
              <>
                Ask for the <b>General Manager</b>.
              </>
            )}
          </p>
        </div>
        <Actions
          id={lead.id}
          company={lead.company}
          phone={c.phone}
          email={c.email}
          status={lead.status}
          can={a.ok}
          next={nextFollowUp(lead)}
          emailed={a.ok && !!c.email && !!lead.sends?.length}
          profile={profile}
        />

        <div className="grid gap-4 md:grid-cols-2 [&_[data-slot=card]]:gap-4 [&_[data-slot=card]]:px-5 [&_[data-slot=card]]:shadow-xs [&_h2]:text-base [&_h2]:font-semibold text-sm wrap-anywhere">
          <Card aria-labelledby="contact-h">
            <h2 id="contact-h">Contact details</h2>
            {c.phone || c.email || c.website || c.linkedin || c.instagram ? (
              <dl className="grid gap-3 [&_dt]:text-muted-foreground">
                {c.phone && (
                  <div>
                    <dt>Phone</dt>
                    <dd>
                      <a
                        className="inline-flex items-center text-primary underline-offset-4 hover:underline max-md:min-h-11"
                        href={telHref(c.phone)}
                      >
                        {c.phone}
                      </a>
                    </dd>
                  </div>
                )}
                {c.email && (
                  <div>
                    <dt>Email</dt>
                    <dd>{c.email}</dd>
                  </div>
                )}
                {others.length > 0 && (
                  <div>
                    <dt>Other emails</dt>
                    <dd>{others.join(", ")}</dd>
                  </div>
                )}
                {webHref(c.website) && c.website && (
                  <div>
                    <dt>Website</dt>
                    <dd>
                      <a
                        className="inline-flex items-center text-primary underline-offset-4 hover:underline max-md:min-h-11"
                        href={webHref(c.website)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {c.website.replace(/^https?:\/\/(www\.)?/, "")}
                      </a>
                    </dd>
                  </div>
                )}
                {webHref(c.linkedin) && (
                  <div>
                    <dt>LinkedIn</dt>
                    <dd>
                      <a
                        className="inline-flex items-center text-primary underline-offset-4 hover:underline max-md:min-h-11"
                        href={webHref(c.linkedin)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Company page
                      </a>
                    </dd>
                  </div>
                )}
                {webHref(c.instagram) && c.instagram && (
                  <div>
                    <dt>Instagram</dt>
                    <dd>
                      <a
                        className="inline-flex items-center text-primary underline-offset-4 hover:underline max-md:min-h-11"
                        href={webHref(c.instagram)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {c.instagram.replace(/^https?:\/\/(www\.)?/, "")}
                      </a>
                    </dd>
                  </div>
                )}
                {venue?.limitedCompany && (
                  <div>
                    <dt>Company</dt>
                    <dd>
                      {venue.business === "hospitality" ? "A confirmed hospitality business" : "A limited company"}
                      {venue.companyNumber ? ` (${venue.companyNumber})` : ""}
                    </dd>
                  </div>
                )}
                {venue?.subcontract && (
                  <div>
                    <dt>Type</dt>
                    <dd>An event staffing firm: you could supply them as a subcontractor</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="block text-sm text-muted-foreground">
                {a.ok ? "Nothing found yet. We'll keep looking." : "Shown with an active plan."}
              </p>
            )}
            <p className="block text-sm text-muted-foreground">
              Found on public listings and the venue&rsquo;s own website. Please check before you use it.
              {venue && ` First seen ${day(venue.firstSeen)}.`}
              {c.checkedAt && ` Details last checked ${day(c.checkedAt)}.`}
            </p>
          </Card>

          <Card aria-labelledby="who-h">
            <h2 id="who-h">Who to ask for</h2>
            {people.length ? (
              <ul className="space-y-3">
                {people.map((p) => (
                  <li key={p.name}>
                    <b>{p.name}</b>, {p.role}
                    {p.email && (
                      <>
                        {" "}
                        <span className="wrap-anywhere">{p.email}</span>
                      </>
                    )}
                    <span className="block text-sm text-muted-foreground">
                      {" "}
                      Found on{" "}
                      {webHref(p.url) ? (
                        <a
                          className="inline-flex items-center text-primary underline-offset-4 hover:underline max-md:min-h-11"
                          href={webHref(p.url)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {p.source}
                        </a>
                      ) : (
                        p.source
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="block text-sm text-muted-foreground">
                {a.ok
                  ? "No names found yet. Ask for the General Manager or whoever looks after hiring."
                  : "Shown with an active plan."}
              </p>
            )}
          </Card>

          <Card aria-labelledby="where-h">
            <h2 id="where-h">Where it is</h2>
            {address && (
              <p>
                {address}
                {venue?.postcode ? `, ${venue.postcode}` : ""}
              </p>
            )}
            {place ? (
              <>
                <MiniMap at={place} label={lead.company} w={480} h={220} zoom={16} />
                <p>
                  <a
                    className="inline-flex items-center text-primary underline-offset-4 hover:underline max-md:min-h-11"
                    href={directions(place)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Get directions
                  </a>
                </p>
              </>
            ) : (
              <p className="block text-sm text-muted-foreground">We don&rsquo;t know the exact place yet.</p>
            )}
          </Card>

          <Card aria-labelledby="why-h">
            <h2 id="why-h">Why now</h2>
            {signals.length ? (
              <ul className="space-y-3">
                {signals.map((s) => (
                  <li key={`${s.source}:${s.ref}`}>
                    <span className="font-medium">
                      {KIND[s.kind]}:{" "}
                      {webHref(s.url) ? (
                        <a
                          className="inline-flex items-center text-primary underline-offset-4 hover:underline max-md:min-h-11"
                          href={webHref(s.url)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {s.title}
                        </a>
                      ) : (
                        s.title
                      )}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {SOURCE[s.source]}, {day(s.at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="block text-sm text-muted-foreground">
                From your search: {lead.roles.join(", ") || "open roles"}.
              </p>
            )}
          </Card>

          <Card className="md:col-span-2" aria-labelledby="history-h">
            <h2 id="history-h">Activity and follow-ups</h2>
            {followUpDue(lead) != null && <strong>Follow-up due</strong>}
            {lead.contactedAt && <p>Last contacted on {day(lead.contactedAt)}.</p>}
            {lead.draft && (lead.status === "drafted" || lead.status === "new") && (
              <>
                <p className="block text-sm text-muted-foreground">Your message, not sent yet:</p>
                <blockquote className="whitespace-pre-wrap rounded-lg bg-muted p-4">{lead.draft}</blockquote>
              </>
            )}
            {lead.sends?.length ? (
              <ul className="space-y-3">
                {[...lead.sends].reverse().map((m) => (
                  <li key={m.at}>
                    <details>
                      <summary className="cursor-pointer max-md:py-3">
                        {day(m.at)}: {m.subject}
                      </summary>
                      <blockquote className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-4">{m.text}</blockquote>
                    </details>
                  </li>
                ))}
              </ul>
            ) : (
              !lead.draft && <EmptyState title="No messages yet" />
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
