import { notFound, redirect } from "next/navigation";
import Legacy from "@/components/app/legacy.tsx";
import { PageCrumb } from "@/components/app/crumbs.tsx";
import Actions from "./actions.tsx";
import { MiniMap } from "../../map.tsx";
import { directions, placeLine, STATUS_LABEL, telHref, whyNow } from "../../format.ts";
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

const KIND: Record<Signal["kind"], string> = { hiring: "Job advert", new: "Newly opened", event: "Event", venue: "Event venue" };
const SOURCE: Record<Signal["source"], string> = {
  adzuna: "Adzuna", reed: "Reed", fsa: "Food hygiene register", "companies-house": "Companies House", skiddle: "Skiddle", osm: "OpenStreetMap", ticketmaster: "Ticketmaster",
};
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// Everything known about one venue: why it's a lead, who to ask for, how to reach it, where it is.
export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await session();
  if (!me) redirect("/onboarding");
  const id = decodeURIComponent((await params).id);
  const [lead, venue] = await Promise.all([findLead(me, id), db().getVenue(id)]);
  if (!lead) notFound();
  const a = access(me.org);
  const c = a.ok ? { ...venue?.contact, ...lead.known, ...lead.contact } : {};
  const people = a.ok ? whoToAsk(venue?.people ?? lead.people ?? []) : [];
  const others = (c.emails ?? []).filter((e) => e !== c.email && !people.some((p) => p.email === e));
  const signals = [...(venue?.signals ?? lead.signals ?? [])].sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
  const place = lead.lat != null && lead.lon != null ? { lat: lead.lat, lon: lead.lon } : null;
  const address = venue?.placeFrom === "office" ? undefined : venue?.address;
  const profile = { ready: !needsProfile(me.org), name: me.org.name, senderName: me.org.senderName, canEdit: me.isAdmin };

  return (
    <Legacy>
      <PageCrumb label={lead.company} />
      <div className="wrap">
        <p className="back"><Link href="/dashboard/venues" className="link">Back to venues</Link></p>
        <header className="detail-head">
          <h1>{lead.company}</h1>
          <p className="detail-head__place">{placeLine(lead)}</p>
          {lead.status !== "new" && <p className={`tag${lead.status === "won" ? " tag--won" : lead.status === "lost" ? " tag--lost" : lead.status === "drafted" ? " tag--ready" : ""}`}>{STATUS_LABEL[lead.status]}</p>}
          <p className="detail-head__why">{whyNow(lead)}</p>
          <p>{people[0] ? <>Ask for <b>{people[0].name}</b>, the {people[0].role}.</> : <>Ask for the <b>General Manager</b>.</>}</p>
        </header>
        <Actions id={lead.id} company={lead.company} phone={c.phone} email={c.email} status={lead.status} can={a.ok} profile={profile} />

        <div className="detail-grid">
          <section className="card" aria-labelledby="contact-h">
            <h2 id="contact-h">Contact details</h2>
            {c.phone || c.email || c.website || c.instagram ? (
              <dl className="facts-list">
                {c.phone && <div><dt>Phone</dt><dd><a className="link" href={telHref(c.phone)}>{c.phone}</a></dd></div>}
                {c.email && <div><dt>Email</dt><dd>{c.email}</dd></div>}
                {others.length > 0 && <div><dt>Other emails</dt><dd>{others.join(", ")}</dd></div>}
                {c.website && <div><dt>Website</dt><dd><a className="link" href={c.website} target="_blank" rel="noreferrer">{c.website.replace(/^https?:\/\/(www\.)?/, "")}</a></dd></div>}
                {c.linkedin && <div><dt>LinkedIn</dt><dd><a className="link" href={c.linkedin} target="_blank" rel="noreferrer">Company page</a></dd></div>}
                {c.instagram && <div><dt>Instagram</dt><dd><a className="link" href={c.instagram} target="_blank" rel="noreferrer">{c.instagram.replace(/^https?:\/\/(www\.)?/, "")}</a></dd></div>}
                {venue?.limitedCompany && <div><dt>Company</dt><dd>{venue.business === "hospitality" ? "A confirmed hospitality business" : "A limited company"}{venue.companyNumber ? ` (${venue.companyNumber})` : ""}</dd></div>}
                {venue?.subcontract && <div><dt>Type</dt><dd>An event staffing firm: you could supply them as a subcontractor</dd></div>}
              </dl>
            ) : (
              <p className="hint">{a.ok ? "Nothing found yet. We'll keep looking." : "Shown with an active plan."}</p>
            )}
            <p className="hint">Found on public listings and the venue&rsquo;s own website. Please check before you use it.</p>
          </section>

          <section className="card" aria-labelledby="who-h">
            <h2 id="who-h">Who to ask for</h2>
            {people.length ? (
              <ul className="people-list">
                {people.map((p) => (
                  <li key={p.name}>
                    <b>{p.name}</b>, {p.role}
                    {p.email && <> <a className="link" href={`mailto:${p.email}`}>{p.email}</a></>}
                    <span className="hint"> Found on {p.url ? <a className="link" href={p.url} target="_blank" rel="noreferrer">{p.source}</a> : p.source}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">{a.ok ? "No names found yet. Ask for the General Manager or whoever looks after hiring." : "Shown with an active plan."}</p>
            )}
          </section>

          <section className="card" aria-labelledby="where-h">
            <h2 id="where-h">Where it is</h2>
            {address && <p>{address}{venue?.postcode ? `, ${venue.postcode}` : ""}</p>}
            {place ? (
              <>
                <MiniMap at={place} label={lead.company} w={480} h={220} zoom={16} />
                <p><a className="link" href={directions(place)} target="_blank" rel="noreferrer">Get directions</a></p>
              </>
            ) : (
              <p className="hint">We don&rsquo;t know the exact place yet.</p>
            )}
          </section>

          <section className="card" aria-labelledby="why-h">
            <h2 id="why-h">Why now</h2>
            {signals.length ? (
              <ul className="signal-list">
                {signals.map((s) => (
                  <li key={`${s.source}:${s.ref}`}>
                    <span className="signal-list__what">{KIND[s.kind]}: {s.url ? <a className="link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}</span>
                    <span className="hint">{SOURCE[s.source]}, {day(s.at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">From your search: {lead.roles.join(", ") || "open roles"}.</p>
            )}
          </section>

          <section className="card detail-grid__wide" aria-labelledby="history-h">
            <h2 id="history-h">Messages</h2>
            {lead.contactedAt && <p>Contacted on {day(lead.contactedAt)}.</p>}
            {lead.draft ? (
              <>
                <p className="hint">{lead.status === "drafted" || lead.status === "new" ? "Your message, ready to send:" : "The last message:"}</p>
                <blockquote className="letter-quote">{lead.draft}</blockquote>
              </>
            ) : (
              <p className="hint">No messages yet.</p>
            )}
          </section>
        </div>
      </div>
    </Legacy>
  );
}
