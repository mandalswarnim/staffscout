import { notFound, redirect } from "next/navigation";
import TopBar from "../../../topbar.tsx";
import AccessBanner from "../../../access-banner.tsx";
import Actions from "./actions.tsx";
import { MiniMap } from "../../map.tsx";
import { directions, SECTOR, telHref } from "../../format.ts";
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

  return (
    <>
      <TopBar current="dashboard" />
      <main className="container page dash">
        <AccessBanner access={a} />
        <p className="note"><a href="/dashboard" className="textlink">← Back to the dashboard</a></p>
        <div className="detail">
          <div className="detail__main">
            <header className="lead__head">
              <div className="lead__title">
                <h1>{lead.company}</h1>
                <p className="lead__sub">{SECTOR[lead.sector]} · {lead.location.split(",")[0]} · {lead.status}</p>
              </div>
              <span className={`score-badge fig${lead.score >= 60 ? " score-badge--hot" : ""}`} aria-label={`Score ${lead.score} out of 99`}>{lead.score}</span>
            </header>
            <p className="lead__why">{lead.why}</p>
            <Actions id={lead.id} phone={c.phone} can={a.ok} />

            <section className="detail__sec" aria-labelledby="why-h">
              <h2 id="why-h">Why now</h2>
              {signals.length ? (
                <ul className="signals">
                  {signals.map((s) => (
                    <li key={`${s.source}:${s.ref}`}>
                      <span className={`sig sig--${s.kind}`}>{KIND[s.kind]}</span>
                      <span>{s.url ? <a className="textlink" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}</span>
                      <span className="muted">{SOURCE[s.source]} · {day(s.at)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">From your search: {lead.roles.join(", ") || "open roles"}.</p>
              )}
            </section>

            {lead.draft && (
              <section className="detail__sec" aria-labelledby="draft-h">
                <h2 id="draft-h">Latest draft</h2>
                <article className="stock letter"><p className="letter__body">{lead.draft}</p></article>
              </section>
            )}
          </div>

          <aside className="detail__aside">
            <section className="detail__sec" aria-labelledby="who-h">
              <h2 id="who-h">Who to ask for</h2>
              {people.length ? (
                <ul className="people">
                  {people.map((p) => (
                    <li key={p.name}>
                      <b>{p.name}</b>, {p.role}
                      {p.email && <> · <a className="textlink fig" href={`mailto:${p.email}`}>{p.email}</a></>}{" "}
                      <span className="muted">· from {p.url ? <a className="textlink" href={p.url} target="_blank" rel="noreferrer">{p.source}</a> : p.source}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">{a.ok ? "No names found yet. Ask for the General Manager or whoever looks after hiring." : "Shown with an active plan."}</p>
              )}
            </section>

            <section className="detail__sec" aria-labelledby="contact-h">
              <h2 id="contact-h">Contact</h2>
              {c.phone || c.email || c.website || c.instagram ? (
                <dl className="facts">
                  {c.phone && <div><dt>Phone</dt><dd><a className="textlink" href={telHref(c.phone)}>{c.phone}</a></dd></div>}
                  {c.email && <div><dt>Email</dt><dd className="fig">{c.email}</dd></div>}
                  {others.length > 0 && <div><dt>Also</dt><dd className="fig">{others.join(", ")}</dd></div>}
                  {c.website && <div><dt>Website</dt><dd><a className="textlink" href={c.website} target="_blank" rel="noreferrer">{c.website.replace(/^https?:\/\/(www\.)?/, "")}</a></dd></div>}
                  {c.linkedin && <div><dt>LinkedIn</dt><dd><a className="textlink" href={c.linkedin} target="_blank" rel="noreferrer">Company page</a></dd></div>}
                  {c.instagram && <div><dt>Instagram</dt><dd><a className="textlink" href={c.instagram} target="_blank" rel="noreferrer">{c.instagram.replace(/^https?:\/\/(www\.)?/, "")}</a></dd></div>}
                  {venue?.limitedCompany && <div><dt>Company</dt><dd>{venue.business === "hospitality" ? "Confirmed hospitality business" : "Limited company"}{venue.companyNumber ? ` (${venue.companyNumber})` : ""}</dd></div>}
                  {venue?.subcontract && <div><dt>Type</dt><dd>Event staffing firm: supply them as a subcontractor</dd></div>}
                </dl>
              ) : (
                <p className="muted">{a.ok ? "Nothing found yet. Press Pitch and I'll look it up." : "Shown with an active plan."}</p>
              )}
              <p className="note">Found on public listings and the venue&rsquo;s own website. Please check before you use it.</p>
            </section>

            <section className="detail__sec" aria-labelledby="where-h">
              <h2 id="where-h">Where</h2>
              {address && <p>{address}{venue?.postcode ? `, ${venue.postcode}` : ""}</p>}
              {place ? (
                <>
                  <MiniMap at={place} label={lead.company} w={400} h={220} zoom={16} />
                  <p className="note"><a className="textlink" href={directions(place)} target="_blank" rel="noreferrer">Directions</a></p>
                </>
              ) : (
                <p className="muted">No exact place yet.</p>
              )}
            </section>
          </aside>
        </div>
      </main>
    </>
  );
}
