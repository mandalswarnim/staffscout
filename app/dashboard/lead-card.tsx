"use client";
import { MiniMap } from "./map.tsx";
import { kms, SECTOR, telHref } from "./format.ts";
import type { VenueRow, Verb } from "./types.ts";

const SIGNAL: Record<string, string> = { hiring: "Hiring", new: "New", event: "Events", venue: "Event venue" };

type Props = { lead: VenueRow; rank?: number; distance?: number; busy?: Verb | null; onAct: (verb: Verb) => void };

export default function LeadCard({ lead, rank, distance, busy, onAct }: Props) {
  const c = lead.contact ?? {};
  const who = lead.people?.[0];
  const kinds = [...new Set((lead.signals ?? []).map((s) => s.kind))];
  const place = lead.lat != null && lead.lon != null ? { lat: lead.lat, lon: lead.lon } : null;
  return (
    <article className="lead" aria-labelledby={`lead-${lead.id}`}>
      <header className="lead__head">
        <div className="lead__title">
          <h3 id={`lead-${lead.id}`}>
            {rank != null && <span className="lead__rank fig">{rank}</span>}
            <a href={`/dashboard/lead/${encodeURIComponent(lead.id)}`} className="textlink">{lead.company}</a>
          </h3>
          <p className="lead__sub">
            {SECTOR[lead.sector]} · {lead.location.split(",")[0]}
            {distance != null && <> · {kms(distance)}</>}
          </p>
        </div>
        <span className={`score-badge fig${lead.score >= 60 ? " score-badge--hot" : ""}`} aria-label={`Score ${lead.score} out of 99`}>{lead.score}</span>
      </header>

      {kinds.length > 0 && (
        <ul className="lead__signals" aria-label="Why now">
          {kinds.map((k) => <li key={k} className={`sig sig--${k}`}>{SIGNAL[k]}</li>)}
          {lead.status !== "new" && <li className="sig sig--status">{lead.status}</li>}
        </ul>
      )}
      <p className="lead__why">{lead.why}</p>

      {who && (
        <p className="lead__who">
          Ask for <b>{who.name}</b>, {who.role} <span className="muted">· from {who.source}</span>
        </p>
      )}
      {(c.email || c.phone || c.website) && (
        <ul className="lead__contact" aria-label="Contact details, please check">
          {c.phone && <li><a className="textlink" href={telHref(c.phone)}>{c.phone}</a></li>}
          {c.email && <li className="fig">{c.email}</li>}
          {c.website && <li><a className="textlink" href={c.website} target="_blank" rel="noreferrer">{c.website.replace(/^https?:\/\/(www\.)?/, "")}</a></li>}
        </ul>
      )}

      {place && <MiniMap at={place} label={lead.company} />}

      <div className="lead__actions">
        {c.phone ? (
          <a className="btn btn--card" href={telHref(c.phone)}>Call</a>
        ) : (
          <button type="button" className="btn btn--card" onClick={() => onAct("call")} aria-busy={busy === "call"} disabled={!!busy}>Find number</button>
        )}
        <button type="button" className="btn btn--card" onClick={() => onAct("email")} aria-busy={busy === "email"} disabled={!!busy}>Email</button>
        <button type="button" className="btn btn--ink" onClick={() => onAct("pitch")} aria-busy={busy === "pitch"} disabled={!!busy}>
          {busy === "pitch" ? "Writing…" : "Pitch"}
        </button>
      </div>
    </article>
  );
}
